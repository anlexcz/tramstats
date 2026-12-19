<?php
declare(strict_types=1);
// Admin-only ready-photo catalogue. No filesystem paths in the response.
function photo_library_v2(PDO $db): void {
    $get=static function(string $key,string $default=''):string {
        $v=$_GET[$key]??$default;
        if(!is_string($v))respond(400,['ok'=>false,'error'=>'Neplatný filtr.']);
        return $v;
    };
    $page=$get('page','1');$limit=$get('limit','48');$search=trim($get('q'));$from=$get('from');$to=$get('to');$ids=$get('ids');$match=$get('match');$vehicle=trim($get('vehicle'));$incomplete=$get('incomplete','0');
    if(!ctype_digit($page)||strlen($page)>6||(int)$page<1||!ctype_digit($limit)||(int)$limit<1||(int)$limit>100||strlen($search)>400||strlen($ids)>2200||strlen($vehicle)>16)respond(400,['ok'=>false,'error'=>'Neplatné parametry knihovny.']);
    $page=(int)$page;$limit=(int)$limit;$direction=$get('sort')==='old'?'ASC':'DESC';
    $validTime=static function(string $s):bool {
        $d=DateTimeImmutable::createFromFormat('!Y-m-d H:i:s',$s);
        return $d!==false&&$d->format('Y-m-d H:i:s')===$s;
    };
    if(($from!==''&&!$validTime($from))||($to!==''&&!$validTime($to))||($from!==''&&$to!==''&&$from>=$to))respond(400,['ok'=>false,'error'=>'Neplatný časový rozsah.']);
    $where=["p.status='ready'"];$args=[];
    if($ids!==''){
        $list=explode(',',$ids);
        if(count($list)>100||array_filter($list,static fn($id)=>!preg_match('/^[1-9][0-9]{0,19}$/D',$id)))respond(400,['ok'=>false,'error'=>'Neplatná ID fotografií.']);
        $where[]='p.id IN ('.implode(',',array_fill(0,count($list),'?')).')';$args=$list;
    }else{
        if($vehicle!==''){$where[]='EXISTS(SELECT 1 FROM vehicle_photos v WHERE v.photo_id=p.id AND v.vehicle_id=?)';$args[]=$vehicle;}
        if($from!==''){$where[]='p.taken_at>=?';$args[]=$from;}
        if($to!==''){$where[]='p.taken_at<?';$args[]=$to;}
        if($search!==''){$where[]="LOCATE(LOWER(?),LOWER(CONCAT_WS(' ',p.id,p.original_name,p.taken_at,p.description,p.stop_name)))>0";$args[]=$search;}
    }
    $linked="(EXISTS(SELECT 1 FROM shift_photos s WHERE s.photo_id=p.id) OR EXISTS(SELECT 1 FROM shift_part_photos s WHERE s.photo_id=p.id))";
    if(!in_array($match,['','linked','unlinked','unknown_time','manual'],true))respond(400,['ok'=>false,'error'=>'Neplatný filtr vazeb.']);
    if(!in_array($incomplete,['0','1'],true))respond(400,['ok'=>false,'error'=>'Neplatný filtr úplnosti.']);
    if($ids===''){
        if($incomplete==='1')$where[]="(p.taken_at IS NULL OR NULLIF(TRIM(p.stop_name),'') IS NULL OR NOT $linked OR NOT EXISTS(SELECT 1 FROM vehicle_photos v WHERE v.photo_id=p.id))";
        if($match==='linked')$where[]=$linked;
        if($match==='unlinked')$where[]='NOT '.$linked;
        if($match==='unknown_time')$where[]='p.taken_at IS NULL';
        if($match==='manual')$where[]="(EXISTS(SELECT 1 FROM shift_photos s WHERE s.photo_id=p.id AND s.source='manual') OR EXISTS(SELECT 1 FROM shift_part_photos s WHERE s.photo_id=p.id AND s.source='manual'))";
    }
    $where=implode(' AND ',$where);
    $q=$db->prepare('SELECT COUNT(*) FROM photos p WHERE '.$where);$q->execute($args);$total=(int)$q->fetchColumn();
    $offset=($page-1)*$limit;
    $q=$db->prepare("SELECT p.id,p.original_name,p.taken_at,p.description,p.stop_name,p.width,p.height,p.orientation,".$linked." AS linked,t.variant AS thumb_variant,w.variant AS web_variant FROM photos p LEFT JOIN photo_variants t ON t.photo_id=p.id AND t.variant='thumb' LEFT JOIN photo_variants w ON w.photo_id=p.id AND w.variant='web' WHERE ".$where." ORDER BY p.taken_at IS NULL,p.taken_at ".$direction.",p.id ".$direction." LIMIT ".$limit." OFFSET ".$offset);
    $q->execute($args);$rows=$q->fetchAll();
    foreach($rows as &$row){$row['id']=(string)$row['id'];$variant=$row['thumb_variant']??$row['web_variant'];$row['thumb']=$variant===null?null:photo_media_url($row['id'],$variant);$row['web']=$row['web_variant']===null?null:photo_media_url($row['id'],'web');unset($row['thumb_variant'],$row['web_variant']);}unset($row);
    if($rows){
        $ids=array_column($rows,'id');$marks=implode(',',array_fill(0,count($ids),'?'));
        $q=$db->prepare("SELECT a.photo_id,p.shift_date,p.part_no,p.order_no,p.front_vehicle,p.rear_vehicle,(SELECT GROUP_CONCAT(l.line ORDER BY l.seq SEPARATOR '+') FROM shift_part_lines l WHERE l.shift_date=p.shift_date AND l.part_no=p.part_no) AS line_codes FROM shift_part_photos a JOIN shift_parts p ON p.id=a.part_id WHERE a.photo_id IN ($marks) ORDER BY p.shift_date,p.part_no");$q->execute($ids);$parts=[];foreach($q->fetchAll(PDO::FETCH_ASSOC) as $p){$p['lines']=$p['line_codes'];unset($p['line_codes']);$parts[$p['photo_id']][]=$p;}
        $q=$db->prepare("SELECT photo_id,vehicle_id FROM vehicle_photos WHERE photo_id IN ($marks) ORDER BY vehicle_id");$q->execute($ids);$vehicles=[];foreach($q->fetchAll(PDO::FETCH_ASSOC) as $v)$vehicles[$v['photo_id']][]=$v['vehicle_id'];
        $q=$db->prepare("SELECT photo_id,shift_date FROM shift_photos WHERE photo_id IN ($marks) ORDER BY shift_date");$q->execute($ids);$shifts=[];foreach($q->fetchAll(PDO::FETCH_ASSOC) as $s)$shifts[$s['photo_id']][]=$s['shift_date'];
        foreach($rows as &$row){$row['parts']=$parts[$row['id']]??[];$row['vehicles']=$vehicles[$row['id']]??[];$row['shifts']=$shifts[$row['id']]??[];}unset($row);
    }
    respond(200,['ok'=>true,'photos'=>$rows,'total'=>$total,'page'=>$page,'limit'=>$limit,'upload_available'=>true]);
}
