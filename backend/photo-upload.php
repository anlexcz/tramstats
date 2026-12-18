<?php
declare(strict_types=1);
require_once __DIR__.'/runtime.php';
function photo_storage(): string {
    return tramstats_setting('TRAMSTATS_PHOTO_DIR') ?: dirname(__DIR__).DIRECTORY_SEPARATOR.'storage'.DIRECTORY_SEPARATOR.'photos';
}
function photo_file(string $id,string $name): string {
    return photo_storage().DIRECTORY_SEPARATOR.$id.DIRECTORY_SEPARATOR.$name;
}
function upload_photo(PDO $db,array $user): void {
    $id=bin2hex(random_bytes(16));$dir=photo_file($id,'');$created=[];
    try{
        $meta=[];$total=0;
        foreach(['original','web','thumb'] as $variant){
            $f=$_FILES[$variant]??null;
            if(!is_array($f)||($f['error']??null)!==UPLOAD_ERR_OK||!is_uploaded_file($f['tmp_name']))throw new InvalidArgumentException('Chybí soubor '.$variant);
            $size=filesize($f['tmp_name']);$total+=$size;
            if($size<1||$size>25*1024*1024||$total>32*1024*1024)throw new InvalidArgumentException('Fotografie je příliš velká.');
            $info=@getimagesize($f['tmp_name']);$mime=(new finfo(FILEINFO_MIME_TYPE))->file($f['tmp_name']);
            $ext=['image/jpeg'=>'jpg','image/png'=>'png','image/webp'=>'webp'][$mime]??null;
            if(!$info||!$ext||$info['mime']!==$mime||$info[0]*$info[1]>80000000)throw new InvalidArgumentException('Nepodporovaný obrázek.');
            if($variant!=='original'&&($mime!=='image/jpeg'||max($info[0],$info[1])>($variant==='web'?2000:480)))throw new InvalidArgumentException('Neplatná obrazová varianta.');
            $meta[$variant]=['tmp'=>$f['tmp_name'],'name'=>$variant.'.'.$ext,'width'=>$info[0],'height'=>$info[1],'size'=>$size];
        }
        $taken=$_POST['taken_at']??'';
        if($taken===''){
            if(function_exists('exif_read_data')&&$meta['original']['name']==='original.jpg'){
                $exif=@exif_read_data($meta['original']['tmp']);$raw=$exif['DateTimeOriginal']??null;
                if(is_string($raw)&&preg_match('/^\d{4}:\d{2}:\d{2} \d{2}:\d{2}:\d{2}$/D',$raw))$taken=str_replace(':','-',substr($raw,0,10)).substr($raw,10);
            }
        }
        if($taken!==''){
            if(!is_string($taken))throw new InvalidArgumentException('Neplatný čas fotografie.');
            $taken=str_replace('T',' ',$taken);
            if(strlen($taken)===16)$taken.=':00';
            $dt=DateTimeImmutable::createFromFormat('!Y-m-d H:i:s',$taken);
            if(!$dt||$dt->format('Y-m-d H:i:s')!==$taken)throw new InvalidArgumentException('Neplatný čas fotografie.');
        }else $taken=null;
        $description=record_value('description',$_POST['description']??null,false);
        if(!mkdir($dir,0700,true))throw new RuntimeException('Photo storage unavailable');
        $db->beginTransaction();
        foreach($meta as $v=>$m){
            $dest=photo_file($id,$m['name']);
            if(!move_uploaded_file($m['tmp'],$dest))throw new RuntimeException('File move failed');
            $created[]=$dest;
        }
        $url=static fn($name)=>tramstats_url('media/photos/'.$id.'/'.$name);
        editor_insert($db,'photos',['id'=>$id,'original_file'=>$url($meta['original']['name']),'taken_at'=>$taken,'description'=>$description]);
        foreach($meta as $v=>$m)editor_insert($db,'photo_variants',['photo_id'=>$id,'variant'=>$v,'file'=>$url($m['name']),'width'=>$m['width'],'height'=>$m['height'],'size_bytes'=>$m['size']]);
        $db->commit();
        respond(201,['ok'=>true,'photo'=>['id'=>$id,'taken_at'=>$taken,'description'=>$description,'thumb'=>$url($meta['thumb']['name'])]]);
    }catch(Throwable $e){
        if($db->inTransaction())$db->rollBack();
        foreach($created as $f)@unlink($f);if(is_dir($dir))@rmdir($dir);
        if(!($e instanceof InvalidArgumentException))error_log($e->getMessage());
        respond(400,['ok'=>false,'error'=>$e instanceof InvalidArgumentException?$e->getMessage():'Fotografii nelze uložit. Zkontrolujte úložiště a PHP limity.']);
    }
}
