<?php
declare(strict_types=1);
// Only exact, unambiguous local wall-clock intervals; no inferred tolerance.
function photo_match_candidates(PDO $db,string $taken): array {
    $q=$db->prepare("SELECT id,shift_date,part_no,front_vehicle,rear_vehicle,
        TIMESTAMP(shift_date,start_time)+INTERVAL start_day_offset DAY AS starts,
        TIMESTAMP(shift_date,end_time)+INTERVAL (start_day_offset+IF(end_time<start_time,1,0)) DAY AS ends
        FROM shift_parts
        HAVING starts<=? AND ends>=?");
    $q->execute([$taken,$taken]);$parts=$q->fetchAll(PDO::FETCH_ASSOC);
    if(count($parts)!==1||$taken>=$parts[0]['ends'])return [];
    $q=$db->prepare("SELECT COUNT(*) FROM breaks WHERE
        TIMESTAMP(shift_date,start_time)+INTERVAL start_day_offset DAY<=?
        AND TIMESTAMP(shift_date,end_time)+INTERVAL (start_day_offset+IF(end_time<start_time,1,0)) DAY>?");
    $q->execute([$taken,$taken]);return (int)$q->fetchColumn()===0?$parts:[];
}
function photo_local_time_unambiguous(string $taken): bool {
    $zone=new DateTimeZone('Europe/Prague');
    $wall=DateTimeImmutable::createFromFormat('!Y-m-d H:i:s',$taken,new DateTimeZone('UTC'));
    if(!$wall||$wall->format('Y-m-d H:i:s')!==$taken)return false;
    $ts=$wall->getTimestamp();$offsets=[];
    foreach($zone->getTransitions($ts-172800,$ts+172800) as $t)$offsets[$t['offset']]=true;
    $matches=0;
    foreach(array_keys($offsets) as $offset)if((new DateTimeImmutable('@'.($ts-$offset)))->setTimezone($zone)->format('Y-m-d H:i:s')===$taken)$matches++;
    return $matches===1;
}
function photo_reconcile(PDO $db,string $id): void {
    $q=$db->prepare('SELECT * FROM photos WHERE id=? FOR UPDATE');$q->execute([$id]);$p=$q->fetch();
    if(!$p)return;
    // Manual assignments are authoritative, including a direct shift assignment.
    $q=$db->prepare("SELECT EXISTS(SELECT 1 FROM shift_part_photos WHERE photo_id=? AND source='manual') OR EXISTS(SELECT 1 FROM shift_photos WHERE photo_id=? AND source='manual')");
    $q->execute([$id,$id]);$manual=(bool)$q->fetchColumn();
    foreach(['shift_part_photos','shift_photos'] as $table){
        $q=$db->prepare("DELETE FROM $table WHERE photo_id=? AND source='auto'");$q->execute([$id]);
    }
    if(!$manual&&(int)$p['auto_match_enabled']===1&&$p['status']==='ready'&&$p['taken_at']!==null&&($p['time_zone']===null||$p['time_zone']==='Europe/Prague')&&photo_local_time_unambiguous($p['taken_at'])){
        $parts=photo_match_candidates($db,$p['taken_at']);
        if(count($parts)===1){
            $q=$db->prepare("INSERT INTO shift_part_photos(part_id,photo_id,source) VALUES(?,?,'auto')");$q->execute([$parts[0]['id'],$id]);
        }
    }
    photo_reconcile_vehicles($db,$id);
}
function photo_reconcile_vehicles(PDO $db,string $id):void {
    $q=$db->prepare('SELECT * FROM photos WHERE id=? FOR UPDATE');$q->execute([$id]);$p=$q->fetch();if(!$p)return;
    // Never overwrite explicit vehicle links. Respect manual detach suppression.
    $q=$db->prepare("DELETE FROM vehicle_photos WHERE photo_id=? AND source='derived'");$q->execute([$id]);
    if((int)($p['vehicle_override']??0)===1||(int)$p['auto_match_enabled']!==1)return;
    $q=$db->prepare("SELECT DISTINCT p.front_vehicle,p.rear_vehicle FROM shift_parts p JOIN shift_part_photos l ON l.part_id=p.id WHERE l.photo_id=?");$q->execute([$id]);
    $vehicles=[];foreach($q->fetchAll() as $part)foreach(['front_vehicle','rear_vehicle'] as $key)if($part[$key]!==null)$vehicles[$part[$key]]=true;
    $q=$db->prepare("INSERT INTO vehicle_photos(vehicle_id,photo_id,source) VALUES(?,?,'derived') ON DUPLICATE KEY UPDATE source=source");
    foreach(array_keys($vehicles) as $vehicle)$q->execute([$vehicle,$id]);
}
function photo_reconcile_shift(PDO $db,string $date,array $old): void {
    // Include old and new intervals, including shifts spanning midnight.
    $q=$db->prepare('SELECT * FROM shift_parts WHERE shift_date=?');$q->execute([$date]);
    $parts=array_merge($old['parts'],$q->fetchAll());
    $ids=[];
    foreach(array_merge($old['part_photos'],$old['photos'],photos_part_snapshot($db,$date,false)) as $link)$ids[$link['photo_id']]=true;
    $q=$db->prepare('SELECT photo_id FROM shift_photos WHERE shift_date=?');$q->execute([$date]);foreach($q->fetchAll(PDO::FETCH_COLUMN) as $id)$ids[$id]=true;
    $q=$db->prepare('SELECT id FROM photos WHERE taken_at BETWEEN ? AND ?');
    foreach($parts as $part){
        [$a,$b]=shift_interval($part);
        $base=new DateTimeImmutable($date.' 00:00:00',new DateTimeZone('UTC'));
        $q->execute([$base->modify("+$a seconds")->format('Y-m-d H:i:s'),$base->modify("+$b seconds")->format('Y-m-d H:i:s')]);
        foreach($q->fetchAll(PDO::FETCH_COLUMN) as $id)$ids[$id]=true;
    }
    $ids=array_keys($ids);sort($ids,SORT_STRING);foreach($ids as $id)photo_reconcile($db,(string)$id);
}
