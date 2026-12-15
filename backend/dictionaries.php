<?php
declare(strict_types=1);
// F3: authoritative dictionary writes. Keys are immutable; no physical deletion.
function dictionary_specs(): array {
    return [
        'vehicles'=>['vehicles','id',['type']],
        'vehicle_types'=>['vehicle_types','code',['family']],
        'lines'=>['lines','code',['alias','name','category','km_policy','show_overview']],
        'depots'=>['depots','code',['name']],
        'shift_types'=>['shift_types','code',['name','display_name','category','allow_ps','allow_ss','sort_order','active']],
        'tags'=>['tags','id',['code','name']],
    ];
}
function dictionary_one(PDO $db,string $sql,array $args): mixed {
    $q=$db->prepare($sql);$q->execute($args);return $q->fetchColumn();
}
function dictionary_ready(PDO $db): bool {
    return (bool)dictionary_one($db,'SELECT 1 FROM schema_migrations WHERE version=?',['009_dictionaries']);
}
function dictionary_text(mixed $value,int $max,bool $required=true): ?string {
    if(!is_string($value)&&!is_int($value)&&$value!==null)throw new InvalidArgumentException('Neplatná textová hodnota.');
    $v=trim((string)$value);
    if($v===''){if($required)throw new InvalidArgumentException('Chybí povinná hodnota.');return null;}
    if(!preg_match('//u',$v)||preg_match('/[\x00-\x1F\x7F]/u',$v)||preg_match_all('/./us',$v)>$max)throw new InvalidArgumentException('Neplatná nebo příliš dlouhá hodnota.');
    return $v;
}
function dictionary_enum(mixed $v,array $choices): string {
    if(!is_string($v)||!in_array($v,$choices,true))throw new InvalidArgumentException('Neplatná klasifikace.');
    return $v;
}
function dictionary_flag(mixed $v): int {
    if(!in_array($v,[0,1,'0','1',false,true],true))throw new InvalidArgumentException('Neplatná logická hodnota.');
    return (int)$v;
}
function dictionary_line_categories(): array {
    return ['day','night','replacement','manipulation','training_drive','reserve','other_work','partial_leave','special_service'];
}
function dictionary_km_policy(string $category): string {
    return in_array($category,['reserve','other_work','partial_leave'],true)?'zero_if_missing':'required';
}
function dictionary_shift_allowed(PDO $db,?string $code,string $role,?string $previous=null): void {
    if($code===null&&$role==='ps')return;
    if(!in_array($role,['ps','ss'],true))throw new LogicException('Invalid shift role');
    if($code===null||$code==='')throw new InvalidArgumentException('Chybí kód směny.');
    $q=$db->prepare('SELECT allow_ps,allow_ss,active FROM shift_types WHERE code=?'.($db->inTransaction()?' FOR UPDATE':''));$q->execute([$code]);$row=$q->fetch(PDO::FETCH_ASSOC);
    if(!$row||!(int)$row['allow_'.$role]||(!(int)$row['active']&&$code!==$previous))throw new InvalidArgumentException('Kód '.$code.' nelze použít jako '.strtoupper($role).'.');
}
function dictionary_usage(PDO $db,string $entity,string $key): array {
    $sql=match($entity){
        'vehicles'=>['parts'=>'SELECT COUNT(*) FROM shift_parts WHERE front_vehicle=? OR rear_vehicle=?','photos'=>'SELECT COUNT(*) FROM vehicle_photos WHERE vehicle_id=?'],
        'vehicle_types'=>['vehicles'=>'SELECT COUNT(*) FROM vehicles WHERE type=?','parts'=>'SELECT COUNT(*) FROM shift_parts WHERE vehicle_type=?'],
        'lines'=>['parts'=>'SELECT COUNT(*) FROM shift_part_lines WHERE line=?'],
        'depots'=>['shifts'=>'SELECT COUNT(*) FROM shifts WHERE depot=?','legacy_plans'=>'SELECT COUNT(*) FROM planned_shifts WHERE depot=?'],
        'shift_types'=>['ss'=>'SELECT COUNT(*) FROM shifts WHERE shift_type=?','ps'=>'SELECT COUNT(*) FROM shifts WHERE planned_shift=?','roster'=>'SELECT COUNT(*) FROM roster_days WHERE roster_code=?','legacy_plans'=>'SELECT COUNT(*) FROM planned_shifts WHERE shift_type=?'],
        'tags'=>['parts'=>'SELECT COUNT(*) FROM shift_part_tags WHERE tag_id=?'],
        default=>throw new InvalidArgumentException('Neznámý číselník.'),
    };
    $out=[];foreach($sql as $label=>$query){if($label==='legacy_plans'&&!dictionary_one($db,"SELECT 1 FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name='planned_shifts'",[])){$out[$label]=0;continue;}$out[$label]=(int)dictionary_one($db,$query,array_fill(0,substr_count($query,'?'),$key));}return $out;
}
function dictionary_revision(array $row): string {
    ksort($row);return hash('sha256',json_encode($row,JSON_THROW_ON_ERROR));
}
function dictionary_list(PDO $db,string $entity): array {
    $spec=dictionary_specs()[$entity]??null;if(!$spec)throw new InvalidArgumentException('Neznámý číselník.');
    [$table,$key]=$spec;$rows=$db->query("SELECT * FROM `$table` ORDER BY `$key`")->fetchAll(PDO::FETCH_ASSOC);
    foreach($rows as &$row){$row['revision']=dictionary_revision($row);$row['usage']=dictionary_usage($db,$entity,(string)$row[$key]);}unset($row);
    return $rows;
}
function dictionary_save(PDO $db,array $user,string $entity,array $data,?string $revision=null,?string $mode=null): array {
    if(!$db->inTransaction())throw new LogicException('Transaction required');
    $spec=dictionary_specs()[$entity]??null;if(!$spec)throw new InvalidArgumentException('Neznámý číselník.');
    [$table,$key,$fields]=$spec;
    if(array_diff(array_keys($data),[$key,...$fields,...($entity==='vehicles'?['family']:[])]))throw new InvalidArgumentException('Neznámé pole číselníku.');
    $keyValue=dictionary_text($data[$key]??null,match($entity){'vehicles'=>16,'vehicle_types'=>30,'tags'=>20,default=>10},$entity!=='tags');
    if($entity==='tags'&&$keyValue!==null&&(!ctype_digit($keyValue)||$keyValue==='0'))throw new InvalidArgumentException('Neplatný identifikátor štítku.');
    $old=null;
    if($keyValue!==null){$q=$db->prepare("SELECT * FROM `$table` WHERE `$key`=? FOR UPDATE");$q->execute([$keyValue]);$old=$q->fetch(PDO::FETCH_ASSOC)?:null;}
    if($mode==='create'&&$old)throw new RuntimeException('Položka již existuje.');
    if($mode==='update'&&(!$old||$revision===null||!hash_equals(dictionary_revision($old),$revision)))throw new RuntimeException('Položka se změnila. Načtěte ji znovu.');
    if($entity==='tags'&&!$old&&$keyValue!==null)throw new InvalidArgumentException('ID nového štítku přiděluje databáze.');
    $v=array_replace($old??[],array_intersect_key($data,array_flip($fields)));
    $usage=$old?dictionary_usage($db,$entity,$keyValue):[];
    $out=match($entity){
        'vehicles'=>['type'=>dictionary_text($v['type']??null,30)],
        'vehicle_types'=>['family'=>dictionary_text($v['family']??null,20)],
        'lines'=>['alias'=>dictionary_text($v['alias']??null,20,false),'name'=>dictionary_text($v['name']??null,100,false),'category'=>dictionary_enum($v['category']??null,dictionary_line_categories()),'show_overview'=>dictionary_enum($v['show_overview']??'always',['always','conditional','never'])],
        'depots'=>['name'=>dictionary_text($v['name']??null,100)],
        'shift_types'=>['name'=>dictionary_text($v['name']??null,100),'display_name'=>dictionary_text($v['display_name']??null,100,false),'category'=>dictionary_enum($v['category']??null,['work','free','sick','other']),'allow_ps'=>dictionary_flag($v['allow_ps']??null),'allow_ss'=>dictionary_flag($v['allow_ss']??null),'active'=>dictionary_flag($v['active']??1)],
        'tags'=>['code'=>dictionary_text($v['code']??null,50),'name'=>dictionary_text($v['name']??null,100)],
    };
    if($entity==='vehicles'){
        $family=dictionary_one($db,'SELECT family FROM vehicle_types WHERE code=? FOR UPDATE',[$out['type']]);
        if($family===false)throw new InvalidArgumentException('Neznámý typ vozu.');
        $out['family']=$family;
        if(isset($data['family'])&&$data['family']!==$family)throw new InvalidArgumentException('Rodina musí odpovídat typu vozu.');
        if($old&&($usage['parts']||$usage['photos'])&&$old['family']!==$family)throw new InvalidArgumentException('Změna rodiny používaného vozu vyžaduje samostatný audit.');
        if($old&&$out['type']!==$old['type']&&dictionary_one($db,'SELECT 1 FROM shift_parts WHERE (front_vehicle=? OR rear_vehicle=?) AND vehicle_type IS NOT NULL AND vehicle_type NOT IN (?,?) LIMIT 1',[$keyValue,$keyValue,$family,$out['type']]))throw new InvalidArgumentException('Typ je v rozporu s historickým výkonem.');
    }
    if($entity==='vehicle_types'&&$old&&$out['family']!==$old['family']&&array_sum($usage)>0)throw new InvalidArgumentException('Rodina používaného typu je chráněna.');
    if($entity==='lines'){
        $out['km_policy']=dictionary_km_policy($out['category']);
        if(array_key_exists('km_policy',$data)&&$data['km_policy']!==$out['km_policy'])throw new InvalidArgumentException('Pravidlo kilometrů neodpovídá kategorii.');
        if($out['km_policy']==='zero_if_missing'&&dictionary_one($db,'SELECT 1 FROM shift_part_lines WHERE line=? AND km>0 LIMIT 1',[$keyValue]))throw new InvalidArgumentException('Výkon má doložené kladné kilometry.');
    }
    if($entity==='shift_types'){
        $sort=$v['sort_order']??99;
        if((!is_int($sort)&&!is_string($sort))||!ctype_digit((string)$sort)||(int)$sort>65535)throw new InvalidArgumentException('Neplatné pořadí.');
        $out['sort_order']=(int)$sort;
        if(!$out['allow_ps']&&!$out['allow_ss'])throw new InvalidArgumentException('Typ směny musí mít alespoň jedno použití.');
        if($keyValue==='ON'&&(!$out['allow_ps']||$out['allow_ss']))throw new InvalidArgumentException('ON je pouze plánovaná směna.');
        if($old&&(!$out['allow_ss']&&$usage['ss']||!$out['allow_ps']&&($usage['ps']||$usage['roster']||$usage['legacy_plans'])))throw new InvalidArgumentException('Změna by zneplatnila historické směny nebo turnus.');
    }
    if($entity==='tags'&&$old&&$out['code']!==$old['code']&&array_sum($usage)>0)throw new InvalidArgumentException('Kód používaného štítku je chráněn.');
    if($old){
        $set=implode(',',array_map(static fn($k)=>"`$k`=?",array_keys($out)));
        $q=$db->prepare("UPDATE `$table` SET $set WHERE `$key`=?");$q->execute([...array_values($out),$keyValue]);
    }else{
        if($keyValue!==null)$out=[$key=>$keyValue,...$out];
        $cols=implode(',',array_map(static fn($k)=>"`$k`",array_keys($out)));
        $q=$db->prepare("INSERT INTO `$table` ($cols) VALUES (".implode(',',array_fill(0,count($out),'?')).")");$q->execute(array_values($out));
        if($keyValue===null)$keyValue=$db->lastInsertId();
    }
    $q=$db->prepare("SELECT * FROM `$table` WHERE `$key`=?");$q->execute([$keyValue]);$after=$q->fetch(PDO::FETCH_ASSOC);
    if($old!==$after){$q=$db->prepare('INSERT INTO audit_log(user_id,action,entity,entity_key,before_data,after_data) VALUES (?,?,?,?,?,?)');$q->execute([$user['id'],$old?'update':'create',$entity,$keyValue,$old?json_encode($old,JSON_THROW_ON_ERROR):null,json_encode($after,JSON_THROW_ON_ERROR)]);}
    return [...$after,'revision'=>dictionary_revision($after),'usage'=>dictionary_usage($db,$entity,$keyValue)];
}
function dictionary_action(PDO $db,array $user,string $action,?array $body=null): never {
    if(!dictionary_ready($db))respond(409,['ok'=>false,'error'=>'Vyžaduje migraci 009.']);
    try{
        if($action==='dictionaries'){
            $entity=$_GET['entity']??null;
            if(!is_string($entity))throw new InvalidArgumentException('Chybí číselník.');
            $families=$db->query('SELECT DISTINCT family FROM vehicle_types ORDER BY family')->fetchAll(PDO::FETCH_COLUMN);
            respond(200,['ok'=>true,'entity'=>$entity,'rows'=>dictionary_list($db,$entity),'families'=>$families,'line_categories'=>dictionary_line_categories()]);
        }
        $entity=$body['entity']??null;$data=$body['values']??null;
        if(!is_string($entity)||!is_array($data))throw new InvalidArgumentException('Neplatný požadavek.');
        $mode=$body['mode']??null;$revision=$body['revision']??null;
        if($action==='dictionary_save'&&(!in_array($mode,['create','update'],true)||($mode==='update'&&!is_string($revision))))throw new InvalidArgumentException('Chybí režim nebo revize.');
        $db->beginTransaction();$row=dictionary_save($db,$user,$entity,$data,is_string($revision)?$revision:null,$action==='dictionary_save'?$mode:null);$db->commit();
        respond(200,['ok'=>true,'row'=>$row]);
    }catch(InvalidArgumentException $e){if($db->inTransaction())$db->rollBack();respond(400,['ok'=>false,'error'=>$e->getMessage()]);}
    catch(RuntimeException $e){if($db->inTransaction())$db->rollBack();if($e instanceof PDOException){error_log($e->getMessage());respond(409,['ok'=>false,'error'=>'Konflikt číselníku nebo historických vazeb.']);}respond(409,['ok'=>false,'error'=>$e->getMessage()]);}
}
