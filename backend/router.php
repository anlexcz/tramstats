<?php
declare(strict_types=1);
// Local development router; never use as a production web server.
if (PHP_SAPI !== 'cli-server' || getenv('TRAMSTATS_LOCAL_DEV') !== '1' ||
    !in_array($_SERVER['REMOTE_ADDR'] ?? '', ['127.0.0.1','::1'], true)) {
    http_response_code(403); exit;
}
$root = dirname(__DIR__);
$path = parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH);
if (!is_string($path)) { http_response_code(400); exit; }
if ($path === '/tramstats/api/') { require __DIR__.'/public/index.php'; return; }
if ($path === '/') { header('Location: /tramstats/'); return; }
if (!str_starts_with($path, '/tramstats/')) { http_response_code(404); exit; }
$relative = rawurldecode(substr($path, strlen('/tramstats/')));
if ($relative === '') { $relative = 'index.html'; }
if (preg_match('~^(smena/\d{8}|vuz/[A-Za-z0-9._-]+)/?$~D', $relative)) {
    $relative = '404.html';
} elseif (in_array($relative, ['smeny','vozy','statistiky','photo-review'], true)) {
    $relative .= '/index.html';
} elseif (in_array($relative, ['smeny/','vozy/','statistiky/','photo-review/'], true)) {
    $relative .= 'index.html';
}
if (!preg_match('~^(index\.html|404\.html|(?:smeny|vozy|statistiky|photo-review)/index\.html|assets/[A-Za-z0-9_./-]+)$~D', $relative) ||
    preg_match('~(?:^|/)\.\.?(/|$)~', $relative)) { http_response_code(404); exit; }
$file = realpath($root.'/'.$relative);
if ($file === false || !is_file($file) || !str_starts_with($file, $root.DIRECTORY_SEPARATOR)) {
    http_response_code(404); exit;
}
$types = ['html'=>'text/html; charset=utf-8','js'=>'application/javascript; charset=utf-8','css'=>'text/css; charset=utf-8','svg'=>'image/svg+xml','png'=>'image/png','jpg'=>'image/jpeg','jpeg'=>'image/jpeg','webp'=>'image/webp','ico'=>'image/x-icon','woff2'=>'font/woff2'];
$ext = strtolower(pathinfo($file, PATHINFO_EXTENSION));
if (!isset($types[$ext])) { http_response_code(404); exit; }
header('Content-Type: '.$types[$ext]);
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');
if ($ext === 'js' && $relative === 'assets/data.js') {
    $source = file_get_contents($file);
    $source = preg_replace_callback("~const API_URL='[^']+';~", static fn()=> "const API_URL='/tramstats/api/';", $source, 1, $count);
    if ($count !== 1) { http_response_code(500); exit; }
    echo $source;
    return;
}
readfile($file);
