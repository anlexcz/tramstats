<?php
declare(strict_types=1);
require dirname(__DIR__).'/bootstrap.php';
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');
function respond(int $status, array $body): never {
    http_response_code($status);
    echo json_encode($body, JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR);
    exit;
}
// Development only. Never expose this API on shared hosting before authentication.
if (PHP_SAPI !== 'cli-server' || getenv('TRAMSTATS_LOCAL_DEV') !== '1' ||
    !in_array($_SERVER['REMOTE_ADDR'] ?? '', ['127.0.0.1','::1'], true)) {
    respond(403, ['ok'=>false,'error'=>'Forbidden']);
}
if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'GET') {
    header('Allow: GET');
    respond(405,['ok'=>false,'error'=>'Method not allowed']);
}
$table = $_GET['table'] ?? '';
if (!is_string($table) || ($table !== 'health' && !isset(tramstats_tables()[$table]))) {
    respond(400,['ok'=>false,'error'=>'Unknown table']);
}
try {
    $db = tramstats_db();
    if ($table === 'health') {
        $db->query('SELECT 1')->fetchColumn();
        respond(200,['ok'=>true,'database'=>'connected']);
    }
    respond(200,['ok'=>true,'table'=>$table,'rows'=>tramstats_rows($db,$table)]);
} catch (Throwable $e) {
    error_log('TramStats backend: '.$e->getMessage());
    respond(500,['ok'=>false,'error'=>'Database or serialization error']);
}
