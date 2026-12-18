<?php
declare(strict_types=1);
require __DIR__.'/../backend/bootstrap.php';
require __DIR__.'/../backend/public-policy.php';
if(PHP_SAPI!=='cli'||getenv('TRAMSTATS_DB_NAME')!=='tramstats_test')throw new RuntimeException('Use tramstats_test only');
$db=tramstats_db();
if($db->query('SELECT DATABASE()')->fetchColumn()!=='tramstats_test')throw new RuntimeException('Wrong database');
function verify_public(bool $ok,string $label): void {if(!$ok)throw new RuntimeException($label);echo "PASS $label\n";}
$tz=new DateTimeZone('Europe/Prague');
$before=new DateTimeImmutable('2098-12-17 00:59:59',$tz);
$after=new DateTimeImmutable('2098-12-17 01:00:00',$tz);
$date='2098-12-16';
$db->beginTransaction();
try{
    $type=$db->query('SELECT code FROM shift_types ORDER BY code LIMIT 1')->fetchColumn();
    $line=$db->query('SELECT code FROM `lines` ORDER BY code LIMIT 1')->fetchColumn();
    if(!$type||!$line)throw new RuntimeException('Missing test dictionaries');
    $q=$db->prepare('INSERT INTO shifts(date,shift_type) VALUES(?,?)');$q->execute([$date,$type]);
    $q=$db->prepare("INSERT INTO shift_parts(shift_date,part_no,start_time,end_time,start_day_offset,km) VALUES(?,1,'23:00','01:00',0,1)");
    $q->execute([$date]);$partId=(string)$db->lastInsertId();
    $q=$db->prepare('INSERT INTO shift_part_lines(shift_date,part_no,seq,line,km) VALUES(?,1,1,?,1)');$q->execute([$date,$line]);
    foreach(['shifts','shift_parts','shift_part_lines'] as $table){
        $key=$table==='shifts'?'date':'shift_date';
        foreach([false,true] as $statistics){
            verify_public(!in_array($date,array_column(public_rows($db,$table,$before,$statistics),$key),true),"$table hidden before end");
            verify_public(in_array($date,array_column(public_rows($db,$table,$after,$statistics),$key),true),"$table visible after end");
        }
    }
    verify_public(!public_page_allowed('smena/20981216/','2098-12-17',public_visible_dates($db,$before)),'detail hidden before end');
    verify_public(public_page_allowed('smena/20981216/','2098-12-17',public_visible_dates($db,$after)),'detail visible after end');
    if(photos_v2($db)){
        $q=$db->prepare("INSERT INTO photos(sha256,original_name,original_file,mime,size_bytes,width,height,taken_at,taken_at_source,time_zone,status) VALUES(UNHEX(SHA2(?,256)),?,?,'image/jpeg',1,1,1,?,'manual','Europe/Prague','ready')");
        $q->execute(['f77-overnight','f77.jpg','fixture/f77.jpg',$date.' 23:30:00']);$id=(string)$db->lastInsertId();
        $q=$db->prepare("INSERT INTO shift_part_photos(part_id,photo_id,source) VALUES(?,?,'manual')");$q->execute([$partId,$id]);
        verify_public(!public_media_allowed($id,'web',public_photo_ids($db,$before)),'overnight media blocked');
        verify_public(public_media_allowed($id,'web',public_photo_ids($db,$after)),'overnight media visible');
        verify_public(!in_array($id,array_column(public_rows($db,'photos',$before),'id'),true),'overnight photo metadata blocked');
        verify_public(in_array($id,array_column(public_rows($db,'photos',$after),'id'),true),'overnight photo metadata visible');
    }
}finally{$db->rollBack();}
echo "PASS rollback test fixtures\n";
