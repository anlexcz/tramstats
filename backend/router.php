<?php
declare(strict_types=1);
// Local development router; never use as a production web server.
if (!in_array(PHP_SAPI, ['cli-server', 'apache2handler'], true) || getenv('TRAMSTATS_LOCAL_DEV') !== '1' ||
    !in_array($_SERVER['REMOTE_ADDR'] ?? '', ['127.0.0.1','::1'], true)) {
    http_response_code(403); exit;
}
$root = dirname(__DIR__);
$path = parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH);
if (!is_string($path)) { http_response_code(400); exit; }
if (in_array($path, ['/tramstats/api/', '/tramstats/api', '/index.php'], true)) { require __DIR__.'/public/index.php'; return; }
if ($path === '/' || $path === '/tramstats') { header('Location: /tramstats/'); return; }
if (!str_starts_with($path, '/tramstats/')) { http_response_code(404); exit; }
$relative = rawurldecode(substr($path, strlen('/tramstats/')));
if ($relative === 'login/' || $relative === 'login') {
    header('Content-Type: text/html; charset=utf-8');header('Cache-Control: no-store');
    readfile(__DIR__.'/public/login.html');return;
}
require_once __DIR__.'/bootstrap.php';
require_once __DIR__.'/auth.php';
require_once __DIR__.'/public-policy.php';
header('Vary: Cookie');
$isAsset=str_starts_with($relative,'assets/');
$isPublicStyle=$isAsset && preg_match('~^assets/[A-Za-z0-9_-]+\.css$~D',$relative);
if(!$isPublicStyle){
    try {$db=tramstats_db();$user=session_user($db);}catch(Throwable $e){error_log($e->getMessage());http_response_code(503);exit;}
    if(!$user){
        if(!public_preview_enabled()){if($isAsset||str_starts_with($relative,'media/')){http_response_code(401);exit;}header('Location: /tramstats/login/');return;}
        // Public preview remains local and opt-in.
        $publicAsset=$isAsset&&preg_match('~^assets/(?!admin-|record-editor|shift-editor|shift-form|shift-photo-editor|photo-batch-upload|km-audit)[A-Za-z0-9_./-]+$~D',$relative);
        $publicMedia=preg_match('~^media/photos/([1-9][0-9]{0,19})/(web|thumb)$~D',$relative);
        if(!$publicAsset&&!$publicMedia&&!public_page_allowed($relative,public_cutoff())){http_response_code(404);exit;}
    }
}
if(preg_match('~^media/photos/([1-9][0-9]{0,19})/(orig|web|thumb)$~D',$relative,$m)){
    if(!photos_v2($db)){http_response_code(404);return;}
    if(!$user&&!public_media_allowed($m[1],$m[2],public_photo_ids($db,public_cutoff()))){http_response_code(404);return;}
    photo_media_serve($db,$m[1],$m[2]);return;
}
if(preg_match('~^media/photos/([a-f0-9]{32})/(original\.(jpg|png|webp)|web\.jpg|thumb\.jpg)$~D',$relative,$m)){
    if(photos_v2($db)){http_response_code(404);return;}
    require_once __DIR__.'/photo-upload.php';
    $file=photo_file($m[1],$m[2]);
    if(!is_file($file)){http_response_code(404);exit;}
    $types=['jpg'=>'image/jpeg','png'=>'image/png','webp'=>'image/webp'];
    header('Content-Type: '.$types[pathinfo($file,PATHINFO_EXTENSION)]);
    header('Cache-Control: private, no-store');header('X-Content-Type-Options: nosniff');
    readfile($file);return;
}
if(preg_match('~^smena/(nova|[0-9]{8}/upravit)/?$~D',$relative)){
    if(($user['role']??'')!=='admin'){http_response_code(403);exit;}
    header('Content-Type: text/html; charset=utf-8');header('Cache-Control: no-store');
    readfile(__DIR__.'/public/shift-form.html');return;
}
if(in_array($relative,['sprava/fotografie','sprava/fotografie/'],true)){
    if(($user['role']??'')!=='admin'){http_response_code(403);exit;}
    header('Content-Type: text/html; charset=utf-8');header('Cache-Control: no-store');
    readfile(__DIR__.'/public/photo-library.html');return;
}
$adminPages=['sprava/audit'=>'admin-audit','sprava/import'=>'admin-import','sprava/ciselniky'=>'admin-dictionaries','sprava/uzivatele'=>'admin-users','sprava/servis'=>'admin-service'];
$adminPage=$adminPages[rtrim($relative,'/')]??null;
if($adminPage!==null){
    if(($user['role']??'')!=='admin'){http_response_code(403);exit;}
    header('Content-Type: text/html; charset=utf-8');header('Cache-Control: no-store');
    readfile(__DIR__.'/public/'.$adminPage.'.html');return;
}
if(in_array($relative,['kalendar','kalendar/','sprava','sprava/'],true)){
    $admin=str_starts_with($relative,'sprava');
    if($admin&&($user['role']??'')!=='admin'){http_response_code(403);exit;}
    header('Content-Type: text/html; charset=utf-8');header('Cache-Control: no-store');
    readfile(__DIR__.'/public/'.($admin?'admin':'calendar').'.html');return;
}
if(preg_match('~^photo-review(?:/|$)~D',$relative)){http_response_code(404);exit;}
if ($relative === '' || $relative === 'index.html') { header('Location: /tramstats/smeny/'); return; }
if (preg_match('~^(smena/\d{8}|vuz/[A-Za-z0-9._-]+)/?$~D', $relative)) {
    $relative = '404.html';
} elseif (in_array($relative, ['smeny','vozy','statistiky'], true)) {
    $relative .= '/index.html';
} elseif (in_array($relative, ['smeny/','vozy/','statistiky/'], true)) {
    $relative .= 'index.html';
}
if (!preg_match('~^(index\.html|404\.html|(?:smeny|vozy|statistiky)/index\.html|assets/[A-Za-z0-9_./-]+)$~D', $relative) ||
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
    $source=preg_replace("~const CACHE_KEY='[^']+';~","const CACHE_KEY='tramstats-local-auth';",$source,1,$cacheCount);
    if($cacheCount!==1){http_response_code(500);exit;}
    $source=str_replace('let raw=!options.force?readCache():null;','let raw=null;',$source,$readCount);
    if($readCount!==1){http_response_code(500);exit;}
    $source=str_replace('writeCache(raw);','/* private data: no browser storage */',$source,$writeCount);
    if($writeCount!==1){http_response_code(500);exit;}
    echo $source;
    return;
}
if($relative==='assets/shared.js'){
    $source=file_get_contents($file);
    $source='window.TramStatsAccess='.json_encode(['public'=>!$user,'role'=>$user['role']??null,'cutoff'=>public_cutoff()],JSON_THROW_ON_ERROR).';'."\n".$source;
    $source=str_replace("['statistics','Statistiky','statistiky/']];","['calendar','Kalendář','kalendar/'],['statistics','Statistiky','statistiky/']".(($user['role']??'')==='admin'?",['admin','Správa','sprava/']":"")."];",$source);
    $source=str_replace("return /", "return location.pathname.includes('/kalendar/')?'calendar':location.pathname.includes('/sprava/')?'admin':/", $source);
    $source=str_replace("const pages=[","icons.calendar=icons.shifts;icons.admin=icons.overview;const pages=[",$source);
    $source=str_replace("Zdroj pravdy: Google Sheets · web je pouze pro čtení","Zdroj pravdy: MariaDB",$source);
    if($user)$source.="\n". "document.querySelector('header')?.insertAdjacentHTML('beforeend','<button id=\"ts-logout\" type=\"button\">Odhlásit</button>');document.getElementById('ts-logout')?.addEventListener('click',async()=>{const r=await fetch('/tramstats/api/?action=logout',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});if(r.ok){for(const key of Object.keys(sessionStorage))if(key.startsWith('tramstats-'))sessionStorage.removeItem(key);location.replace('/tramstats/login/');}});";
    if(($user['role']??'')==='admin'){
        $source.="\n". "if(document.body.matches('.page-overview,.page-shifts')){const head=document.querySelector('.page-head');if(head&&!head.querySelector('.add-shift')){const a=document.createElement('a');a.className='ui-control is-primary add-shift';a.href='/tramstats/smena/nova/';a.textContent='+ Přidat směnu';head.append(a);}}";
    }
    if(!$user)$source.="\n". "document.querySelector('header')?.insertAdjacentHTML('beforeend','<a id=\"ts-login-link\" class=\"ui-control\" href=\"/tramstats/login/\">Přihlásit se</a>');";
    if($user)$source.="\n". "(()=>{const clear=()=>{try{for(const key of Object.keys(sessionStorage))if(key.startsWith('tramstats-'))sessionStorage.removeItem(key);}catch{}};let busy=false;const verify=async()=>{if(busy)return;busy=true;try{const r=await fetch('/tramstats/api/?action=me',{cache:'no-store'});if(!r.ok||!(await r.json()).user){clear();location.replace('/tramstats/login/');}}catch{}finally{busy=false;}};window.addEventListener('pageshow',e=>{if(e.persisted)verify();});document.addEventListener('visibilitychange',()=>{if(!document.hidden)verify();});setInterval(()=>{if(!document.hidden)verify();},60000);})();";
    echo $source;return;
}
readfile($file);
