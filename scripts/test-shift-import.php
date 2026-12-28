<?php
declare(strict_types=1);
require_once __DIR__.'/../backend/records.php';
require_once __DIR__.'/../backend/shift-editor.php';
require_once __DIR__.'/../backend/shift-import.php';
function check_import(bool $ok,string $label): void {if(!$ok)throw new RuntimeException($label);echo "PASS $label\n";}
function reject_import(callable $fn,string $label): void {try{$fn();}catch(InvalidArgumentException $e){check_import(true,$label);return;}check_import(false,$label);}
$p=['course'=>null,'lines'=>['5','6'],'order'=>'6','vehicles'=>['9272'],'from'=>'13:15','to'=>'00:25','km'=>'80.763+41.376','note'=>null];
$s=['date'=>'2026-12-15','ps'=>'R','ss'=>'O','depot'=>'KO','split_seq'=>null,'note'=>null,'parts'=>[$p],'breaks'=>[]];
$input=['version'=>1,'shifts'=>[$s]];
$r=import_payload($input)[$s['date']];
check_import($r['parts'][0]['km']==='122.139','exact kilometres');
check_import($r['parts'][0]['lines'][1]['km']==='41.376','line split');
$input['shifts'][0]['parts'][0]['km']=null;
check_import(import_payload($input)[$s['date']]['parts'][0]['km']===null,'unknown km remains null');
reject_import(fn()=>import_payload(['version'=>1,'shifts'=>[$s,$s]]),'duplicate date');
$input['shifts'][0]['parts'][0]['km']='-1';
reject_import(fn()=>import_payload($input),'negative km');
$input['shifts'][0]['parts'][0]['km']='1+2+3';
reject_import(fn()=>import_payload($input),'invalid split');
$old=['parts'=>[],'lines'=>[],'tags'=>[],'part_photos'=>[],'courses'=>[],'revision'=>'test'];
check_import(import_prepare($r,$old)['parts'][0]['source_part_no']===null,'new part identity');
$old['parts']=[['part_no'=>4,'start_time'=>'13:15:00','end_time'=>'00:25:00','order_no'=>'6','front_vehicle'=>'9272','rear_vehicle'=>null,'vehicle_type'=>'15T']];
$old['lines']=[['part_no'=>4,'line'=>'5'],['part_no'=>4,'line'=>'6']];
$old['tags']=[['part_no'=>4,'tag_id'=>1]];
check_import((int)import_prepare($r,$old)['parts'][0]['source_part_no']===4,'identity follows performance');
$r['parts'][0]['start_time']='13:16:00';
reject_import(fn()=>import_prepare($r,$old),'linked part cannot be silently removed');
$auto=$s;unset($auto['ps'],$auto['ss'],$auto['split_seq']);
$auto['parts'][0]['from']='07:34';$auto['parts'][0]['to']='19:02';
$r=import_payload(['version'=>1,'shifts'=>[$auto]])[$s['date']];
$empty=['shift'=>null,'roster_code'=>'R','parts'=>[],'lines'=>[],'tags'=>[],'part_photos'=>[],'courses'=>[],'revision'=>'test'];
$prepared=import_prepare($r,$empty);
check_import($prepared['shift']['planned_shift']==='R','new PS from roster');
check_import($prepared['shift']['shift_type']==='R','automatic morning SS for 07:34–19:02');
check_import(import_classify([['start_time'=>'08:00:00','end_time'=>'20:00:00']])['code']==='CD','automatic all-day SS');
check_import(import_classify([['start_time'=>'10:35:00','end_time'=>'20:37:00']])['code']==='O','automatic afternoon SS');
$empty['shift']=['planned_shift'=>null];
check_import(import_prepare($r,$empty)['shift']['planned_shift']===null,'existing unknown PS preserved');
$auto['parts'][0]['from']='06:24';$auto['parts'][0]['to']='09:18';
$auto['parts'][]=array_replace($auto['parts'][0],['from'=>'12:37','to'=>'19:51']);
$r=import_payload(['version'=>1,'shifts'=>[$auto]])[$s['date']];
$prepared=import_prepare($r,$empty);
check_import($prepared['shift']['shift_type']==='Š'&&$prepared['shift']['split_seq']===1,'automatic split duty');
echo "Import smoke tests complete\n";

$notes=$s;unset($notes['note'],$notes['parts'][0]['note']);
$parseNotes=static fn($x)=>import_payload(['version'=>1,'shifts'=>[$x]])[$x['date']];
$blank=['shift'=>null,'parts'=>[],'lines'=>[],'tags'=>[],'part_photos'=>[],'courses'=>[],'revision'=>'test'];
$n=import_prepare($parseNotes($notes),$blank);
check_import($n['shift']['note']===null&&$n['parts'][0]['note']===null,'omitted notes new');
$old['shift']=['note'=>'header old'];$old['parts'][0]['note']='part old';
$n=import_prepare($parseNotes($notes),$old);
check_import($n['shift']['note']==='header old'&&$n['parts'][0]['note']==='part old','omitted notes preserve matched identity');
$notes['parts'][0]['source_part_no']=4;$notes['parts'][0]['from']='13:16';
$n=import_prepare($parseNotes($notes),$old);
check_import($n['parts'][0]['note']==='part old','explicit identity preserves note');
foreach(['','new text',null] as $value){$notes['note']=$value;$notes['parts'][0]['note']=$value;$n=import_prepare($parseNotes($notes),$old);check_import($n['shift']['note']===$value&&$n['parts'][0]['note']===$value,'explicit note '.var_export($value,true));}
