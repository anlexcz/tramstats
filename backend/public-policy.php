<?php
declare(strict_types=1);
// Public projection is deliberately opt-in until the public router and UI are ready.
function public_cutoff(): string {
    return (new DateTimeImmutable('today',new DateTimeZone('Europe/Prague')))->format('Y-m-d');
}
function public_line_code(string $code): string {
    if(preg_match('/^8[0-9]+$/D',$code))return 'SJ';
    if(preg_match('/^[0-9]{2}$/D',$code)&&(int)$code>=50&&(int)$code<=89&&$code!=='73')return 'MJ';
    return $code;
}
function public_preview_enabled(): bool {
    return getenv('TRAMSTATS_PUBLIC_PREVIEW')==='1';
}
function public_shift_date_allowed(string $date,string $cutoff): bool {
    return preg_match('/^\d{4}-\d{2}-\d{2}$/D',$date)===1 && checkdate((int)substr($date,5,2),(int)substr($date,8,2),(int)substr($date,0,4)) && $date<$cutoff;
}
function public_media_allowed(string $id,string $variant,array $ids): bool {
    return in_array($variant,['web','thumb'],true)&&isset($ids[$id]);
}
function public_statistics_start(string $cutoff): string {
    return (new DateTimeImmutable($cutoff,new DateTimeZone('Europe/Prague')))->modify('-30 days')->format('Y-m-d');
}
function public_page_allowed(string $relative,string $cutoff): bool {
    if(in_array(rtrim($relative,'/'),['','index.html','smeny','vozy','statistiky','kalendar','smeny/index.html','vozy/index.html','statistiky/index.html'],true))return true;
    if(preg_match('~^smena/([0-9]{4})([0-9]{2})([0-9]{2})/?$~D',$relative,$m))return public_shift_date_allowed("$m[1]-$m[2]-$m[3]",$cutoff);
    return preg_match('~^vuz/[A-Za-z0-9._-]+/?$~D',$relative)===1;
}
function public_statistics_rows(string $table,array $rows,string $cutoff): array {
    if(!in_array($table,['shifts','shift_parts','shift_part_lines'],true))return $rows;
    $key=$table==='shifts'?'date':'shift_date';$start=public_statistics_start($cutoff);
    return array_values(array_filter($rows,static fn($r)=>isset($r[$key])&&$r[$key]>=$start&&$r[$key]<$cutoff));
}
function public_allowed_table(string $table): bool {
    return in_array($table,['shifts','shift_parts','shift_part_lines','vehicles','depots','lines','shift_types','photos','photo_variants','shift_photos','shift_part_photos','vehicle_photos'],true);
}
function public_photo_ids(PDO $db,string $cutoff): array {
    // Only ready photos explicitly linked to historical shifts; unknown/unlinked images stay private.
    if(!photos_v2($db))return [];
    $q=$db->prepare("SELECT DISTINCT p.id FROM photos p WHERE p.status='ready' AND p.taken_at IS NOT NULL AND p.taken_at<? AND (EXISTS(SELECT 1 FROM shift_photos sp WHERE sp.photo_id=p.id AND sp.shift_date<?) OR EXISTS(SELECT 1 FROM shift_part_photos pp JOIN shift_parts s ON s.id=pp.part_id WHERE pp.photo_id=p.id AND s.shift_date<?)) AND NOT EXISTS(SELECT 1 FROM shift_photos sp WHERE sp.photo_id=p.id AND sp.shift_date>=?) AND NOT EXISTS(SELECT 1 FROM shift_part_photos pp JOIN shift_parts s ON s.id=pp.part_id WHERE pp.photo_id=p.id AND s.shift_date>=?)");
    $q->execute(array_fill(0,5,$cutoff));
    return array_fill_keys($q->fetchAll(PDO::FETCH_COLUMN),true);
}
function public_project_rows(string $table,array $rows,string $cutoff,array $photoIds=[],array $maskedParts=[]): array {
    $fields=[
      'shifts'=>['date','shift_type','depot','split_seq'],
      'shift_parts'=>['shift_date','part_no','course','order_no','vehicle_type','front_vehicle','rear_vehicle','start_time','end_time','start_day_offset','km'],
      'shift_part_lines'=>['shift_date','part_no','seq','line','km'],
      'vehicles'=>['id','type','family'],'depots'=>['code','name'],
      'lines'=>['code','alias','name','category','km_policy','show_overview'],
      'shift_types'=>['code','name','display_name','category','sort_order','allow_ss','active'],
      'photos'=>['id','taken_at','original_file'],
      'photo_variants'=>['photo_id','variant','width','height','file'],
      'shift_photos'=>['shift_date','photo_id','sort_order'],
      'shift_part_photos'=>['shift_date','part_no','photo_id'],
      'vehicle_photos'=>['vehicle_id','photo_id']
    ];
    if(!isset($fields[$table]))return [];
    $out=[];
    foreach($rows as $row){
        if(in_array($table,['shifts','shift_parts','shift_part_lines','shift_photos','shift_part_photos'],true)){
            $date=$row[$table==='shifts'?'date':'shift_date']??null;
            if(!is_string($date)||!public_shift_date_allowed($date,$cutoff))continue;
        }
        if($table==='shifts'&&empty($row['shift_type']))continue;
        if(in_array($table,['photos','photo_variants','shift_photos','shift_part_photos','vehicle_photos'],true)&&!isset($photoIds[$row[$table==='photos'?'id':'photo_id']??'']))continue;
        if($table==='photo_variants'&&!in_array($row['variant']??'', ['web','thumb'],true))continue;
        if($table==='photos')$row['original_file']=photo_media_url((string)$row['id'],'web');
        if($table==='lines'&&public_line_code((string)$row['code'])!==(string)$row['code'])continue;
        if($table==='shift_part_lines')$row['line']=public_line_code((string)$row['line']);
        if($table==='shift_parts'&&isset($maskedParts[$row['shift_date'].'|'.$row['part_no']])){$row['course']=null;$row['order_no']=null;}
        $out[]=array_intersect_key($row,array_flip($fields[$table]));
    }
    if($table==='lines'){
        $out=array_values(array_filter($out,static fn($r)=>!in_array($r['code'],['SJ','MJ'],true)));
        foreach(['SJ'=>'Služební jízda','MJ'=>'Manipulační jízda'] as $code=>$name)$out[]=['code'=>$code,'alias'=>$code,'name'=>$name,'category'=>'special','km_policy'=>'required','show_overview'=>'1'];
    }
    return $out;
}
function public_rows(PDO $db,string $table,string $cutoff,bool $statistics=false): array {
    if(!public_allowed_table($table))return [];
    $photos=in_array($table,['photos','photo_variants','shift_photos','shift_part_photos','vehicle_photos'],true)?public_photo_ids($db,$cutoff):[];
    if(in_array($table,['photos','photo_variants','shift_photos','shift_part_photos','vehicle_photos'],true)&&!$photos)return [];
    $masked=[];
    if($table==='shift_parts')foreach(tramstats_rows($db,'shift_part_lines') as $line)if(public_line_code((string)$line['line'])!==(string)$line['line'])$masked[$line['shift_date'].'|'.$line['part_no']]=true;
    $rows=tramstats_rows($db,$table);
    if(in_array($table,['shift_parts','shift_part_lines','shift_photos','shift_part_photos'],true)){
        $q=$db->prepare("SELECT date FROM shifts WHERE date<? AND shift_type IS NOT NULL AND shift_type<>''");
        $q->execute([$cutoff]);$dates=array_fill_keys($q->fetchAll(PDO::FETCH_COLUMN),true);
        $rows=array_values(array_filter($rows,static fn($row)=>isset($dates[$row['shift_date']??''])));
    }
    $projected=public_project_rows($table,$rows,$cutoff,$photos,$masked);
    return $statistics?public_statistics_rows($table,$projected,$cutoff):$projected;
}
