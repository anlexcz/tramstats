<?php
declare(strict_types=1);
require __DIR__.'/../backend/bootstrap.php';
require_once __DIR__.'/../backend/photo-location.php';
if(PHP_SAPI!=='cli')exit(1);
$db=tramstats_db();
if($db->query('SELECT DATABASE()')->fetchColumn()!=='tramstats')throw new RuntimeException('Expected tramstats database');
if(!photo_location_enabled($db))throw new RuntimeException('Migration 005 required');
[$stops,$depots]=photo_location_data();
if(count($stops)<100||count($depots['features']??[])!==9)throw new RuntimeException('Incomplete location data');
$apply=in_array('--apply',$argv,true);
$db->beginTransaction();
try{
    $rows=$db->query("SELECT id,taken_at,latitude,longitude,stop_name,location_source FROM photos WHERE status='ready' ORDER BY taken_at,id FOR UPDATE")->fetchAll(PDO::FETCH_ASSOC);
    foreach($rows as $p){
        $v=null;$status='unchanged';
        if($p['location_source']==='manual'||($p['stop_name']!==null&&$p['location_source']===null))$status='manual preserved';
        elseif($p['latitude']===null||$p['longitude']===null)$status='no GPS';
        else{
            $v=photo_location_lookup((float)$p['latitude'],(float)$p['longitude'],$stops,$depots);
            $status=!$v?'no match':($v['suggestion']?'suggestion':($apply?'applied':'proposed'));
            if($apply&&$v&&!$v['suggestion'])photo_location_apply($db,(string)$p['id']);
        }
        echo json_encode(['id'=>$p['id'],'taken_at'=>$p['taken_at'],'previous'=>$p['stop_name'],'candidate'=>$v,'status'=>$status],JSON_UNESCAPED_UNICODE|JSON_THROW_ON_ERROR).PHP_EOL;
    }
    if($apply)$db->commit();else $db->rollBack();
    echo ($apply?'APPLIED':'DRY RUN - no changes').PHP_EOL;
}catch(Throwable $e){if($db->inTransaction())$db->rollBack();throw $e;}
