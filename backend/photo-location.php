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
/** Return up to three distinct places, with a depot polygon taking priority. */
function photo_location_candidates(float $lat,float $lon,array $stops,array $depots):array {
    if(!is_finite($lat)||!is_finite($lon)||abs($lat)>90||abs($lon)>180)return [];
    $results=[];$seen=[];
    foreach($depots['features']??[] as $f){
        $g=$f['geometry']??[];$p=$f['properties']??[];
        if(empty($p['name'])||empty($p['id']))continue;
        $polys=match($g['type']??''){'Polygon'=>[$g['coordinates']],'MultiPolygon'=>$g['coordinates'],default=>[]};
        foreach($polys as $rings)if(photo_location_polygon($lat,$lon,$rings)){
            $name=trim((string)$p['name']);
            if($name!==''&&!isset($seen[$name])){
                $results[]=['name'=>$name,'source'=>'depot','distance'=>null,'ref'=>(string)$p['id'],'suggestion'=>false];
                $seen[$name]=true;
            }
            break;
        }
    }
    $byName=[];
    foreach($stops as $s){
        $name=trim((string)($s['name']??''));$ref=(string)($s['id']??'');
        if($name===''||$ref===''||isset($seen[$name])||!is_numeric($s['lat']??null)||!is_numeric($s['lon']??null))continue;
        $a=(float)$s['lat'];$b=(float)$s['lon'];if(!is_finite($a)||!is_finite($b)||abs($a)>90||abs($b)>180)continue;
        $d=photo_location_distance($lat,$lon,$a,$b);
        $old=$byName[$name]??null;
        if(!$old||$d<$old['raw']||($d===$old['raw']&&strcmp($ref,$old['ref'])<0)){
            $byName[$name]=['name'=>$name,'source'=>'pid','distance'=>(int)round($d),'ref'=>$ref,'suggestion'=>false,'raw'=>$d];
        }
    }
    $sorted=array_values($byName);
    usort($sorted,static fn($a,$b)=>($a['raw']<=>$b['raw'])?:strcmp($a['name'],$b['name'])?:strcmp($a['ref'],$b['ref']));
    foreach($sorted as $v){if(count($results)>=3)break;unset($v['raw']);$results[]=$v;}
    return array_slice($results,0,3);
}
function photo_location_lookup(float $lat,float $lon,array $stops,array $depots):?array {
    return photo_location_candidates($lat,$lon,$stops,$depots)[0]??null;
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
    // Never replace an existing value without a known candidate; manual choices remain protected.
    if($v&&!$v['suggestion']){$q=$db->prepare('UPDATE photos SET stop_name=?,location_source=?,location_distance_m=?,location_ref=? WHERE id=?');$q->execute([$v['name'],$v['source'],$v['distance'],$v['ref'],$id]);}
    return $v;
}

function photo_location_names():array {
    [$stops,$depots]=photo_location_data();$names=[];
    foreach($stops as $s)if(is_string($s['name']??null))$names[$s['name']]=true;
    foreach($depots['features']??[] as $f)if(is_string($f['properties']['name']??null))$names[$f['properties']['name']]=true;
    $out=array_keys($names);sort($out,SORT_STRING);return $out;
}
