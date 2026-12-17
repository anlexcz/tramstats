<?php
declare(strict_types=1);
function session_user(PDO $db): ?array {
    $token = $_COOKIE['tramstats_session'] ?? '';
    if (!is_string($token) || !preg_match('/^[a-f0-9]{64}$/D', $token)) return null;
    $q=$db->prepare('SELECT u.id,u.username,u.role FROM user_sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=? AND s.expires_at>UTC_TIMESTAMP() AND u.active=1');
    $q->execute([hash('sha256',$token)]);
    return $q->fetch() ?: null;
}
function session_cookie(string $token, int $expires): void {
    setcookie('tramstats_session',$token,['expires'=>$expires,'path'=>'/tramstats/','httponly'=>true,'secure'=>!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS']!=='off','samesite'=>'Strict']);
}
function require_same_origin(): void {
    $origin=$_SERVER['HTTP_ORIGIN'] ?? '';
    $scheme=(!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS']!=='off')?'https':'http';
    if ($origin !== $scheme.'://'.($_SERVER['HTTP_HOST'] ?? '') || ($_SERVER['HTTP_SEC_FETCH_SITE'] ?? 'same-origin') !== 'same-origin') {
        respond(403,['ok'=>false,'error'=>'Invalid origin']);
    }
}
function auth_action(PDO $db,string $action): void {
    if ($action==='me') {
        if(($_SERVER['REQUEST_METHOD']??'')!=='GET')respond(405,['ok'=>false,'error'=>'GET required']);
        respond(200,['ok'=>true,'user'=>session_user($db),'publicPreview'=>function_exists('public_preview_enabled')&&public_preview_enabled(),'cutoff'=>(new DateTimeImmutable('today',new DateTimeZone('Europe/Prague')))->format('Y-m-d')]);
    }
    require_same_origin();
    if (($_SERVER['REQUEST_METHOD'] ?? '')!=='POST') respond(405,['ok'=>false,'error'=>'POST required']);
    $body=json_decode(file_get_contents('php://input'),true);
    if (!is_array($body)) respond(400,['ok'=>false,'error'=>'Invalid JSON']);
    if ($action==='logout') {
        $token=$_COOKIE['tramstats_session'] ?? '';
        if(is_string($token)){$q=$db->prepare('DELETE FROM user_sessions WHERE token_hash=?');$q->execute([hash('sha256',$token)]);}
        session_cookie('',time()-3600);respond(200,['ok'=>true]);
    }
    if ($action!=='login') respond(404,['ok'=>false,'error'=>'Unknown action']);
    $username=$body['username'] ?? ''; $password=$body['password'] ?? '';
    if(!is_string($username)||!is_string($password)||strlen($username)>100||strlen($password)>1024) respond(400,['ok'=>false,'error'=>'Invalid credentials']);
    $ip=$_SERVER['REMOTE_ADDR'] ?? '';
    $q=$db->prepare('SELECT COUNT(*) FROM login_attempts WHERE ip_address=? AND success=0 AND attempted_at>DATE_SUB(NOW(),INTERVAL 15 MINUTE)');
    $q->execute([$ip]);if((int)$q->fetchColumn()>=10) respond(429,['ok'=>false,'error'=>'Too many attempts']);
    $q=$db->prepare('SELECT id,username,password_hash,role FROM users WHERE username=? AND active=1');
    $q->execute([$username]);$u=$q->fetch();
    $ok=password_verify($password,$u['password_hash'] ?? '$2y$10$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9llC/.og/at2uheWG/igi.') && $u;
    $q=$db->prepare('INSERT INTO login_attempts(username,user_id,ip_address,success) VALUES(?,?,?,?)');
    $q->execute([$username,$u['id'] ?? null,$ip,$ok?1:0]);
    if(!$ok) respond(401,['ok'=>false,'error'=>'Invalid credentials']);
    $old=$_COOKIE['tramstats_session'] ?? '';
    if(is_string($old)&&$old!==''){$q=$db->prepare('DELETE FROM user_sessions WHERE token_hash=?');$q->execute([hash('sha256',$old)]);}
    $remember=($body['remember'] ?? false)===true;
    $token=bin2hex(random_bytes(32));$expiry=time()+($remember?30*86400:12*3600);
    $q=$db->prepare('INSERT INTO user_sessions(token_hash,user_id,expires_at) VALUES(?,?,?)');
    $q->execute([hash('sha256',$token),$u['id'],gmdate('Y-m-d H:i:s',$expiry)]);
    session_cookie($token,$remember?$expiry:0);
    unset($u['password_hash']);respond(200,['ok'=>true,'user'=>$u]);
}
