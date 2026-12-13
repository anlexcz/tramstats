<?php
declare(strict_types=1);
require_once __DIR__.'/photo-location.php';
function photo_upload_exif(string $file,string $mime):array {
    $out=['taken_at'=>null,'taken_at_source'=>'unknown','utc_offset_minutes'=>null,'time_zone'=>null,'latitude'=>null,'longitude'=>null,'orientation'=>null];
    if($mime!=='image/jpeg'||!function_exists('exif_read_data'))return $out;
    $x=@exif_read_data($file,null,true);if(!is_array($x))return $out;
    $ex=$x['EXIF']??[];$gps=$x['GPS']??[];$ori=(int)($x['IFD0']['Orientation']??0);if($ori>=1&&$ori<=8)$out['orientation']=$ori;
    $raw=$ex['DateTimeOriginal']??null;
    if(is_string($raw)){
        $d=DateTimeImmutable::createFromFormat('!Y:m:d H:i:s',$raw,new DateTimeZone('UTC'));
        if($d&&$d->format('Y:m:d H:i:s')===$raw){
            $out['taken_at']=$d->format('Y-m-d H:i:s');$out['taken_at_source']='exif';$out['time_zone']='Europe/Prague';
            $offset=$ex['OffsetTimeOriginal']??null;
            if(is_string($offset)&&preg_match('/^([+-])(0[0-9]|1[0-4]):([0-5][0-9])$/D',$offset,$m)){
                $minutes=((int)$m[2]*60+(int)$m[3])*($m[1]==='-'?-1:1);
                if(abs($minutes)<=840){$out['utc_offset_minutes']=$minutes;$actual=new DateTimeImmutable($out['taken_at'].$offset);$prague=$actual->setTimezone(new DateTimeZone('Europe/Prague'));if($prague->format('Y-m-d H:i:s')!==$out['taken_at'])$out['time_zone']=$offset;}
            }
        }
    }
    $rational=static function($v):?float{if(!is_string($v)&&!is_numeric($v))return null;$a=explode('/',(string)$v);if(count($a)>2||!is_numeric($a[0])||(isset($a[1])&&(!is_numeric($a[1])||(float)$a[1]===0.0)))return null;return (float)$a[0]/(float)($a[1]??1);};
    foreach(['Latitude'=>['latitude','N','S',90],'Longitude'=>['longitude','E','W',180]] as $key=>[$field,$pos,$neg,$max]){
        $values=$gps['GPS'.$key]??null;$ref=trim((string)($gps['GPS'.$key.'Ref']??''));
        if(!is_array($values)||count($values)!==3||!in_array($ref,[$pos,$neg],true))continue;
        $v=array_map($rational,array_values($values));if(in_array(null,$v,true)||min($v)<0||$v[1]>=60||$v[2]>=60)continue;
        $deg=$v[0]+$v[1]/60+$v[2]/3600;if($deg<=$max)$out[$field]=round($deg*($ref===$neg?-1:1),6);
    }
    return $out;
}
function upload_photo_v2(PDO $db,array $user):void {
    $created=[];
    try{
        $meta=[];$total=0;
        foreach(['original','web','thumb'] as $v){
            $f=$_FILES[$v]??null;if(!is_array($f)||($f['error']??null)!==UPLOAD_ERR_OK||!is_string($f['tmp_name']??null)||!is_uploaded_file($f['tmp_name']))throw new InvalidArgumentException('Chybí soubor '.$v.' nebo byl překročen limit PHP.');
            $tmp=$f['tmp_name'];$size=filesize($tmp);$total+=$size;$info=@getimagesize($tmp);$mime=(new finfo(FILEINFO_MIME_TYPE))->file($tmp);
            if(!$size||$size>64*1024*1024||$total>80*1024*1024||!$info||!in_array($mime,['image/jpeg','image/png','image/webp'],true)||$info['mime']!==$mime||$info[0]*$info[1]>210000000)throw new InvalidArgumentException('Nepodporovaný obrázek nebo příliš velký soubor.');
            if($v!=='original'&&(!in_array($mime,['image/jpeg','image/webp'],true)||max($info[0],$info[1])>($v==='web'?2000:400)))throw new InvalidArgumentException('Neplatná varianta.');
            $meta[$v]=['tmp'=>$tmp,'mime'=>$mime,'size_bytes'=>$size,'width'=>$info[0],'height'=>$info[1]];
        }
        $m=$meta['original'];$name=$_FILES['original']['name']??'';
        if(!is_string($name)||$name===''||strlen($name)>255||!preg_match('//u',$name))throw new InvalidArgumentException('Neplatný název souboru.');
        $name=basename(str_replace(chr(92),'/',$name));$hash=hash_file('sha256',$m['tmp']);if($hash===false)throw new RuntimeException('Hash failed');
        $q=$db->prepare('SELECT id,status FROM photos WHERE sha256=UNHEX(?)');$q->execute([$hash]);$existing=$q->fetch();
        if($existing){if($existing['status']!=='ready')respond(409,['ok'=>false,'error'=>'Duplicitní nedokončený záznam vyžaduje kontrolu.']);respond(200,['ok'=>true,'duplicate'=>true,'id'=>(string)$existing['id']]);}
        $ex=photo_upload_exif($m['tmp'],$m['mime']);$w=$m['width'];$h=$m['height'];if(in_array($ex['orientation'],[5,6,7,8],true))[$w,$h]=[$h,$w];
        foreach(['web'=>2000,'thumb'=>400] as $v=>$max){$scale=min(1,$max/max($w,$h));if(abs($meta[$v]['width']-max(1,round($w*$scale)))>1||abs($meta[$v]['height']-max(1,round($h*$scale)))>1)throw new InvalidArgumentException('Varianta nemá očekávaný poměr stran nebo rozměry.');}
        $db->beginTransaction();
        $q=$db->prepare("INSERT INTO photos(sha256,original_name,original_file,mime,size_bytes,width,height,taken_at,taken_at_source,utc_offset_minutes,time_zone,latitude,longitude,orientation,status) VALUES(UNHEX(?),?,?,?,?,?,?,?,?,?,?,?,?,?,'pending')");
        $q->execute([$hash,$name,'pending/'.bin2hex(random_bytes(16)),$m['mime'],$m['size_bytes'],$m['width'],$m['height'],$ex['taken_at'],$ex['taken_at_source'],$ex['utc_offset_minutes'],$ex['time_zone'],$ex['latitude'],$ex['longitude'],$ex['orientation']]);$id=(string)$db->lastInsertId();
        $root=photo_v2_root();if(!is_dir($root)&&!mkdir($root,0700,true)&&!is_dir($root))throw new RuntimeException('Storage root unavailable');$root=realpath($root);if($root===false)throw new RuntimeException('Storage root unavailable');
        foreach($meta as $v=>$item){$kind=$v==='original'?'orig':$v;$key=photo_storage_key($id,$ex['taken_at'],$kind,$item['mime']);$dest=$root.DIRECTORY_SEPARATOR.str_replace('/',DIRECTORY_SEPARATOR,$key);$dir=dirname($dest);if(!is_dir($dir)&&!mkdir($dir,0700,true)&&!is_dir($dir))throw new RuntimeException('Storage directory unavailable');$real=realpath($dir);$prefix=rtrim($root,'/\\').DIRECTORY_SEPARATOR;if($real===false||!(PHP_OS_FAMILY==='Windows'?strncasecmp($real,$prefix,strlen($prefix))===0:str_starts_with($real,$prefix)))throw new RuntimeException('Storage boundary');if(file_exists($dest)||!move_uploaded_file($item['tmp'],$dest))throw new RuntimeException('File move failed');$created[]=$dest;
            if($kind==='orig'){$q=$db->prepare('UPDATE photos SET original_file=? WHERE id=?');$q->execute([$key,$id]);}
            else{$q=$db->prepare('INSERT INTO photo_variants(photo_id,variant,file,mime,width,height,size_bytes) VALUES(?,?,?,?,?,?,?)');$q->execute([$id,$kind,$key,$item['mime'],$item['width'],$item['height'],$item['size_bytes']]);}
        }
        $q=$db->prepare("UPDATE photos SET status='ready' WHERE id=?");$q->execute([$id]);photo_reconcile($db,$id);photo_location_apply($db,$id);
        $q=$db->prepare('SELECT COUNT(*) FROM shift_part_photos WHERE photo_id=?');$q->execute([$id]);$matched=(int)$q->fetchColumn()>0;
        $q=$db->prepare('SELECT taken_at,stop_name FROM photos WHERE id=?');$q->execute([$id]);$review=$q->fetch(PDO::FETCH_ASSOC);
        $q=$db->prepare('SELECT COUNT(*) FROM vehicle_photos WHERE photo_id=?');$q->execute([$id]);$hasVehicle=(int)$q->fetchColumn()>0;
        $missing=[];if(!$review['taken_at'])$missing[]='time';if(!$matched)$missing[]='shift';if(!$hasVehicle)$missing[]='vehicle';if(!trim((string)$review['stop_name']))$missing[]='place';
        $db->commit();respond(201,['ok'=>true,'id'=>$id,'duplicate'=>false,'matched'=>$matched,'missing'=>$missing]);
    }catch(Throwable $e){if($db->inTransaction())$db->rollBack();foreach($created as $f)@unlink($f);if(isset($hash)&&$e instanceof PDOException&&$e->getCode()==='23000'){$q=$db->prepare("SELECT id FROM photos WHERE sha256=UNHEX(?) AND status='ready'");$q->execute([$hash]);if($id=$q->fetchColumn())respond(200,['ok'=>true,'id'=>(string)$id,'duplicate'=>true]);}if(!$e instanceof InvalidArgumentException)error_log($e->getMessage());respond($e instanceof InvalidArgumentException?400:500,['ok'=>false,'error'=>$e instanceof InvalidArgumentException?$e->getMessage():'Fotografii nelze uložit. Zkontrolujte PHP a úložiště.']);}
}
