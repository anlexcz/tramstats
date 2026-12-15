<?php
declare(strict_types=1);
// Run against the migrated development database. All test rows are rolled back.
require_once __DIR__.'/../backend/bootstrap.php';
require_once __DIR__.'/../backend/records.php';
require_once __DIR__.'/../backend/shift-editor.php';
function dict_check(bool $ok,string $label): void {
    if(!$ok)throw new RuntimeException('FAIL '.$label);
    echo "PASS $label\n";
}
function dict_reject(callable $fn,string $label,string $class=InvalidArgumentException::class): void {
    try{$fn();}catch(Throwable $e){if($e instanceof $class){dict_check(true,$label);return;}throw $e;}
    dict_check(false,$label);
}
$db=tramstats_db();
dict_check(dictionary_ready($db),'migration 009');
$db->beginTransaction();
try{
    $user=['id'=>null]; // No test account needed; audit rows are rolled back.
    $on=array_values(array_filter(dictionary_list($db,'shift_types'),static fn($r)=>$r['code']==='ON'))[0]??null;
    dict_check($on!==null&&(int)$on['allow_ps']===1&&(int)$on['allow_ss']===0&&(int)$on['usage']['roster']===9,'ON metadata and historical usage');
    dictionary_shift_allowed($db,'ON','ps');dict_check(true,'ON accepted as PS');
    dict_reject(fn()=>dictionary_shift_allowed($db,'ON','ss'),'ON rejected as SS');
    dict_reject(fn()=>dictionary_shift_allowed($db,'D','ps'),'D rejected as PS');
    dict_reject(fn()=>dictionary_save($db,$user,'shift_types',['code'=>'ON','allow_ss'=>1],$on['revision'],'update'),'ON permissions protected');
    dict_reject(fn()=>dictionary_save($db,$user,'shift_types',['code'=>'R','allow_ss'=>0]),'used SS permission protected');
    $date=(string)$db->query('SELECT date FROM shifts ORDER BY date DESC LIMIT 1')->fetchColumn();
    $snapshot=editor_snapshot($db,$date,true);
    $header=array_replace($snapshot['shift'],['shift_type'=>'ON']);
    dict_reject(fn()=>editor_apply($db,$user,['date'=>$date,'revision'=>$snapshot['revision'],'shift'=>$header,'parts'=>[],'breaks'=>[]]),'whole-shift editor rejects ON as SS');
    dict_reject(fn()=>dictionary_save($db,$user,'lines',['code'=>'1','category'=>'other_work']),'positive mileage protects driving classification');
    $code='T'.bin2hex(random_bytes(4));
    $new=dictionary_save($db,$user,'lines',['code'=>$code,'name'=>'Test F3','category'=>'other_work'],'','create');
    dict_check($new['km_policy']==='zero_if_missing'&&(int)$new['usage']['parts']===0,'new non-driving performance classified');
    dict_reject(fn()=>dictionary_save($db,$user,'lines',['code'=>$code,'name'=>'Duplicate','category'=>'day'],null,'create'),'duplicate create rejected',RuntimeException::class);
    $changed=dictionary_save($db,$user,'lines',['code'=>$code,'name'=>'Test F3 updated'],$new['revision'],'update');
    dict_check($changed['name']==='Test F3 updated'&&$changed['revision']!==$new['revision'],'revision-aware update');
    dict_reject(fn()=>dictionary_save($db,$user,'lines',['code'=>$code,'name'=>'Stale'],$new['revision'],'update'),'stale revision rejected',RuntimeException::class);
    dict_check((int)dictionary_one($db,"SELECT COUNT(*) FROM audit_log WHERE entity='lines' AND entity_key=?",[$code])===2,'create and update audit records');
    $type=(string)$db->query('SELECT code FROM vehicle_types ORDER BY code LIMIT 1')->fetchColumn();
    $vehicle=dictionary_save($db,$user,'vehicles',['id'=>$code,'type'=>$type],null,'create');
    dict_check($vehicle['family']===dictionary_one($db,'SELECT family FROM vehicle_types WHERE code=?',[$type]),'vehicle family derived from type');
    dict_reject(fn()=>dictionary_save($db,$user,'vehicles',['id'=>$code.'X','type'=>'__missing__'],null,'create'),'unknown vehicle type rejected');
    $db->rollBack();
    dict_check(!dictionary_one($db,'SELECT 1 FROM `lines` WHERE code=?',[$code])&&!dictionary_one($db,'SELECT 1 FROM vehicles WHERE id=?',[$code]),'test rows rolled back');
    dict_check(!(int)dictionary_one($db,"SELECT COUNT(*) FROM audit_log WHERE entity_key=?",[$code]),'test audit rows rolled back');
    echo "Dictionary API service tests complete\n";
}catch(Throwable $e){
    if($db->inTransaction())$db->rollBack();
    fwrite(STDERR,$e->getMessage().PHP_EOL);exit(1);
}
