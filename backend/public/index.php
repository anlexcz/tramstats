<?php
declare(strict_types=1);
require_once dirname(__DIR__).'/bootstrap.php';
require_once dirname(__DIR__).'/auth.php';
require_once dirname(__DIR__).'/admin.php';
require_once dirname(__DIR__).'/public-policy.php';
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');
function respond(int $status, array $body): never {
    http_response_code($status);
    echo json_encode($body, JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR);
    exit;
}
// Development only. Never expose this API on shared hosting before authentication.
if (!in_array(PHP_SAPI, ['cli-server', 'apache2handler'], true) || getenv('TRAMSTATS_LOCAL_DEV') !== '1' ||
    !in_array($_SERVER['REMOTE_ADDR'] ?? '', ['127.0.0.1','::1'], true)) {
    respond(403, ['ok'=>false,'error'=>'Forbidden']);
}
try {
    $db = tramstats_db();
    $action=$_GET['action']??'';
    if(!is_string($action))respond(400,['ok'=>false,'error'=>'Invalid action']);
    if(in_array($action,['login','logout','me','change_password'],true))auth_action($db,$action);
    $user=session_user($db);
    header('Vary: Cookie');
    if(!$user){
        if(!public_preview_enabled())respond(401,['ok'=>false,'error'=>'Login required']);
        if($action!==''||($_SERVER['REQUEST_METHOD']??'')!=='GET')respond(403,['ok'=>false,'error'=>'Forbidden']);
        $table=$_GET['table']??'';
        if(!is_string($table)||!public_allowed_table($table))respond(403,['ok'=>false,'error'=>'Forbidden']);
        $scope=$_GET['scope']??'archive';
        if(!in_array($scope,['archive','statistics'],true))respond(400,['ok'=>false,'error'=>'Invalid scope']);
        $cutoff=public_cutoff();
        if($scope==='statistics'&&in_array($table,['photos','photo_variants','shift_photos','shift_part_photos','vehicle_photos'],true))respond(200,['ok'=>true,'table'=>$table,'rows'=>[]]);
        respond(200,['ok'=>true,'table'=>$table,'rows'=>public_rows($db,$table,$cutoff,$scope==='statistics')]);
    }
    if($action!=='')admin_action($db,$user,$action);
    if(($_SERVER['REQUEST_METHOD']??'')!=='GET')respond(405,['ok'=>false,'error'=>'GET required']);
    $table=$_GET['table']??'';
    if(!is_string($table)||($table!=='health'&&!isset(tramstats_tables()[$table])))respond(400,['ok'=>false,'error'=>'Unknown table']);
    if ($table === 'health') {
        $db->query('SELECT 1')->fetchColumn();
        respond(200,['ok'=>true,'database'=>'connected']);
    }
    respond(200,['ok'=>true,'table'=>$table,'rows'=>tramstats_rows($db,$table)]);
} catch (Throwable $e) {
    error_log('TramStats backend: '.$e->getMessage());
    respond(500,['ok'=>false,'error'=>'Database or serialization error']);
}
