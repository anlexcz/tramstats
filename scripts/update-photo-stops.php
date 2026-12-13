<?php
declare(strict_types=1);
if(PHP_SAPI!=='cli')exit(1);
$url='https://data.pid.cz/stops/json/stops.json';
$raw=isset($argv[1])?file_get_contents($argv[1]):file_get_contents($url,false,stream_context_create(['http'=>['timeout'=>45]]));
if($raw===false)throw new RuntimeException('PID download failed');
$data=json_decode($raw,true,512,JSON_THROW_ON_ERROR);
$groups=$data['stopGroups']??$data['groups']??null;
if(!is_array($groups))throw new RuntimeException('Unknown PID group schema: '.implode(',',array_keys($data)));
$out=[];
foreach($groups as $g)foreach($g['stops']??[] as $s){
    $tram=($s['mainTrafficType']??'')==='tram';foreach($s['lines']??[] as $l)if(strtolower((string)($l['type']??''))==='tram')$tram=true;
    if(!$tram||!isset($s['id'],$s['lat'],$s['lon'],$g['name'])||!is_numeric($s['lat'])||!is_numeric($s['lon']))continue;
    if(!is_finite((float)$s['lat'])||!is_finite((float)$s['lon'])||abs((float)$s['lat'])>90||abs((float)$s['lon'])>180)continue;
    $out[]=['id'=>(string)$s['id'],'name'=>$g['name'],'lat'=>(float)$s['lat'],'lon'=>(float)$s['lon']];
}
if(count($out)<100)throw new RuntimeException('Unexpected tram stop count: '.count($out).'; existing cache preserved');
$target=dirname(__DIR__).'/storage/pid-tram-stops.json';$tmp=$target.'.'.bin2hex(random_bytes(6)).'.tmp';
if(file_put_contents($tmp,json_encode($out,JSON_UNESCAPED_UNICODE|JSON_THROW_ON_ERROR))===false||!rename($tmp,$target))throw new RuntimeException('Cache write failed');
echo 'PID generatedAt: '.($data['generatedAt']??'unknown').PHP_EOL;
echo 'Tram stops: '.count($out).PHP_EOL;
