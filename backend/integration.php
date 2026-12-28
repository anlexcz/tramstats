<?php
declare(strict_types=1);
// Run against a separate disposable database and its local PHP server only.
require __DIR__.'/bootstrap.php';
require_once __DIR__.'/photo-location.php';
if(PHP_SAPI!=='cli'||getenv('TRAMSTATS_DB_NAME')!=='tramstats_test'){fwrite(STDERR,"Use tramstats_test only\n");exit(1);}
$db=tramstats_db();
if($db->query('SELECT DATABASE()')->fetchColumn()!=='tramstats_test')exit(1);
$base='http://127.0.0.1:8081/tramstats/api/';
$origin='http://127.0.0.1:8081';
function expect(bool $ok,string $label):void{if(!$ok)throw new RuntimeException($label);echo "PASS $label\n";}
function req(string $query,?array $data=null,string $cookie='',bool $validOrigin=true):array{
    global $base,$origin;
    $headers=['Accept: application/json'];
    if($cookie!=='')$headers[]='Cookie: '.$cookie;
    if($data!==null){$headers[]='Content-Type: application/json';$headers[]='Origin: '.($validOrigin?$origin:'http://example.invalid');}
    $opts=['method'=>$data===null?'GET':'POST','header'=>implode("\r\n",$headers),'ignore_errors'=>true,'timeout'=>10,'follow_location'=>0];
    if($data!==null)$opts['content']=json_encode($data,JSON_THROW_ON_ERROR);
    $raw=file_get_contents($base.'?'.$query,false,stream_context_create(['http'=>$opts]));
    $responseHeaders=function_exists('http_get_last_response_headers') ? (http_get_last_response_headers() ?? []) : ($http_response_header ?? []);
    $status=(int)explode(' ',$responseHeaders[0]??'HTTP/1.1 0')[1];$session='';
    foreach($responseHeaders as $h){if(preg_match('/^Set-Cookie:\s*(tramstats_session=[^;]*)/i',$h,$m))$session=$m[1];}
    $decoded=json_decode($raw?:'null',true);
    if(!is_array($decoded))throw new RuntimeException("Non-JSON API response: $query (HTTP $status)");
    if($status>=300)echo "HTTP $status $query: ".($decoded['error']??'no error').PHP_EOL;
    return [$status,$decoded,$session];
}
function media_req(string $path,string $cookie='',string $method='GET'):array{
    global $origin;
    $raw=file_get_contents($origin.$path,false,stream_context_create(['http'=>['method'=>$method,'header'=>$cookie!==''?'Cookie: '.$cookie:'','ignore_errors'=>true,'follow_location'=>0,'timeout'=>10]]));
    $h=function_exists('http_get_last_response_headers')?(http_get_last_response_headers()??[]):($http_response_header??[]);
    return [(int)explode(' ',$h[0]??'HTTP/1.1 0')[1],$raw,implode("\n",$h)];
}
function upload_req(array $files,string $cookie,bool $validOrigin=true):array{
    global $base,$origin;
    $boundary='tramstats-'.bin2hex(random_bytes(12));$body='';
    foreach($files as $field=>[$name,$mime,$bytes])$body.="--$boundary\r\nContent-Disposition: form-data; name=\"$field\"; filename=\"$name\"\r\nContent-Type: $mime\r\n\r\n".$bytes."\r\n";
    $body.="--$boundary--\r\n";
    $headers=['Content-Type: multipart/form-data; boundary='.$boundary,'Origin: '.($validOrigin?$origin:'http://example.invalid'),'Cookie: '.$cookie];
    $raw=file_get_contents($base.'?action=upload_photo',false,stream_context_create(['http'=>['method'=>'POST','header'=>implode("\r\n",$headers),'content'=>$body,'ignore_errors'=>true,'timeout'=>20,'follow_location'=>0]]));
    $h=function_exists('http_get_last_response_headers')?(http_get_last_response_headers()??[]):($http_response_header??[]);
    $d=json_decode($raw?:'null',true);if(!is_array($d))throw new RuntimeException('Invalid upload response');
    return [(int)explode(' ',$h[0]??'HTTP/1.1 0')[1],$d];
}
$names=[];$date='2099-12-30';
try{
    if((int)$db->query("SELECT COUNT(*) FROM shifts WHERE date='2099-12-30'")->fetchColumn()!==0)throw new RuntimeException('Fixture date occupied');
    $fixtureAvailable=true;
    foreach(['admin','viewer'] as $role){$name='test_'.bin2hex(random_bytes(6));$password=bin2hex(random_bytes(16));$q=$db->prepare('INSERT INTO users(username,password_hash,role) VALUES(?,?,?)');$q->execute([$name,password_hash($password,PASSWORD_DEFAULT),$role]);$names[]=$name;[$s,$b,$cookie]=req('action=login',['username'=>$name,'password'=>$password]);expect($s===200&&$cookie!=='',"login $role (HTTP $s, cookie ".($cookie!==''?'present':'missing').", error ".($b['error']??'none').")");$cookies[$role]=$cookie;}
    $a=$cookies['admin'];$v=$cookies['viewer'];
    expect((req('action=me',null,$a)[1]['user']['role']??null)==='admin','admin session identity');
    expect((req('action=me',null,$v)[1]['user']['role']??null)==='viewer','viewer session identity');
    [$code,$nav]=media_req('/tramstats/assets/shared.js',$v);expect($code===200&&str_contains($nav,"['circulations','Vozáky','https://vozaky.anlex.cz/']"),'viewer circulations navigation');
    [$code,$nav]=media_req('/tramstats/assets/shared.js',$a);expect($code===200&&!str_contains($nav,"['circulations','Vozáky'")&&str_contains($nav,"['admin','Správa'"),'admin navigation unchanged');
    [$code,$adminPage]=media_req('/tramstats/sprava/',$a);expect($code===200&&str_contains($adminPage,'href="https://vozaky.anlex.cz/"'),'admin circulations tile');
    expect(media_req('/tramstats/sprava/',$v)[0]===403,'viewer cannot access admin tile page');
    expect(req('table=shifts')[0]===401,'anonymous blocked');
    expect(req('table=shifts',null,$v)[0]===200,'viewer read');
    expect(req('action=records&entity=shifts',null,$v)[0]===403,'viewer admin blocked');
    $type=$db->query("SELECT code FROM shift_types WHERE code='N' AND allow_ss=1")->fetchColumn();
    $line=$db->query('SELECT code FROM '.chr(96).'lines'.chr(96).' LIMIT 1')->fetchColumn();
    $header=['shift_type'=>$type,'completion_status'=>'unreviewed'];
    $loadNew=req('action=shift_editor&date='.$date,null,$a);
    expect($loadNew[0]===200,'load new shift');
    $body=['date'=>$date,'revision'=>$loadNew[1]['editor']['revision'],'shift'=>$header,
        'parts'=>[['start_time'=>'23:00','end_time'=>'01:00','start_day_offset'=>0,'km'=>'12.345','lines'=>[['line'=>$line,'km'=>'12.345']]]],
        'breaks'=>[['start_time'=>'00:10','end_time'=>'00:30','start_day_offset'=>1]]];
    expect(req('action=save_shift_editor',$body,$v)[0]===403,'viewer write blocked');
    expect(req('action=save_shift_editor',$body,$a,false)[0]===403,'cross-origin write blocked');
    expect(req('action=records&entity=shifts',null,$a)[0]===404,'generic reader removed');
    foreach(['shift_types','depots','vehicle_types','lines','tags','vehicles'] as $entity){
        expect(req('action=dictionaries&entity='.$entity,null,$a)[0]===200,'editor dictionary '.$entity);
        expect(req('action=dictionaries&entity='.$entity,null,$v)[0]===403,'viewer dictionary blocked '.$entity);
    }
    foreach(['save_record','delete_record','save_shift'] as $action)
        expect(req('action='.$action,['entity'=>'shifts','values'=>['date'=>$date,...$header],'confirm'=>true],$a)[0]===404,'removed '.$action);
    expect(req('action=save_shift_editor',$body,$a)[0]===200,'create shift with midnight part, line and BP');
    [$s,$b]=req('action=shift_audit&date='.$date,null,$a);
    expect($s===200&&$b['audit']['warnings']===[]&&abs($b['audit']['km_known']-12.345)<0.00001,'audit matches');
    // Exercise the real whole-shift API, including its transactional rebuild.
    $load=static function()use($date,$a){[$s,$b]=req('action=shift_editor&date='.$date,null,$a);expect($s===200,'load editor');return $b['editor'];};
    $payload=static function(array $s)use($date):array{
        $parts=[];
        foreach($s['parts'] as $p){
            $n=$p['part_no'];$p['source_part_no']=$n;
            $p['lines']=array_values(array_filter($s['lines'],static fn($l)=>(int)$l['part_no']===(int)$n));
            $parts[]=$p;
        }
        return ['date'=>$date,'revision'=>$s['revision'],'shift'=>$s['shift'],'parts'=>$parts,'breaks'=>$s['breaks']];
    };
    $s=$load();$body=$payload($s);$body['parts'][0]['km']='-1';
    expect(req('action=save_shift_editor',$body,$a)[0]===400,'negative km blocked');
    $s=$load();$body=$payload($s);$body['parts'][0]['note']='test update';
    expect(req('action=save_shift_editor',$body,$a)[0]===200,'update shift');
    [$code,$audit]=req('action=shift_audit&date='.$date,null,$a);
    expect($code===200&&count($audit['audit']['lines'])===1&&count($audit['audit']['breaks'])===1&&$audit['audit']['parts'][0]['note']==='test update','relationships preserved');
    $s=$load();
    if(photos_v2($db)){
        $q=$db->prepare("INSERT INTO photos(sha256,original_name,original_file,mime,size_bytes,width,height,taken_at,taken_at_source,time_zone,status) VALUES(UNHEX(SHA2(?,256)),?,?,'image/jpeg',1,1,1,?,'manual','Europe/Prague','ready')");
        $q->execute(['fixture-auto','a.jpg','fixture/a.jpg',$date.' 23:30:00']);$autoPhoto=$db->lastInsertId();
        $q->execute(['fixture-manual','b.jpg','fixture/b.jpg',$date.' 20:00:00']);$manualPhoto=$db->lastInsertId();
        $q->execute(['fixture-bp','c.jpg','fixture/c.jpg','2099-12-31 00:15:00']);$bpPhoto=$db->lastInsertId();
        expect(req('action=photo_library',null,$v)[0]===403,'photo library admin only');
        [$code,$lib]=req('action=photo_library&limit=1&page=2',null,$a);
        expect($code===200&&$lib['total']===3&&count($lib['photos'])===1&&$lib['page']===2,'photo library pagination');
        [$code,$lib]=req('action=photo_library&from=2099-12-30%2023:00:00&to=2099-12-31%2000:30:00',null,$a);
        expect($code===200&&$lib['total']===2,'photo library overnight range');
        [$code,$lib]=req('action=photo_library&q=b.jpg',null,$a);
        expect($code===200&&$lib['total']===1&&(string)$lib['photos'][0]['id']===(string)$manualPhoto&&!isset($lib['photos'][0]['original_file']),'photo library search and private paths');
        [$code,$lib]=req('action=photo_library&ids='.$manualPhoto,null,$a);
        expect($code===200&&$lib['total']===1,'photo library selected ID lookup');
        expect(req('action=photo_library&limit=101',null,$a)[0]===400,'photo library limit validation');
        $q=$db->prepare("INSERT INTO shift_part_photos(part_id,photo_id,source) VALUES(?,?,'manual')");$q->execute([$s['parts'][0]['id'],$manualPhoto]);
        $s=$load();$body=$payload($s);
        expect(req('action=save_shift_editor',$body,$a)[0]===200,'photo matching save');
        $s=$load();$links=array_column($s['part_photos'],'source','photo_id');
        expect(($links[$autoPhoto]??null)==='auto'&&($links[$manualPhoto]??null)==='manual'&&!isset($links[$bpPhoto]),'auto match, manual outside interval, BP exclusion');
        [$code,$lib]=req('action=photo_library&ids='.$autoPhoto,null,$a);
        expect($code===200&&count($lib['photos'][0]['parts'])===1&&$lib['photos'][0]['parts'][0]['lines']===$line,'photo library assignment line metadata');
        $body=$payload($s);$body['parts'][0]['photos']=[['photo_id'=>$manualPhoto]];
        expect(req('action=save_shift_editor',$body,$a)[0]===200,'detach automatic photo');
        $s=$load();$links=array_column($s['part_photos'],'source','photo_id');
        expect(!isset($links[$autoPhoto])&&($links[$manualPhoto]??null)==='manual','manual detach suppression and provenance');
        expect(req('table=shift_part_photos',null,$v)[0]===200,'new photo link read API');
        expect(req('action=photo_detail&id='.$manualPhoto,null,$v)[0]===403,'photo detail admin only');
        [$code,$d]=req('action=photo_detail&id='.$manualPhoto,null,$a);
        expect($code===200&&$d['photo']['parts'][0]['source']==='manual'&&!isset($d['photo']['original_file']),'photo detail provenance and privacy');
        expect(array_key_exists('lines',$d['photo']['parts'][0])&&$d['photo']['parts'][0]['lines']===$line,'photo detail line metadata');
        $edit=['id'=>$manualPhoto,'revision'=>$d['photo']['revision'],'mode'=>'shift','shift_date'=>$date,'stop_name'=>'Test','description'=>'Test description'];
        expect(req('action=save_photo',$edit,$v)[0]===403,'photo editing admin only');
        expect(req('action=save_photo',$edit,$a,false)[0]===403,'photo edit same origin');
        [$code,$d]=req('action=save_photo',$edit,$a);
        expect($code===200&&count($d['photo']['parts'])===0&&$d['photo']['shifts'][0]['source']==='manual'&&$d['photo']['stop_name']==='Test','manual shift assignment and metadata');
        expect(req('action=save_photo',$edit,$a)[0]===409,'stale photo revision rejected');
        [$code,$d]=req('action=save_photo',['id'=>$manualPhoto,'revision'=>$d['photo']['revision'],'mode'=>'part','part_id'=>$s['parts'][0]['id']],$a);
        expect($code===200&&$d['photo']['parts'][0]['source']==='manual'&&count($d['photo']['shifts'])===0,'manual part reassignment');
        [$code,$lib]=req('action=photo_library&match=manual',null,$a);
        expect($code===200&&$lib['total']===1,'manual assignment filter');
        [$code,$d]=req('action=photo_detail&id='.$autoPhoto,null,$a);
        [$code,$d]=req('action=save_photo',['id'=>$autoPhoto,'revision'=>$d['photo']['revision'],'mode'=>'auto'],$a);
        expect($code===200&&$d['photo']['parts'][0]['source']==='auto','explicit auto rematch');
        [$code,$d]=req('action=save_photo',['id'=>$autoPhoto,'revision'=>$d['photo']['revision'],'mode'=>'none'],$a);
        expect($code===200&&count($d['photo']['parts'])===0&&(int)$d['photo']['auto_match_enabled']===0,'explicit detach disables auto match');
        $s=$load();
        if(photo_location_enabled($db)){
            $q=$db->prepare('UPDATE photos SET latitude=50.131927,longitude=14.451576 WHERE id=?');$q->execute([$autoPhoto]);
            [$code,$d]=req('action=photo_locations_recalculate',['ids'=>[$autoPhoto]],$a);
            expect($code===200&&$d['results'][0]['candidate']['source']==='depot','real Kobylisy GPS match');
            [$code,$d]=req('action=photo_detail&id='.$autoPhoto,null,$a);
            expect($d['photo']['stop_name']==='Vozovna Kobylisy'&&$d['photo']['location_source']==='depot','persist automatic location');
            [$code,$d]=req('action=save_photo',['id'=>$autoPhoto,'revision'=>$d['photo']['revision'],'stop_name'=>'Ruční místo'],$a);
            expect($code===200&&$d['photo']['location_source']==='manual','manual location override');
            expect(req('action=photo_locations_recalculate',['ids'=>[$autoPhoto]],$a)[0]===200,'recalculate locations');
            [$code,$d]=req('action=photo_detail&id='.$autoPhoto,null,$a);
            expect($d['photo']['stop_name']==='Ruční místo','manual location preserved');
            [$code,$d]=req('action=save_photo',['id'=>$autoPhoto,'revision'=>$d['photo']['revision'],'location_auto'=>true],$a);
            expect($code===200&&$d['photo']['location_source']==='depot'&&$d['photo']['stop_name']==='Vozovna Kobylisy','restore automatic location');
            expect(req('action=photo_location_names',null,$v)[0]===403,'location index admin only');
            [$code,$d]=req('action=photo_location_names',null,$a);
            expect($code===200&&in_array('Vozovna Kobylisy',$d['names'],true),'location index includes depot');
            $db->exec("INSERT INTO vehicle_types(code,family) VALUES ('TEST','TEST'); INSERT INTO vehicles(id,type,family) VALUES ('TEST1','TEST','TEST'),('TEST2','TEST','TEST')");
            $q=$db->prepare('UPDATE shift_parts SET front_vehicle=? WHERE id=?');$q->execute(['TEST1',$s['parts'][0]['id']]);
            [$code,$d]=req('action=photo_detail&id='.$autoPhoto,null,$a);
            [$code,$d]=req('action=save_photo',['id'=>$autoPhoto,'revision'=>$d['photo']['revision'],'mode'=>'auto'],$a);
            expect($code===200&&array_column($d['photo']['vehicles'],'vehicle_id')===['TEST1'],'derive vehicle');
            [$code,$d]=req('action=save_photo',['id'=>$autoPhoto,'revision'=>$d['photo']['revision'],'vehicle_override'=>true,'manual_vehicles'=>['TEST2']],$a);
            expect($code===200&&array_column($d['photo']['vehicles'],'vehicle_id')===['TEST2'],'replace derived vehicle');
            [$code,$d]=req('action=save_photo',['id'=>$autoPhoto,'revision'=>$d['photo']['revision'],'mode'=>'auto'],$a);
            expect($code===200&&array_column($d['photo']['vehicles'],'vehicle_id')===['TEST2'],'manual vehicle survives rematch');
            [$code,$d]=req('action=save_photo',['id'=>$autoPhoto,'revision'=>$d['photo']['revision'],'vehicle_override'=>true,'manual_vehicles'=>[]],$a);
            expect($code===200&&$d['photo']['vehicles']===[],'explicit empty vehicles');
            [$code,$d]=req('action=save_photo',['id'=>$autoPhoto,'revision'=>$d['photo']['revision'],'vehicle_override'=>false,'manual_vehicles'=>[]],$a);
            expect($code===200&&array_column($d['photo']['vehicles'],'vehicle_id')===['TEST1'],'restore derived vehicle');
            $batch=['ids'=>[$autoPhoto,$manualPhoto],'operation'=>'description','value'=>'Batch test','confirm'=>true];
            expect(req('action=photo_batch_edit',$batch,$v)[0]===403,'batch edit admin only');
            expect(req('action=photo_batch_edit',$batch,$a,false)[0]===403,'batch edit same origin');
            $before=req('action=photo_detail&id='.$autoPhoto,null,$a)[1]['photo'];
            $invalid=$batch;$invalid['ids'][]='999999999';expect(req('action=photo_batch_edit',$invalid,$a)[0]===400,'batch invalid id atomic rejection');
            expect(req('action=photo_detail&id='.$autoPhoto,null,$a)[1]['photo']['description']===$before['description'],'batch failure preserves metadata');
            [$code,$d]=req('action=photo_batch_edit',$batch,$a);expect($code===200&&$d['updated']===2,'batch description two photos');
            $after=req('action=photo_detail&id='.$autoPhoto,null,$a)[1]['photo'];
            expect($after['description']==='Batch test'&&$after['parts']===$before['parts']&&$after['vehicles']===$before['vehicles']&&$after['stop_name']===$before['stop_name'],'batch preserves unrelated fields');
            [$code,$d]=req('action=photo_batch_edit',['ids'=>[$autoPhoto,$manualPhoto],'operation'=>'vehicles','value'=>['TEST2'],'confirm'=>true],$a);
            expect($code===200&&$d['updated']===2,'batch manual vehicles');
            $after=req('action=photo_detail&id='.$autoPhoto,null,$a)[1]['photo'];expect(array_column($after['vehicles'],'vehicle_id')===['TEST2']&&$after['parts']===$before['parts'],'batch vehicle independent of shift');
            [$code,$d]=req('action=photo_batch_edit',['ids'=>[$autoPhoto,$manualPhoto],'operation'=>'auto_place','confirm'=>true],$a);
            expect($code===200&&$d['updated']===1&&count($d['skipped'])===1,'batch automatic location skips missing GPS');
            $s=$load();
        }
        // Real image bytes in the runner's isolated temporary root.
        $png=base64_decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=',true);
        expect(is_string($png)&&getimagesizefromstring($png)!==false,'PNG fixture readable');
        $q=$db->prepare("INSERT INTO photos(sha256,original_name,original_file,mime,size_bytes,width,height,status) VALUES(UNHEX(SHA2(?,256)),?,?,'image/png',?,1,1,'pending')");
        $q->execute([$png,'pixel.png','fixture/media.png',strlen($png)]);$mediaId=$db->lastInsertId();
        $root=photo_v2_root();expect(is_dir($root)&&str_starts_with(basename($root),'tramstats-test-'),'isolated media test root');
        $keys=[];
        foreach(['orig','web','thumb'] as $variant){
            $key=photo_storage_key($mediaId,null,$variant,'image/png');$keys[$variant]=$key;
            $file=$root.DIRECTORY_SEPARATOR.$key;
            if(!is_dir(dirname($file)))mkdir(dirname($file),0700,true);
            expect(file_put_contents($file,$png)===strlen($png),'write fixture '.$variant);
            if($variant!=='orig'){
                $q=$db->prepare("INSERT INTO photo_variants(photo_id,variant,file,mime,width,height,size_bytes) VALUES(?,?,?,'image/png',1,1,?)");
                $q->execute([$mediaId,$variant,$key,strlen($png)]);
            }
        }
        $q=$db->prepare('UPDATE photos SET original_file=? WHERE id=?');$q->execute([$keys['orig'],$mediaId]);
        $url=photo_media_url($mediaId,'orig');
        expect(media_req($url,$a)[0]===404,'pending media blocked');
        $q=$db->prepare("UPDATE photos SET status='ready' WHERE id=?");$q->execute([$mediaId]);
        expect(media_req($url)[0]===401,'anonymous media blocked');
        foreach(['orig','web','thumb'] as $variant){
            $url=photo_media_url($mediaId,$variant);
            foreach([$a,$v] as $cookie){
                [$code,$bytes,$headers]=media_req($url,$cookie);
                expect($code===200&&$bytes===$png&&stripos($headers,'Content-Type: image/png')!==false,'authenticated media '.$variant);
            }
            [$code,$bytes]=media_req($url,$v,'HEAD');
            expect($code===200&&$bytes==='','media HEAD '.$variant);
        }
        [$code,$d]=req('action=photo_detail&id='.$mediaId,null,$a);
        $edit=['id'=>$mediaId,'revision'=>$d['photo']['revision'],'taken_at'=>'2099-12-30T23:40:00','mode'=>'auto'];
        [$code,$d]=req('action=save_photo',$edit,$a);
        expect($code===200&&$d['photo']['taken_at_source']==='manual'&&$d['photo']['parts'][0]['source']==='auto','capture time correction and rematch');
        foreach($keys as $kind=>$key){
            expect(photo_storage_resolve($key)===null,'old key removed '.$kind);
            expect(photo_storage_resolve(photo_storage_key($mediaId,'2099-12-30 23:40:00',$kind,'image/png'))!==null,'corrected key exists '.$kind);
            expect(media_req(photo_media_url($mediaId,$kind),$a)[1]===$png,'corrected media bytes '.$kind);
        }
        expect(req('action=delete_photos',['ids'=>[$mediaId],'confirm'=>true],$v)[0]===403,'photo delete admin only');
        expect(req('action=delete_photos',['ids'=>[$mediaId]],$a)[0]===400,'photo delete confirmation');
        expect(req('action=delete_photos',['ids'=>[$mediaId,'999999999'],'confirm'=>true],$a)[0]===400,'invalid batch no deletion');
        expect(media_req(photo_media_url($mediaId,'orig'),$a)[0]===200,'invalid batch preserves file');
        expect(photo_storage_resolve('../pixel.png')===null,'unsafe media key rejected');
        expect(media_req('/tramstats/media/photos/999999999/orig',$a)[0]===404,'missing media blocked');
        expect(media_req($url,$a,'POST')[0]===405,'media POST blocked');
        $q=$db->prepare("UPDATE photos SET status='failed' WHERE id=?");$q->execute([$mediaId]);
        expect(media_req($url,$a)[0]===404,'failed media blocked');
        $q=$db->prepare("UPDATE photos SET status='ready' WHERE id=?");$q->execute([$mediaId]);
        [$code,$d]=req('action=delete_photos',['ids'=>[$mediaId],'confirm'=>true],$a);
        expect($code===200&&!$d['cleanup_pending'],'photo deletion complete');
        foreach(['orig','web','thumb'] as $kind)expect(photo_storage_resolve(photo_storage_key($mediaId,'2099-12-30 23:40:00',$kind,'image/png'))===null,'deleted file '.$kind);
        $q=$db->prepare('SELECT COUNT(*) FROM shift_part_photos WHERE photo_id=?');$q->execute([$mediaId]);expect((int)$q->fetchColumn()===0,'photo delete cascade');
        // Valid tiny WebP image supplied as all three multipart fields.
        $webp=base64_decode('UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA',true);
        expect(is_string($webp)&&getimagesizefromstring($webp)!==false,'WebP upload fixture readable');
        $upload=['original'=>['test.webp','image/webp',$webp],'web'=>['web.webp','image/webp',$webp],'thumb'=>['thumb.webp','image/webp',$webp]];
        expect(upload_req($upload,$v)[0]===403,'multipart viewer blocked');
        expect(upload_req($upload,$a,false)[0]===403,'multipart cross origin blocked');
        $bad=$upload;unset($bad['thumb']);expect(upload_req($bad,$a)[0]===400,'multipart missing variant rejected');
        [$code,$u]=upload_req($upload,$a);expect($code===201&&!$u['duplicate']&&!$u['matched'],'multipart upload unknown time');
        expect(($u['missing']??null)===['time','shift','vehicle','place'],'multipart review missing metadata');
        $uploadedId=$u['id'];
        [$code,$u]=upload_req($upload,$a);expect($code===200&&$u['duplicate']&&$u['id']===$uploadedId,'multipart SHA256 duplicate');
        foreach(['orig','web','thumb'] as $kind)expect(media_req(photo_media_url($uploadedId,$kind),$a)[1]===$webp,'uploaded bytes '.$kind);
        [$code,$u]=req('action=photo_detail&id='.$uploadedId,null,$a);expect($code===200&&$u['photo']['taken_at']===null&&$u['photo']['taken_at_source']==='unknown','unknown time not invented');
        [$code,$u]=req('action=delete_photos',['ids'=>[$uploadedId],'confirm'=>true],$a);expect($code===200&&!$u['cleanup_pending'],'uploaded photo deletion');
        $s=$load();
    }
    $id=(string)$s['parts'][0]['id'];expect(ctype_digit($id)&&(int)$id>0,'stable part identity assigned');
    $body=$payload($s);
    expect(req('action=save_shift_editor',$body,$a)[0]===200,'whole-shift save');
    $s=$load();expect((string)$s['parts'][0]['id']===$id,'identity survives unchanged save');
    $body=$payload($s);$body['parts'][0]['note']='identity edit';
    $new=$body['parts'][0];$new['source_part_no']=null;$new['start_time']='21:00';$new['end_time']='22:00';$new['km']='0';$new['lines']=[];unset($new['id']);
    array_unshift($body['parts'],$new);
    expect(req('action=save_shift_editor',$body,$a)[0]===200,'insert and renumber parts');
    $s=$load();$newId=(string)$s['parts'][0]['id'];
    expect($newId!==$id&&(string)$s['parts'][1]['id']===$id,'new identity and preserved moved identity');
    $body=$payload($s);$body['parts'][0]['source_part_no']=$body['parts'][1]['source_part_no'];
    expect(req('action=save_shift_editor',$body,$a)[0]===400,'duplicate source rejected');
    $s=$load();expect((string)$s['parts'][0]['id']===$newId&&(string)$s['parts'][1]['id']===$id,'rollback preserves identities');
    $body=$payload($s);array_shift($body['parts']);$body['confirm_remove_parts']=true;
    expect(req('action=save_shift_editor',$body,$a)[0]===200,'remove part');
    $s=$load();expect(count($s['parts'])===1&&(string)$s['parts'][0]['id']===$id,'remaining identity survives deletion');
    $q=$db->prepare('DELETE FROM shifts WHERE date=?');$q->execute([$date]); // Disposable test fixture cleanup, not a public API.
    $q=$db->prepare('SELECT COUNT(*) FROM shift_parts WHERE shift_date=?');$q->execute([$date]);expect((int)$q->fetchColumn()===0,'cascade');
    expect(req('action=logout',['logout'=>true],$a,false)[0]===403,'cross-origin logout rejected');
    expect(req('action=me',null,$a)[1]['user']!==null,'session survives rejected logout');
    expect(req('action=logout',['logout'=>true],$a)[0]===200,'logout');
    expect(req('action=me',null,$a)[1]['user']===null,'logout invalidates session');
    expect(req('action=shift_editor&date='.$date,null,$a)[0]===401,'logged-out editor blocked');
    expect(req('action=me',null,$v)[1]['user']!==null,'other session unaffected');
    expect(req('table=shifts',null,$a)[0]===401,'logged-out token rejected');
    echo "PASS integration\n";
}catch(Throwable $e){fwrite(STDERR,'FAIL '.$e->getMessage().PHP_EOL);$failed=true;}
finally{
    if(isset($fixtureAvailable)){$q=$db->prepare('DELETE FROM shifts WHERE date=?');$q->execute([$date]);}
    if(isset($mediaId)){$q=$db->prepare('DELETE FROM photos WHERE id=?');$q->execute([$mediaId]);}
    if(isset($autoPhoto)){$q=$db->prepare('DELETE FROM photos WHERE id IN (?,?,?)');$q->execute([$autoPhoto,$manualPhoto,$bpPhoto]);}
    foreach($names as $n){$q=$db->prepare('DELETE FROM users WHERE username=?');$q->execute([$n]);}
}
exit(isset($failed)?1:0);
