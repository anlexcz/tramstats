<?php
declare(strict_types=1);
require_once __DIR__.'/photo-matching.php';
// Transitional read adapter. Old databases keep their existing behavior until 004.
function photos_v2(PDO $db): bool {
    static $cache=null;
    if($cache===null)$cache=new WeakMap();
    if(!isset($cache[$db]))$cache[$db]=(bool)$db->query("SELECT COUNT(*) FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='shift_part_photos' AND column_name='part_id'")->fetchColumn();
    return $cache[$db];
}
function photos_part_snapshot(PDO $db,string $date,bool $lock): array {
    $q=$db->prepare('SELECT p.shift_date,p.part_no,l.part_id,l.photo_id,l.source FROM shift_part_photos l JOIN shift_parts p ON p.id=l.part_id WHERE p.shift_date=? ORDER BY p.part_no,l.photo_id'.($lock?' FOR UPDATE':''));
    $q->execute([$date]);return $q->fetchAll(PDO::FETCH_ASSOC);
}
function photos_restore_part(PDO $db,string $partId,array $old,?array $requested): void {
    $links=array_column($old,null,'photo_id');
    if($requested===null){$wanted=$links;}else{
        $wanted=[];
        foreach($requested as $row){
            $id=record_value('photo_id',$row['photo_id']??null,true);
            if(!ctype_digit($id)||$id==='0')throw new InvalidArgumentException('Invalid photo ID');
            $wanted[$id]=$links[$id]??['photo_id'=>$id,'source'=>'manual'];
        }
        foreach(array_diff_key($links,$wanted) as $link)photos_disable_auto($db,$link['photo_id']);
    }
    $q=$db->prepare('INSERT INTO shift_part_photos(part_id,photo_id,source) VALUES(?,?,?)');
    foreach($wanted as $link)$q->execute([$partId,$link['photo_id'],$link['source']]);
}
function photos_disable_auto(PDO $db,string $id): void {
    $q=$db->prepare('UPDATE photos SET auto_match_enabled=0 WHERE id=?');$q->execute([$id]);
}
function photos_restore_shift(PDO $db,string $date,array $old,array $requested): void {
    $links=array_column($old,null,'photo_id');$wanted=[];
    foreach($requested as $row){
        $id=record_value('photo_id',$row['photo_id']??null,true);
        if(!ctype_digit($id)||$id==='0'||isset($wanted[$id]))throw new InvalidArgumentException('Invalid or duplicate photo ID');
        $wanted[$id]=$links[$id]??['photo_id'=>$id,'source'=>'manual'];
    }
    foreach(array_diff_key($links,$wanted) as $link)photos_disable_auto($db,$link['photo_id']);
    $q=$db->prepare('DELETE FROM shift_photos WHERE shift_date=?');$q->execute([$date]);
    $q=$db->prepare('INSERT INTO shift_photos(shift_date,photo_id,source,sort_order) VALUES(?,?,?,?)');
    $i=0;foreach($wanted as $link)$q->execute([$date,$link['photo_id'],$link['source'],$i++]);
}
