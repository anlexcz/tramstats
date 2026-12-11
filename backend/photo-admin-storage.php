<?php
declare(strict_types=1);
// Only paths derived from validated DB identity and metadata are accepted.
function photo_admin_files(PDO $db,string $id):array {
    $q=$db->prepare('SELECT original_file AS file,mime,taken_at FROM photos WHERE id=?');$q->execute([$id]);$p=$q->fetch(PDO::FETCH_ASSOC);
    if(!$p)throw new InvalidArgumentException('Fotografie neexistuje.');
    $rows=[['variant'=>'orig','file'=>$p['file'],'mime'=>$p['mime']]];
    $q=$db->prepare('SELECT variant,file,mime FROM photo_variants WHERE photo_id=? ORDER BY variant');$q->execute([$id]);$rows=array_merge($rows,$q->fetchAll(PDO::FETCH_ASSOC));
    foreach($rows as &$r){
        if($r['file']!==photo_storage_key($id,$p['taken_at'],$r['variant'],$r['mime']))throw new RuntimeException('Unexpected storage key.');
        $r['path']=photo_storage_resolve($r['file']);if($r['path']===null)throw new RuntimeException('Missing photo file.');
    }unset($r);return $rows;
}
function photo_admin_destination(string $key):string {
    $root=realpath(photo_v2_root());if($root===false)throw new RuntimeException('Missing storage root.');
    $dest=$root.DIRECTORY_SEPARATOR.str_replace('/',DIRECTORY_SEPARATOR,$key);$dir=dirname($dest);
    if(!is_dir($dir)&&!mkdir($dir,0700,true)&&!is_dir($dir))throw new RuntimeException('Cannot create storage directory.');
    $real=realpath($dir);$prefix=rtrim($root,'/\\').DIRECTORY_SEPARATOR;
    if($real===false||!(PHP_OS_FAMILY==='Windows'?strncasecmp($real,$prefix,strlen($prefix))===0:str_starts_with($real,$prefix)))throw new RuntimeException('Storage boundary.');
    if(file_exists($dest)||is_link($dest))throw new RuntimeException('Storage destination already exists.');
    return $dest;
}
function photo_admin_restore_moves(array $moves):void {
    foreach(array_reverse($moves) as [$src,$dst])if(!@rename($dst,$src))error_log('Photo rollback failed: '.$dst.' -> '.$src);
}
function photo_admin_change_time(PDO $db,string $id,?string $taken,array &$moves):void {
    $rows=photo_admin_files($db,$id);
    foreach($rows as $r){
        $key=photo_storage_key($id,$taken,$r['variant'],$r['mime']);
        if($key===$r['file'])continue;
        $dst=photo_admin_destination($key);
        if(!rename($r['path'],$dst))throw new RuntimeException('Cannot move photo.');
        $moves[]=[$r['path'],$dst];
        if($r['variant']==='orig'){$q=$db->prepare('UPDATE photos SET original_file=? WHERE id=?');$q->execute([$key,$id]);}
        else{$q=$db->prepare('UPDATE photo_variants SET file=? WHERE photo_id=? AND variant=?');$q->execute([$key,$id,$r['variant']]);}
    }
    $q=$db->prepare('UPDATE photos SET taken_at=?,taken_at_source=?,utc_offset_minutes=NULL,time_zone=? WHERE id=?');$q->execute([$taken,$taken===null?'unknown':'manual',$taken===null?null:'Europe/Prague',$id]);
}
function photo_admin_delete(PDO $db,array $body):void {
    $moves=[];$committed=false;$ids=[];$quarantine=null;
    try{
        if(($body['confirm']??false)!==true)throw new InvalidArgumentException('Potvrzení smazání je povinné.');
        $raw=$body['ids']??null;if(!is_array($raw)||!array_is_list($raw)||!count($raw)||count($raw)>100)throw new InvalidArgumentException('Vyberte 1 až 100 fotografií.');
        $ids=array_values(array_unique(array_map('photo_admin_id',$raw)));sort($ids,SORT_STRING);
        $db->beginTransaction();$all=[];
        foreach($ids as $id){$q=$db->prepare("SELECT id FROM photos WHERE id=? AND status='ready' FOR UPDATE");$q->execute([$id]);if(!$q->fetchColumn())throw new InvalidArgumentException('Fotografie již neexistuje: '.$id);foreach(photo_admin_files($db,$id) as $r)$all[]=$r;}
        // Stage files outside the served key namespace until the database commit succeeds.
        $root=realpath(photo_v2_root());if($root===false)throw new RuntimeException('Missing storage root.');
        $quarantine=$root.DIRECTORY_SEPARATOR.'.delete-'.bin2hex(random_bytes(16));
        if(!mkdir($quarantine,0700))throw new RuntimeException('Cannot stage deletion.');
        foreach($all as $i=>$r){$dst=$quarantine.DIRECTORY_SEPARATOR.$i.'-'.basename($r['path']);if(!rename($r['path'],$dst))throw new RuntimeException('Cannot stage photo.');$moves[]=[$r['path'],$dst];}
        $q=$db->prepare('DELETE FROM photos WHERE id=?');foreach($ids as $id)$q->execute([$id]);
        $db->commit();$committed=true;
        $cleanup=true;foreach($moves as [$src,$dst])if(!@unlink($dst)){$cleanup=false;error_log('Photo delete cleanup failed: '.$dst);}
        if(!@rmdir($quarantine))$cleanup=false;
        respond(200,['ok'=>true,'deleted'=>$ids,'cleanup_pending'=>!$cleanup]);
    }catch(Throwable $e){
        if(!$committed){if($db->inTransaction())$db->rollBack();photo_admin_restore_moves($moves);if($quarantine!==null)@rmdir($quarantine);}
        if(!$e instanceof InvalidArgumentException)error_log($e->getMessage());
        respond($e instanceof InvalidArgumentException?400:500,['ok'=>false,'error'=>$e instanceof InvalidArgumentException?$e->getMessage():'Smazání se nepodařilo. Zkontrolujte úložiště.']);
    }
}
