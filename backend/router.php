<?php
declare(strict_types=1);
require_once __DIR__.'/runtime.php';
if (!tramstats_http_allowed()) {
    http_response_code(403); exit;
}
$root = dirname(__DIR__);
$path = parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH);
if (!is_string($path)) { http_response_code(400); exit; }
$base=tramstats_base_path();
if (in_array($path, [tramstats_url('api/'),tramstats_url('api')], true) || (!tramstats_production()&&$path==='/index.php')) { require __DIR__.'/public/index.php'; return; }
if (!tramstats_production()&&($path==='/'||$path===rtrim($base,'/'))) { header('Location: '.$base); return; }
if (!str_starts_with($path,$base)) { http_response_code(404); exit; }
$relative=rawurldecode(substr($path,strlen($base)));
if(str_contains($relative,"\0")){http_response_code(400);exit;}
if ($relative === 'login/' || $relative === 'login') {
    header('Content-Type: text/html; charset=utf-8');header('Cache-Control: no-store');
    tramstats_output_template(__DIR__.'/public/login.html');return;
}
require_once __DIR__.'/bootstrap.php';
require_once __DIR__.'/auth.php';
require_once __DIR__.'/public-policy.php';
header('Vary: Cookie, Accept-Encoding');
$isAsset=str_starts_with($relative,'assets/');
$isPublicStatic=in_array($relative,['assets/favicon.webp','assets/return-route.js'],true)||($isAsset&&preg_match('~^assets/[A-Za-z0-9_-]+\.css$~D',$relative));
if(!$isPublicStatic){
    try {$db=tramstats_db();$user=session_user($db);}catch(Throwable $e){error_log($e->getMessage());http_response_code(503);exit;}
    if(!$user){
        if(!public_preview_enabled()){if($isAsset||str_starts_with($relative,'media/')){http_response_code(401);exit;}header('Location: '.tramstats_url('login/'));return;}
        // Public visibility remains explicitly opt-in.
        $publicAsset=$isAsset&&preg_match('~^assets/(?!admin-|record-editor|shift-editor|shift-form|shift-photo-editor|photo-batch-upload|km-audit)[A-Za-z0-9_./-]+$~D',$relative);
        $publicMedia=preg_match('~^media/photos/([1-9][0-9]{0,19})/(web|thumb)$~D',$relative);
        if(!$publicAsset&&!$publicMedia){
            $now=public_now();
            $dates=preg_match('~^smena/[0-9]{8}/?$~D',$relative)?public_visible_dates($db,$now):[];
            if(!public_page_allowed($relative,$now->format('Y-m-d'),$dates)){http_response_code(404);exit;}
        }
    }
}
if(preg_match('~^media/photos/([1-9][0-9]{0,19})/(orig|web|thumb)$~D',$relative,$m)){
    if(!photos_v2($db)){http_response_code(404);return;}
    if(!$user&&!public_media_allowed($m[1],$m[2],public_photo_ids($db,public_now()))){http_response_code(404);return;}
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
    tramstats_output_template(__DIR__.'/public/shift-form.html');return;
}
if(in_array($relative,['sprava/fotografie','sprava/fotografie/'],true)){
    if(($user['role']??'')!=='admin'){http_response_code(403);exit;}
    header('Content-Type: text/html; charset=utf-8');header('Cache-Control: no-store');
    tramstats_output_template(__DIR__.'/public/photo-library.html');return;
}
$adminPages=['sprava/audit'=>'admin-audit','sprava/import'=>'admin-import','sprava/ciselniky'=>'admin-dictionaries','sprava/uzivatele'=>'admin-users'];
$adminPage=$adminPages[rtrim($relative,'/')]??null;
if($adminPage!==null){
    if(($user['role']??'')!=='admin'){http_response_code(403);exit;}
    header('Content-Type: text/html; charset=utf-8');header('Cache-Control: no-store');
    tramstats_output_template(__DIR__.'/public/'.$adminPage.'.html');return;
}
if(in_array($relative,['kalendar','kalendar/','sprava','sprava/'],true)){
    $admin=str_starts_with($relative,'sprava');
    if($admin&&($user['role']??'')!=='admin'){http_response_code(403);exit;}
    header('Content-Type: text/html; charset=utf-8');header('Cache-Control: no-store');
    tramstats_output_template(__DIR__.'/public/'.($admin?'admin':'calendar').'.html');return;
}
if(preg_match('~^photo-review(?:/|$)~D',$relative)){http_response_code(404);exit;}
if ($relative === '' || $relative === 'index.html' || (tramstats_production()&&$relative==='index.php')) { header('Location: '.tramstats_url('smeny/')); return; }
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
// shared.js embeds per-session data; only unchanged static assets may be cached.
if($isAsset&&$relative!=='assets/shared.js'&&in_array($ext,['css','js'],true)){
    header('Cache-Control: private, max-age=3600, must-revalidate');
}else header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');
if($isAsset&&in_array($ext,['css','js'],true)&&function_exists('ob_gzhandler')&&!filter_var(ini_get('zlib.output_compression'),FILTER_VALIDATE_BOOLEAN))ob_start('ob_gzhandler');
if($relative==='assets/shared.js'){
    $source=file_get_contents($file);

    $source=str_replace("['statistics','Statistiky','statistiky/']];","['calendar','Kalendář','kalendar/'],['statistics','Statistiky','statistiky/']".(($user['role']??'')==='admin'?",['admin','Správa','sprava/']":($user?",['circulations','Vozáky','https://vozaky.anlex.cz/']":""))."];",$source);
    $source=str_replace("return /", "return location.pathname.includes('/kalendar/')?'calendar':location.pathname.includes('/sprava/')?'admin':/", $source);
    $source=str_replace("const pages=[","icons.calendar=icons.shifts;icons.admin=icons.overview;icons.circulations='<rect x=\"4\" y=\"3\" width=\"16\" height=\"18\"/><path d=\"M4 9h16M4 15h16M10 3v18\"/>';const pages=[",$source);
    $source=str_replace("Zdroj pravdy: Google Sheets · web je pouze pro čtení","Zdroj pravdy: MariaDB",$source);
    $source="\n".file_get_contents($root.'/assets/return-route.js')."\n".$source;
    if($user)$source.="\n".file_get_contents($root.'/assets/account-menu.js');
    if(($user['role']??'')==='admin'){
        $source.="\n". "if(document.body.matches('.page-overview,.page-shifts')){const head=document.querySelector('.page-head');if(head&&!head.querySelector('.add-shift')){const a=document.createElement('a');a.className='ui-control is-primary add-shift';a.href='/tramstats/smena/nova/';a.textContent='+ Přidat směnu';head.append(a);}}";
    }
    if(!$user)$source.="\n". "document.querySelector('header')?.insertAdjacentHTML('beforeend','<a id=\"ts-login-link\" class=\"ui-control\" href=\"/tramstats/login/\">Přihlásit se</a>');const loginLink=document.getElementById('ts-login-link');if(loginLink)loginLink.href='/tramstats/login/?return='+encodeURIComponent(window.TramStatsReturn.publicReturn(location.href,location.origin,window.TramStatsAccess.cutoff));";
    if($user)$source.="\n". "(()=>{const clear=()=>{try{for(const key of Object.keys(sessionStorage))if(key.startsWith('tramstats-'))sessionStorage.removeItem(key);}catch{}};let busy=false;const verify=async()=>{if(busy)return;busy=true;try{const r=await fetch('/tramstats/api/?action=me',{cache:'no-store'});if(!r.ok||!(await r.json()).user){clear();location.replace(window.TramStatsAccess.publicPreview?window.TramStatsReturn.publicReturn(location.href,location.origin,window.TramStatsAccess.cutoff):'/tramstats/login/');}}catch{}finally{busy=false;}};window.addEventListener('pageshow',e=>{if(e.persisted){document.documentElement.style.visibility='hidden';location.reload();}});window.addEventListener('pagehide',()=>{document.documentElement.style.visibility='hidden';});document.addEventListener('visibilitychange',()=>{if(!document.hidden)verify();});setInterval(()=>{if(!document.hidden)verify();},60000);})();";
    if(!$user)$source.="\n". "(()=>{try{if(sessionStorage.getItem('tramstats-logout-notice')!=='1')return;sessionStorage.removeItem('tramstats-logout-notice');const n=document.createElement('p');n.className='status-message';n.setAttribute('role','status');n.textContent='Byli jste odhlášeni.';document.querySelector('main')?.prepend(n);setTimeout(()=>n.remove(),5000);}catch{}})();";
    $source=tramstats_rebase($source);
    $source='window.TramStatsAccess='.json_encode(['public'=>!$user,'role'=>$user['role']??null,'username'=>$user['username']??null,'cutoff'=>public_cutoff(),'publicPreview'=>public_preview_enabled()],JSON_THROW_ON_ERROR|JSON_HEX_TAG|JSON_HEX_AMP|JSON_HEX_APOS|JSON_HEX_QUOT).';'."\n".$source;
    echo $source;return;
}
if(in_array($ext,['html','js'],true))tramstats_output_template($file);
else readfile($file);
