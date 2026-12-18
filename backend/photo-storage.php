<?php
declare(strict_types=1);
require_once __DIR__.'/runtime.php';
// Database keys are relative to a private root, never public URLs.
function photo_v2_root(): string {
    return tramstats_setting('TRAMSTATS_PHOTO_DIR') ?: dirname(__DIR__).DIRECTORY_SEPARATOR.'storage'.DIRECTORY_SEPARATOR.'Photos';
}
function photo_media_url(string $id,string $variant): string {
    if(!preg_match('/^[1-9][0-9]{0,19}$/D',$id)||!in_array($variant,['orig','web','thumb'],true))throw new InvalidArgumentException('Invalid photo media identity');
    return tramstats_url('media/photos/'.$id.'/'.$variant);
}
function photo_storage_key(string $id,?string $taken,string $variant,string $mime): string {
    photo_media_url($id,$variant);
    $ext=match($mime){'image/jpeg'=>'jpg','image/png'=>'png','image/webp'=>'webp',default=>throw new InvalidArgumentException('Unsupported image MIME')};
    if($taken===null)return 'unknown/unknown_'.$id.'_'.$variant.'.'.$ext;
    $date=DateTimeImmutable::createFromFormat('!Y-m-d H:i:s',$taken,new DateTimeZone('UTC'));
    if(!$date||$date->format('Y-m-d H:i:s')!==$taken)throw new InvalidArgumentException('Invalid capture time');
    return $date->format('Y/m/Ymd_His').'_'.$id.'_'.$variant.'.'.$ext;
}
function photo_storage_resolve(string $key): ?string {
    if(!preg_match('~^(?:[0-9]{4}/(?:0[1-9]|1[0-2])/[0-9]{8}_[0-9]{6}|unknown/unknown)_[1-9][0-9]{0,19}_(?:orig|web|thumb)\.(?:jpg|png|webp)$~D',$key))return null;
    $root=realpath(photo_v2_root());if($root===false)return null;
    $file=realpath($root.DIRECTORY_SEPARATOR.str_replace('/',DIRECTORY_SEPARATOR,$key));
    if($file===false||!is_file($file)||!is_readable($file))return null;
    $prefix=rtrim($root,'/\\').DIRECTORY_SEPARATOR;
    $inside=PHP_OS_FAMILY==='Windows'?strncasecmp($file,$prefix,strlen($prefix))===0:str_starts_with($file,$prefix);
    return $inside?$file:null;
}
function photo_media_lookup(PDO $db,string $id,string $variant): ?array {
    photo_media_url($id,$variant);
    if($variant==='orig'){
        $q=$db->prepare("SELECT original_file AS file,mime,size_bytes FROM photos WHERE id=? AND status='ready'");$q->execute([$id]);
    }else{
        $q=$db->prepare("SELECT v.file,v.mime,v.size_bytes FROM photo_variants v JOIN photos p ON p.id=v.photo_id WHERE v.photo_id=? AND v.variant=? AND p.status='ready'");$q->execute([$id,$variant]);
    }
    $row=$q->fetch(PDO::FETCH_ASSOC);if(!$row)return null;
    if(!in_array($row['mime'],['image/jpeg','image/png','image/webp'],true))return null;
    $file=photo_storage_resolve($row['file']);if($file===null)return null;
    if(!str_ends_with($row['file'],'_'.$id.'_'.$variant.'.'.match($row['mime']){'image/jpeg'=>'jpg','image/png'=>'png','image/webp'=>'webp'}))return null;
    if((string)filesize($file)!==(string)$row['size_bytes'])return null;
    if((new finfo(FILEINFO_MIME_TYPE))->file($file)!==$row['mime'])return null;
    return ['path'=>$file,'mime'=>$row['mime'],'size_bytes'=>$row['size_bytes']];
}
function photo_media_serve(PDO $db,string $id,string $variant): void {
    $method=$_SERVER['REQUEST_METHOD']??'GET';
    if(!in_array($method,['GET','HEAD'],true)){http_response_code(405);header('Allow: GET, HEAD');return;}
    $media=photo_media_lookup($db,$id,$variant);
    if($media===null){http_response_code(404);return;}
    header('Content-Type: '.$media['mime']);
    header('Content-Length: '.$media['size_bytes']);
    header('Cache-Control: private, no-store');
    header('X-Content-Type-Options: nosniff');
    if($method==='GET')readfile($media['path']);
}
