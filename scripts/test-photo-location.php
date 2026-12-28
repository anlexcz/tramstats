<?php
declare(strict_types=1);
require __DIR__.'/../backend/photo-location.php';
function check_location(bool $ok,string $label):void {if(!$ok)throw new RuntimeException($label);echo "PASS $label\n";}
$stops=[['id'=>'test','name'=>'Test stop','lat'=>50.0,'lon'=>14.0]];
$empty=['features'=>[]];
$depot=['features'=>[['properties'=>['id'=>'test-depot','name'=>'Test depot'],'geometry'=>['type'=>'Polygon','coordinates'=>[[[13.999,49.999],[14.001,49.999],[14.001,50.001],[13.999,50.001],[13.999,49.999]]]]]]];
check_location(photo_location_lookup(50,14,$stops,$depot)['source']==='depot','depot priority');
check_location(photo_location_lookup(50,14,$stops,$empty)['suggestion']===false,'exact stop');
check_location(photo_location_lookup(50.001,14,$stops,$empty)['suggestion']===false,'formerly uncertain stop auto-assigned');
check_location(photo_location_lookup(50.003,14,$stops,$empty)['ref']==='test','far stop still assigned');
$multiple=[['id'=>'a-far','name'=>'Alpha','lat'=>50.002,'lon'=>14],['id'=>'a-near','name'=>'Alpha','lat'=>50.0001,'lon'=>14],['id'=>'b','name'=>'Beta','lat'=>50.0002,'lon'=>14],['id'=>'c','name'=>'Gamma','lat'=>50.0003,'lon'=>14],['id'=>'d','name'=>'Delta','lat'=>50.0004,'lon'=>14]];
$three=photo_location_candidates(50,14,$multiple,$empty);
check_location(array_column($three,'ref')===['a-near','b','c'],'three nearest unique stop names');
check_location($three[0]['distance']<$three[1]['distance']&&$three[1]['distance']<$three[2]['distance'],'ordered by distance');
check_location(array_column(photo_location_candidates(50,14,$multiple,$depot),'ref')===['test-depot','a-near','b'],'depot with two nearest stops');
check_location(photo_location_candidates(91,14,$multiple,$empty)===[],'invalid coordinates');
check_location(photo_location_lookup(50,14,[],$empty)===null,'missing data');

$actual=json_decode(file_get_contents(__DIR__.'/../data/depot-areas.geojson'),true,512,JSON_THROW_ON_ERROR);
check_location(count($actual['features'])===9,'nine real depot polygons');
foreach(json_decode('[["osm-way-365513793",50.1321272131579,14.451193865789474],["osm-way-369462487",50.10892228285714,14.529400242857143],["osm-way-376526901",50.076099354166665,14.488255804166664],["osm-way-483320244",50.090102924,14.476446079999999],["osm-way-386496842",50.05628455555555,14.438637294444444],["osm-way-365519754",50.067320072972976,14.340310170270275],["osm-way-379563309",50.09195456666666,14.330233584848484],["osm-way-483219985",50.09429049800002,14.389264152],["osm-way-386185212",50.0727851113924,14.528914978481009]]',true) as [$id,$lat,$lon]){check_location((photo_location_lookup($lat,$lon,[],$actual)['ref']??null)===$id,'real polygon '.$id);}
[$pid,$areas]=photo_location_data();
check_location(count($areas['features']??[])===9,'depot data loaded');
$names=photo_location_names();
foreach($actual['features'] as $feature)check_location(in_array($feature['properties']['name'],$names,true),'depot name indexed');
if(in_array('--require-pid-cache',$argv,true)){
    check_location(count($pid)>=100,'PID cache available');
    check_location(count($names)>=100,'location name index');
}else{
    echo "INFO: live PID cache readiness is checked separately with --require-pid-cache\n";
}
