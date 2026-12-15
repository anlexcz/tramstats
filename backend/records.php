<?php
declare(strict_types=1);
require_once __DIR__.'/dictionaries.php';
// Explicit allowlist; never accept table or column names directly from clients.
function record_specs(?PDO $db=null): array {
    $specs=[
        'tags'=>['tags',['id'],['code','name'],['code','name']],
        'parts'=>['shift_parts',['shift_date','part_no'],['course','order_no','vehicle_type','front_vehicle','rear_vehicle','start_time','end_time','start_day_offset','km','note'],['start_time','end_time','start_day_offset']],
        'part_lines'=>['shift_part_lines',['shift_date','part_no','seq'],['line','km'],['line']],
        'breaks'=>['breaks',['shift_date','break_no'],['start_time','end_time','start_day_offset','from_place','to_place','note'],['start_time','end_time','start_day_offset']],
        'courses'=>['shift_courses',['shift_date','course'],['is_snack'],['is_snack']],
        'vehicles'=>['vehicles',['id'],['type','family'],['type','family']],
        'vehicle_types'=>['vehicle_types',['code'],['family'],['family']],
        'lines'=>['lines',['code'],['alias','name'],[]],
        'depots'=>['depots',['code'],['name'],['name']],
        'shift_types'=>['shift_types',['code'],['name'],['name']],
        'shift_photos'=>['shift_photos',['shift_date','photo_id'],['sort_order'],[]],
        'part_photos'=>['shift_part_photos',['shift_date','part_no','photo_id'],[],[]],
        'vehicle_photos'=>['vehicle_photos',['vehicle_id','photo_id'],[],[]],
        'photos'=>['photos',['id'],['original_file','taken_at','description'],['original_file']],
        'shifts'=>['shifts',['date'],['shift_type','planned_shift','depot','split_seq','note','completion_status','closure_reason'],['shift_type','completion_status']],
    ];
    if($db!==null&&dictionary_ready($db)){
        $specs['lines'][2]=['alias','name','category','km_policy','show_overview'];
        $specs['shift_types'][2]=['name','display_name','category','allow_ps','allow_ss','sort_order','active'];
    }
    if($db!==null&&photos_v2($db))foreach(['photos','shift_photos','part_photos','vehicle_photos'] as $key)unset($specs[$key]);
    return $specs;
}
function record_value(string $column,mixed $value,bool $required): mixed {
    if($value===''||$value===null){if($required)throw new InvalidArgumentException("Required: $column");return null;}
    if(!is_string($value)&&!is_int($value)&&!is_float($value))throw new InvalidArgumentException("Invalid: $column");
    $v=(string)$value;
    if(in_array($column,['date','shift_date'],true)){
        if(!preg_match('/^\d{4}-\d{2}-\d{2}$/D',$v)||!checkdate((int)substr($v,5,2),(int)substr($v,8,2),(int)substr($v,0,4)))throw new InvalidArgumentException("Invalid date: $column");
    }
    if(in_array($column,['start_time','end_time'],true)&&!preg_match('/^(?:[01]?\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/D',$v))throw new InvalidArgumentException("Invalid time: $column");
    if(in_array($column,['part_no','seq','break_no','split_seq','start_day_offset','sort_order'],true)){
        $min=in_array($column,['start_day_offset','sort_order'],true)?0:1;
        if(!ctype_digit($v)||(int)$v<$min||(int)$v>32767)throw new InvalidArgumentException("Invalid integer: $column");
    }
    if($column==='km'){
        $v=str_replace(',','.',$v);
        if(!preg_match('/^\d{1,7}(?:\.\d{1,3})?$/D',$v))throw new InvalidArgumentException('Invalid km');
    }
    if($column==='is_snack'&&!in_array($v,['0','1'],true))throw new InvalidArgumentException('Invalid is_snack');
    if($column==='status'&&!in_array($v,['planned','cancelled'],true))throw new InvalidArgumentException('Invalid status');
    if($column==='completion_status'&&!in_array($v,['unreviewed','incomplete','complete'],true))throw new InvalidArgumentException('Invalid completion status');
    if($column==='taken_at'){
        $v=str_replace('T',' ',$v);
        if(!preg_match('/^\d{4}-\d{2}-\d{2} [0-2]\d:[0-5]\d(?::[0-5]\d)?$/D',$v))throw new InvalidArgumentException('Invalid photo date');
    }
    if(strlen($v)>65535)throw new InvalidArgumentException("Value too long: $column");
    return $v;
}
function record_action(PDO $db,string $action,array $body): void {
    $specs=record_specs($db);$entity=$body['entity']??'';
    if(!is_string($entity)||!isset($specs[$entity]))respond(400,['ok'=>false,'error'=>'Unknown entity']);
    [$table,$keys,$fields,$required]=$specs[$entity];
    $quote=static fn(string $s):string=>chr(96).$s.chr(96);
    $name=$quote($table);
    $where=implode(' AND ',array_map(static fn($k)=>$quote($k).'=?',$keys));
    try{
        $data=$body['values']??[];
        if(!is_array($data))throw new InvalidArgumentException('Invalid values');
        $keyValues=[];foreach($keys as $k)$keyValues[]=record_value($k,$data[$k]??null,true);
        if($action==='delete_record'){
            if(($body['confirm']??false)!==true)throw new InvalidArgumentException('Confirmation required');
            if(in_array($entity,['vehicles','vehicle_types','lines','depots','shift_types','photos','tags'],true))throw new InvalidArgumentException('Dictionary/photo deletion is disabled');
            $q=$db->prepare("DELETE FROM $name WHERE $where");$q->execute($keyValues);
            respond(200,['ok'=>true,'deleted'=>$q->rowCount()]);
        }
        if($action!=='save_record')throw new InvalidArgumentException('Invalid action');
        $values=array_combine($keys,$keyValues);
        foreach($fields as $f){if(array_key_exists($f,$data))$values[$f]=record_value($f,$data[$f],in_array($f,$required,true));}
        $db->beginTransaction();
        $q=$db->prepare("SELECT * FROM $name WHERE $where FOR UPDATE");$q->execute($keyValues);$old=$q->fetch();
        if(!$old){foreach($required as $f)if(!isset($values[$f]))throw new InvalidArgumentException("Required: $f");}
        if($entity==='shifts'&&dictionary_ready($db)){
            $effective=array_replace($old?:[],$values);
            dictionary_shift_allowed($db,$effective['shift_type']??null,'ss',$old['shift_type']??null);
            dictionary_shift_allowed($db,$effective['planned_shift']??null,'ps',$old['planned_shift']??null);
        }
        if($entity==='shifts'&&array_key_exists('completion_status',$values)){
            $values['closed_at']=$values['completion_status']==='complete'?($old['closed_at']??gmdate('Y-m-d H:i:s')):null;
        }
        if($old){
            $changes=array_diff_key($values,array_flip($keys));
            if($changes){$set=implode(',',array_map(static fn($k)=>$quote($k).'=?',array_keys($changes)));$q=$db->prepare("UPDATE $name SET $set WHERE $where");$q->execute([...array_values($changes),...$keyValues]);}
        }else{
            $cols=implode(',',array_map($quote,array_keys($values)));$marks=implode(',',array_fill(0,count($values),'?'));
            $q=$db->prepare("INSERT INTO $name ($cols) VALUES ($marks)");$q->execute(array_values($values));
        }
        $db->commit();respond(200,['ok'=>true]);
    }catch(InvalidArgumentException $e){if($db->inTransaction())$db->rollBack();respond(400,['ok'=>false,'error'=>$e->getMessage()]);}
    catch(PDOException $e){if($db->inTransaction())$db->rollBack();error_log($e->getMessage());respond(409,['ok'=>false,'error'=>'Záznam nelze uložit: zkontrolujte číselníky, vazby a povinné hodnoty.']);}
}
