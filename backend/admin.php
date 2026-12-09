<?php
declare(strict_types=1);
require_once __DIR__.'/records.php';
require_once __DIR__.'/shift-audit.php';
require_once __DIR__.'/shift-editor.php';
require_once __DIR__.'/photo-upload.php';
function admin_action(PDO $db,array $user,string $action): void {
    if($user['role']!=='admin')respond(403,['ok'=>false,'error'=>'Admin required']);
    if($action==='km_audit'){
        if(($_SERVER['REQUEST_METHOD']??'')!=='GET')respond(405,['ok'=>false,'error'=>'GET required']);
        $sql="SELECT p.shift_date,p.part_no,p.order_no,p.course,p.km AS total_km,GROUP_CONCAT(l.line ORDER BY l.seq SEPARATOR '+') AS lines,GROUP_CONCAT(IF(l.km IS NULL,l.line,NULL) ORDER BY l.seq SEPARATOR '+') AS missing_lines,COUNT(CASE WHEN l.km IS NULL THEN 1 END) AS missing_count,COALESCE(SUM(l.km),0) AS known_km FROM shift_parts p JOIN shift_part_lines l ON l.shift_date=p.shift_date AND l.part_no=p.part_no GROUP BY p.shift_date,p.part_no,p.order_no,p.course,p.km HAVING missing_count>0 ORDER BY p.shift_date DESC,p.part_no";
        $rows=$db->query($sql)->fetchAll();
        $unknown=$db->query("SELECT shift_date,part_no,order_no FROM shift_parts WHERE km IS NULL ORDER BY shift_date DESC,part_no")->fetchAll();
        respond(200,['ok'=>true,'rows'=>$rows,'unknown_totals'=>$unknown]);
    }
    if($action==='photo_library'){
        if(($_SERVER['REQUEST_METHOD']??'')!=='GET')respond(405,['ok'=>false,'error'=>'GET required']);
        $q=$db->query("SELECT p.id,p.taken_at,p.description,COALESCE(t.file,w.file) AS thumb FROM photos p LEFT JOIN photo_variants t ON t.photo_id=p.id AND t.variant='thumb' LEFT JOIN photo_variants w ON w.photo_id=p.id AND w.variant='web' ORDER BY p.taken_at DESC,p.id");
        respond(200,['ok'=>true,'photos'=>$q->fetchAll()]);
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
        $entity=$_GET['entity']??'';$specs=record_specs();
        if(!is_string($entity)||!isset($specs[$entity]))respond(400,['ok'=>false,'error'=>'Unknown entity']);
        [$table,$keys,$fields]=$specs[$entity];
        $quote=static fn($s)=>chr(96).$s.chr(96);
        $sql='SELECT '.implode(',',array_map($quote,[...$keys,...$fields])).' FROM '.$quote($table).' ORDER BY '.implode(',',array_map($quote,$keys));
        respond(200,['ok'=>true,'keys'=>$keys,'fields'=>$fields,'rows'=>$db->query($sql)->fetchAll()]);
    }
    if($action==='users'){
        respond(200,['ok'=>true,'rows'=>$db->query('SELECT id,username,role,active FROM users ORDER BY username')->fetchAll()]);
    }
    require_same_origin();
    if(($_SERVER['REQUEST_METHOD']??'')!=='POST')respond(405,['ok'=>false,'error'=>'POST required']);
    if($action==='upload_photo')upload_photo($db,$user);
    $body=json_decode(file_get_contents('php://input'),true);
    if(!is_array($body))respond(400,['ok'=>false,'error'=>'Invalid JSON']);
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
        $q->execute([$date,$type,$depot,$note]);respond(200,['ok'=>true]);
    }
    respond(404,['ok'=>false,'error'=>'Unknown admin action']);
}
