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
function admin_action(PDO $db,array $user,string $action): void {
    if($user['role']!=='admin')respond(403,['ok'=>false,'error'=>'Admin required']);
    if($action==='dictionaries'){
        if(($_SERVER['REQUEST_METHOD']??'')!=='GET')respond(405,['ok'=>false,'error'=>'GET required']);
        dictionary_action($db,$user,$action);
    }
    if($action==='evidence_audit')evidence_action($db,$user,$action);
    if($action==='km_audit'){
        if(($_SERVER['REQUEST_METHOD']??'')!=='GET')respond(405,['ok'=>false,'error'=>'GET required']);
        $sql="SELECT p.shift_date,p.part_no,p.order_no,p.course,p.km AS total_km,GROUP_CONCAT(l.line ORDER BY l.seq SEPARATOR '+') AS `lines`,GROUP_CONCAT(IF(l.km IS NULL,l.line,NULL) ORDER BY l.seq SEPARATOR '+') AS missing_lines,COUNT(CASE WHEN l.km IS NULL THEN 1 END) AS missing_count,COALESCE(SUM(l.km),0) AS known_km FROM shift_parts p JOIN shift_part_lines l ON l.shift_date=p.shift_date AND l.part_no=p.part_no GROUP BY p.shift_date,p.part_no,p.order_no,p.course,p.km HAVING missing_count>0 ORDER BY p.shift_date DESC,p.part_no";
        $rows=$db->query($sql)->fetchAll();
        $unknown=$db->query("SELECT shift_date,part_no,order_no FROM shift_parts WHERE km IS NULL ORDER BY shift_date DESC,part_no")->fetchAll();
        respond(200,['ok'=>true,'rows'=>$rows,'unknown_totals'=>$unknown]);
    }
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
    if($action==='records'){
        $entity=$_GET['entity']??'';$specs=record_specs($db);
        if(!is_string($entity)||!isset($specs[$entity]))respond(400,['ok'=>false,'error'=>'Unknown entity']);
        [$table,$keys,$fields]=$specs[$entity];
        $quote=static fn($s)=>chr(96).$s.chr(96);
        $sql='SELECT '.implode(',',array_map($quote,[...$keys,...$fields])).' FROM '.$quote($table).' ORDER BY '.implode(',',array_map($quote,$keys));
        respond(200,['ok'=>true,'keys'=>$keys,'fields'=>$fields,'rows'=>$db->query($sql)->fetchAll()]);
    }
    if($action==='users'){
        respond(200,['ok'=>true,'rows'=>$db->query('SELECT u.id,u.username,u.role,u.active,(SELECT MAX(l.attempted_at) FROM login_attempts l WHERE l.user_id=u.id AND l.success=1) AS last_login FROM users u ORDER BY u.username')->fetchAll()]);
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
    if($action==='save_record'&&is_string($body['entity']??null)&&isset(dictionary_specs()[$body['entity']])&&dictionary_ready($db))dictionary_action($db,$user,$action,$body);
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
    if(in_array($action,['save_record','delete_record'],true))record_action($db,$action,$body);
    if($action==='create_user'){
        $name=$body['username']??'';$role=$body['role']??'viewer';
        if(!is_string($name)||!preg_match('/^[A-Za-z0-9_.-]{1,100}$/D',$name)||!in_array($role,['admin','viewer'],true))respond(400,['ok'=>false,'error'=>'Invalid account']);
        $password=bin2hex(random_bytes(16));
        $q=$db->prepare('INSERT INTO users(username,password_hash,role) VALUES(?,?,?)');
        $q->execute([$name,password_hash($password,PASSWORD_DEFAULT),$role]);
        respond(201,['ok'=>true,'password'=>$password]);
    }
    if($action==='reset_password'){
        $id=$body['id']??null;
        if(!is_string($id)&&!is_int($id))respond(400,['ok'=>false,'error'=>'Invalid ID']);
        $password=bin2hex(random_bytes(16));
        $db->beginTransaction();
        $q=$db->prepare('UPDATE users SET password_hash=? WHERE id=?');$q->execute([password_hash($password,PASSWORD_DEFAULT),$id]);
        if(!$q->rowCount()){$db->rollBack();respond(404,['ok'=>false,'error'=>'User not found']);}
        $q=$db->prepare('DELETE FROM user_sessions WHERE user_id=?');$q->execute([$id]);
        $db->commit();respond(200,['ok'=>true,'password'=>$password]);
    }
    if($action==='save_shift'){
        $date=$body['date']??'';$type=$body['shift_type']??'';$depot=$body['depot']??null;$note=$body['note']??null;
        if(!is_string($date)||!preg_match('/^\d{4}-\d{2}-\d{2}$/D',$date)||!checkdate((int)substr($date,5,2),(int)substr($date,8,2),(int)substr($date,0,4))||!is_string($type)||$type==='')respond(400,['ok'=>false,'error'=>'Invalid shift']);
        if($depot==='')$depot=null;if($note==='')$note=null;
        if(($depot!==null&&!is_string($depot))||($note!==null&&!is_string($note)))respond(400,['ok'=>false,'error'=>'Invalid value']);
        $q=$db->prepare('INSERT INTO shifts(date,shift_type,depot,note) VALUES(?,?,?,?) ON DUPLICATE KEY UPDATE shift_type=VALUES(shift_type),depot=VALUES(depot),note=VALUES(note)');
        try{
            $db->beginTransaction();
            if(dictionary_ready($db)){
                $old=$db->prepare('SELECT shift_type FROM shifts WHERE date=? FOR UPDATE');$old->execute([$date]);
                dictionary_shift_allowed($db,$type,'ss',$old->fetchColumn()?:null);
            }
            $q->execute([$date,$type,$depot,$note]);$db->commit();respond(200,['ok'=>true]);
        }catch(InvalidArgumentException $e){if($db->inTransaction())$db->rollBack();respond(400,['ok'=>false,'error'=>$e->getMessage()]);}
        catch(Throwable $e){if($db->inTransaction())$db->rollBack();throw $e;}
    }
    respond(404,['ok'=>false,'error'=>'Unknown admin action']);
}
