<?php
declare(strict_types=1);
require __DIR__.'/../backend/bootstrap.php';
require __DIR__.'/../backend/public-policy.php';
function check(bool $ok,string $label): void {if(!$ok)throw new RuntimeException($label);echo "PASS $label\n";}
foreach(['8'=>'8','80'=>'SJ','89'=>'SJ','812'=>'SJ','73'=>'73','50'=>'MJ','79'=>'MJ','90'=>'90'] as $a=>$b)check(public_line_code((string)$a)===$b,"line $a");
$cut='2026-12-17';
$r=public_project_rows('shifts',[['date'=>'2026-12-16','shift_type'=>'O','planned_shift'=>'R','note'=>'private'],['date'=>$cut,'shift_type'=>'R'],['date'=>'2026-12-15','shift_type'=>null,'planned_shift'=>'R']],$cut);
check(count($r)===1&&!isset($r[0]['note'])&&!array_key_exists('planned_shift',$r[0]),'past actual shifts only');
$r=public_project_rows('shift_parts',[['shift_date'=>'2026-12-16','part_no'=>1,'course'=>'secret','order_no'=>'3','note'=>'private','km'=>10]],$cut,[],['2026-12-16|1'=>true]);
check($r[0]['course']===null&&$r[0]['order_no']===null&&!isset($r[0]['note'])&&$r[0]['km']===10,'masked part');
check(!public_allowed_table('breaks')&&!public_allowed_table('rosters')&&!public_allowed_table('shift_courses'),'private tables denied');
$r=public_project_rows('photos',[['id'=>'1','taken_at'=>'2026-12-15','description'=>'private'],['id'=>'2']],$cut,['1'=>true]);
check(count($r)===1&&!isset($r[0]['description'])&&str_ends_with($r[0]['original_file'],'/web'),'photo allowlist');

check(public_shift_date_allowed('2026-12-16',$cut)&&!public_shift_date_allowed($cut,$cut)&&!public_shift_date_allowed('2026-02-30',$cut),'valid historical dates only');
check(public_media_allowed('1','web',['1'=>true])&&!public_media_allowed('1','orig',['1'=>true])&&!public_media_allowed('2','thumb',['1'=>true]),'media authorization');

check(public_statistics_start($cut)==='2026-11-17','rolling 30 closed days');
check(public_page_allowed('smena/20261216/',$cut,['2026-12-16'=>true])&&!public_page_allowed('smena/20261217/',$cut)&&!public_page_allowed('smena/20261216/upravit/',$cut)&&!public_page_allowed('sprava/',$cut),'public route allowlist');
check(count(public_statistics_rows('shifts',[['date'=>'2026-11-16'],['date'=>'2026-11-17'],['date'=>'2026-12-16'],['date'=>'2026-12-17']],$cut))===2,'statistics window');

$tz=new DateTimeZone('Europe/Prague');
$at=static fn(string $time):DateTimeImmutable=>new DateTimeImmutable($time,$tz);
$night=['start_time'=>'23:00','end_time'=>'01:00','start_day_offset'=>0];
check(!public_part_finished('2026-12-16',$night,$at('2026-12-17 00:00:00')),'overnight hidden at midnight');
check(!public_part_finished('2026-12-16',$night,$at('2026-12-17 00:59:59')),'overnight hidden before end');
check(public_part_finished('2026-12-16',$night,$at('2026-12-17 01:00:00')),'overnight visible at end on next day');
check(!public_part_finished('2026-12-16',['start_time'=>'06:00','end_time'=>'14:00','start_day_offset'=>0],$at('2026-12-16 20:00:00')),'same day still hidden');
check(!public_part_finished('2026-12-16',['start_time'=>'01:00','end_time'=>'02:00','start_day_offset'=>1],$at('2026-12-17 01:59:59')),'explicit day offset hidden until end');
check(!public_page_allowed('smena/20261216/',$cut,[]),'unfinished route denied');
