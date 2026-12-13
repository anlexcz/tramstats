<?php
declare(strict_types=1);
function photo_location_enabled(PDO $db):bool {
    static $cache=null;if($cache===null)$cache=new WeakMap();
    if(!isset($cache[$db]))$cache[$db]=(bool)$db->query("SELECT COUNT(*) FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='photos' AND column_name='location_source'")->fetchColumn();
    return $cache[$db];
}
function photo_location_ring(float $lat,float $lon,array $ring):bool {
    $inside=false;$n=count($ring);if($n<4)return false;
    for($i=0,$j=$n-1;$i<$n;$j=$i++){
        [$x,$y]=$ring[$i];[$xx,$yy]=$ring[$j];
        if(($y>$lat)!==($yy>$lat)&&$lon<($xx-$x)*($lat-$y)/($yy-$y)+$x)$inside=!$inside;
    }return $inside;
}
function photo_location_polygon(float $lat,float $lon,array $rings):bool {
    if(!$rings||!photo_location_ring($lat,$lon,$rings[0]))return false;
    foreach(array_slice($rings,1) as $hole)if(photo_location_ring($lat,$lon,$hole))return false;
    return true;
}
function photo_location_distance(float $lat,float $lon,float $a,float $b):float {
    $x=sin(deg2rad($a-$lat)/2)**2+cos(deg2rad($lat))*cos(deg2rad($a))*sin(deg2rad($b-$lon)/2)**2;
    return 12742000*asin(sqrt(min(1,max(0,$x))));
}
function photo_location_lookup(float $lat,float $lon,array $stops,array $depots):?array {
    foreach($depots['features']??[] as $f){
        $g=$f['geometry']??[];$p=$f['properties']??[];
        if(empty($p['name'])||empty($p['id']))continue;
        $polys=match($g['type']??''){'Polygon'=>[$g['coordinates']],'MultiPolygon'=>$g['coordinates'],default=>[]};
        foreach($polys as $rings)if(photo_location_polygon($lat,$lon,$rings))return ['name'=>$p['name'],'source'=>'depot','distance'=>null,'ref'=>(string)$p['id'],'suggestion'=>false];
    }
    $best=null;$min=INF;
    foreach($stops as $s){
        $d=photo_location_distance($lat,$lon,(float)$s['lat'],(float)$s['lon']);
        if($d<$min){$min=$d;$best=$s;}
    }
    if(!$best||$min>200)return null;
    return ['name'=>$best['name'],'source'=>'pid','distance'=>(int)round($min),'ref'=>(string)$best['id'],'suggestion'=>$min>75];
}
function photo_location_data():array {
    static $data=null;if($data!==null)return $data;
    $root=dirname(__DIR__);
    $read=static function($file){if(!is_file($file))return []; $v=json_decode(file_get_contents($file),true);return is_array($v)?$v:[];};
    return $data=[$read($root.'/storage/pid-tram-stops.json'),$read($root.'/data/depot-areas.geojson')];
}
function photo_location_apply(PDO $db,string $id):?array {
    if(!photo_location_enabled($db))return null;
    $q=$db->prepare('SELECT latitude,longitude,stop_name,location_source FROM photos WHERE id=? FOR UPDATE');$q->execute([$id]);$p=$q->fetch(PDO::FETCH_ASSOC);
    if(!$p||$p['latitude']===null||$p['longitude']===null||$p['location_source']==='manual'||($p['stop_name']!==null&&$p['location_source']===null))return null;
    [$stops,$depots]=photo_location_data();$v=photo_location_lookup((float)$p['latitude'],(float)$p['longitude'],$stops,$depots);
    // Never replace an existing value with missing or uncertain data.
    if($v&&!$v['suggestion']){$q=$db->prepare('UPDATE photos SET stop_name=?,location_source=?,location_distance_m=?,location_ref=? WHERE id=?');$q->execute([$v['name'],$v['source'],$v['distance'],$v['ref'],$id]);}
    return $v;
}

function photo_location_names():array {
    [$stops,$depots]=photo_location_data();$names=[];
    foreach($stops as $s)if(is_string($s['name']??null))$names[$s['name']]=true;
    foreach($depots['features']??[] as $f)if(is_string($f['properties']['name']??null))$names[$f['properties']['name']]=true;
    $out=array_keys($names);sort($out,SORT_STRING);return $out;
}
