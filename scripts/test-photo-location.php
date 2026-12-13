<?php
declare(strict_types=1);
require __DIR__.'/../backend/photo-location.php';
function check_location(bool $ok,string $label):void {if(!$ok)throw new RuntimeException($label);echo "PASS $label\n";}
$stops=[['id'=>'test','name'=>'Test stop','lat'=>50.0,'lon'=>14.0]];
$empty=['features'=>[]];
$depot=['features'=>[['properties'=>['id'=>'test-depot','name'=>'Test depot'],'geometry'=>['type'=>'Polygon','coordinates'=>[[[13.999,49.999],[14.001,49.999],[14.001,50.001],[13.999,50.001],[13.999,49.999]]]]]]];
check_location(photo_location_lookup(50,14,$stops,$depot)['source']==='depot','depot priority');
check_location(photo_location_lookup(50,14,$stops,$empty)['suggestion']===false,'exact stop');
check_location(photo_location_lookup(50.001,14,$stops,$empty)['suggestion']===true,'uncertain stop');
check_location(photo_location_lookup(50.003,14,$stops,$empty)===null,'far stop');
check_location(photo_location_lookup(50,14,[],$empty)===null,'missing data');
