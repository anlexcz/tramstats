<?php
declare(strict_types=1);
require_once __DIR__.'/records.php';
require_once __DIR__.'/shift-audit.php';
require_once __DIR__.'/evidence-audit.php';
require_once __DIR__.'/shift-editor.php';
require_once __DIR__.'/shift-import.php';
require_once __DIR__.'/photo-upload.php';
require_once __DIR__.'/photo-library.php';
require_once __DIR__.'/photo-upload-v2.php';
require_once __DIR__.'/photo-admin.php';
require_once __DIR__.'/user-admin.php';
function admin_action(PDO $db,array $user,string $action): void {
    if($user['role']!=='admin')respond(403,['ok'=>false,'error'=>'Admin required']);
    if(in_array($action,['records','save_record','delete_record','save_shift'],true))respond(404,['ok'=>false,'error'=>'Unknown admin action']);
    if($action==='dictionaries'){
        if(($_SERVER['REQUEST_METHOD']??'')!=='GET')respond(405,['ok'=>false,'error'=>'GET required']);
        dictionary_action($db,$user,$action);
    }
    if($action==='evidence_audit')evidence_action($db,$user,$action);
    if($action==='photo_library'){
        if(($_SERVER['REQUEST_METHOD']??'')!=='GET')respond(405,['ok'=>false,'error'=>'GET required']);
        if(photos_v2($db))photo_library_v2($db);
        $q=$db->query("SELECT p.id,p.taken_at,p.description,COALESCE(t.file,w.file) AS thumb FROM photos p LEFT JOIN photo_variants t ON t.photo_id=p.id AND t.variant='thumb' LEFT JOIN photo_variants w ON w.photo_id=p.id AND w.variant='web' ORDER BY p.taken_at DESC,p.id");
        respond(200,['ok'=>true,'photos'=>$q->fetchAll(),'upload_available'=>true]);
    }
    if($action==='photo_location_names'){
        if(($_SERVER['REQUEST_METHOD']??'')!=='GET')respond(405,['ok'=>false,'error'=>'GET required']);
        respond(200,['ok'=>true,'names'=>photo_location_names()]);
    }
    if(in_array($action,['photo_detail','photo_candidates'],true)){
        if(($_SERVER['REQUEST_METHOD']??'')!=='GET')respond(405,['ok'=>false,'error'=>'GET required']);
        if(!photos_v2($db))respond(409,['ok'=>false,'error'=>'Vyžaduje nové fotografické schéma.']);
        try{if($action==='photo_detail')respond(200,['ok'=>true,'photo'=>photo_admin_detail($db,photo_admin_id($_GET['id']??null))]);respond(200,['ok'=>true,...photo_admin_candidates($db,$_GET['date']??null)]);}catch(InvalidArgumentException $e){respond(400,['ok'=>false,'error'=>$e->getMessage()]);}
    }
    if($action==='bp_places'){
        if(($_SERVER['REQUEST_METHOD']??'')!=='GET')respond(405,['ok'=>false,'error'=>'GET required']);
        $q=$db->query("SELECT from_place AS place FROM breaks WHERE from_place IS NOT NULL AND TRIM(from_place)<>'' UNION SELECT to_place AS place FROM breaks WHERE to_place IS NOT NULL AND TRIM(to_place)<>'' ORDER BY place");
        respond(200,['ok'=>true,'places'=>$q->fetchAll(PDO::FETCH_COLUMN)]);
    }
    if($action==='shift_calendar'){
        if(($_SERVER['REQUEST_METHOD']??'')!=='GET')respond(405,['ok'=>false,'error'=>'GET required']);
        $month=$_GET['month']??'';
        if(!is_string($month)||!preg_match('/^[0-9]{4}-(0[1-9]|1[0-2])$/D',$month)|| (int)substr($month,0,4)<1000 || (int)substr($month,0,4)>9998)respond(400,['ok'=>false,'error'=>'Neplatný měsíc.']);
        $first=new DateTimeImmutable($month.'-01');$from=$first->format('Y-m-d');$to=$first->modify('first day of next month')->format('Y-m-d');
        $q=$db->prepare('SELECT date,shift_type FROM shifts WHERE date>=? AND date<?');$q->execute([$from,$to]);$actual=array_column($q->fetchAll(PDO::FETCH_ASSOC),'shift_type','date');
        $q=$db->prepare('SELECT r.id,r.anchor_date,r.cycle_length,r.valid_from,r.valid_to,d.day_no,d.roster_code FROM rosters r JOIN roster_days d ON d.roster_id=r.id WHERE r.valid_from<? AND (r.valid_to IS NULL OR r.valid_to>=?) ORDER BY r.valid_from DESC,r.id DESC');$q->execute([$to,$from]);$rosters=[];
        foreach($q->fetchAll(PDO::FETCH_ASSOC) as $row){$id=$row['id'];if(!isset($rosters[$id]))$rosters[$id]=['anchor'=>$row['anchor_date'],'length'=>(int)$row['cycle_length'],'from'=>$row['valid_from'],'to'=>$row['valid_to'],'days'=>[]];$rosters[$id]['days'][(int)$row['day_no']]=$row['roster_code'];}
        $days=[];
        for($d=$first;$d->format('Y-m-d')<$to;$d=$d->modify('+1 day')){
            $key=$d->format('Y-m-d');$roster=null;
            foreach($rosters as $r){if($r['length']<1||$key<$r['from']||($r['to']!==null&&$key>$r['to']))continue;$delta=(int)(new DateTimeImmutable($r['anchor']))->diff($d)->format('%r%a');$index=(($delta%$r['length'])+$r['length'])%$r['length']+1;$roster=$r['days'][$index]??null;break;}
            $days[]=['date'=>$key,'actual'=>$actual[$key]??null,'roster'=>$roster];
        }
        respond(200,['ok'=>true,'days'=>$days]);
    }
    if($action==='shift_editor'){
        if(($_SERVER['REQUEST_METHOD']??'')!=='GET')respond(405,['ok'=>false,'error'=>'GET required']);
        try{$date=record_value('date',$_GET['date']??null,true);}catch(InvalidArgumentException $e){respond(400,['ok'=>false,'error'=>$e->getMessage()]);}
        $db->beginTransaction();
        $snapshot=editor_snapshot($db,$date);
        $db->commit();
        respond(200,['ok'=>true,'editor'=>$snapshot]);
    }
    if($action==='shift_audit'){
        try{$date=record_value('date',$_GET['date']??null,true);}catch(InvalidArgumentException $e){respond(400,['ok'=>false,'error'=>$e->getMessage()]);}
        respond(200,['ok'=>true,'audit'=>shift_audit($db,$date)]);
    }
    if($action==='users'){
        if(($_SERVER['REQUEST_METHOD']??'')!=='GET')respond(405,['ok'=>false,'error'=>'GET required']);
        respond(200,['ok'=>true,'self_id'=>(string)$user['id'],'rows'=>$db->query('SELECT u.id,u.username,u.role,u.active,(SELECT MAX(l.attempted_at) FROM login_attempts l WHERE l.user_id=u.id AND l.success=1) AS last_login FROM users u ORDER BY u.username')->fetchAll()]);
    }
    require_same_origin();
    if(($_SERVER['REQUEST_METHOD']??'')!=='POST')respond(405,['ok'=>false,'error'=>'POST required']);
    if($action==='upload_photo'){
        if(photos_v2($db))upload_photo_v2($db,$user);
        upload_photo($db,$user);
    }
    $body=json_decode(file_get_contents('php://input'),true);
    if(!is_array($body))respond(400,['ok'=>false,'error'=>'Invalid JSON']);
    if($action==='dictionary_save')dictionary_action($db,$user,$action,$body);
    if(in_array($action,['evidence_accept','evidence_reopen'],true))evidence_action($db,$user,$action,$body);
    if($action==='photo_locations_recalculate'){
        if(!photos_v2($db)||!photo_location_enabled($db))respond(409,['ok'=>false,'error'=>'Vyžaduje migraci 005.']);
        $ids=$body['ids']??null;if(!is_array($ids)||!array_is_list($ids)||count($ids)<1||count($ids)>100)respond(400,['ok'=>false,'error'=>'Vyberte 1 až 100 fotografií.']);
        $ids=array_unique(array_map('photo_admin_id',$ids));sort($ids,SORT_STRING);$db->beginTransaction();$result=[];
        foreach($ids as $id)$result[]=['id'=>$id,'candidate'=>photo_location_apply($db,$id)];
        $db->commit();respond(200,['ok'=>true,'results'=>$result]);
    }
    if($action==='photo_batch_edit'){
        if(!photos_v2($db))respond(409,['ok'=>false,'error'=>'Vyžaduje nové fotografické schéma.']);
        photo_admin_batch($db,$body);
    }
    if($action==='delete_photos'){
        if(!photos_v2($db))respond(409,['ok'=>false,'error'=>'Vyžaduje nové fotografické schéma.']);
        photo_admin_delete($db,$body);
    }
    if($action==='save_photo'){
        if(!photos_v2($db))respond(409,['ok'=>false,'error'=>'Vyžaduje nové fotografické schéma.']);
        photo_admin_save($db,$body);
    }
    if(in_array($action,['shift_import_preview','shift_import_commit'],true))shift_import_action($db,$user,$action,$body);
    if($action==='save_shift_editor')editor_save($db,$user,$body);
    if(in_array($action,['create_user','reset_password','user_role','user_activate','user_deactivate','user_revoke','user_rename','user_delete'],true)){
        try {
            $result=account_mutate($db,$user,$action,$body,hash('sha256',$_COOKIE['tramstats_session']));
            respond($action==='create_user'?201:200,['ok'=>true,...$result]);
        }catch(InvalidArgumentException $e){respond(400,['ok'=>false,'error'=>$e->getMessage()]);}
        catch(OutOfBoundsException $e){respond(404,['ok'=>false,'error'=>$e->getMessage()]);}
        catch(DomainException $e){respond(409,['ok'=>false,'error'=>$e->getMessage()]);}
        catch(LogicException $e){respond(403,['ok'=>false,'error'=>$e->getMessage()]);}
    }
    respond(404,['ok'=>false,'error'=>'Unknown admin action']);
}
