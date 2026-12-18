<?php
declare(strict_types=1);
// Copy to www/subdom/tramstats/index.php (or www/domains/tramstats.anlex.cz/index.php).
ini_set('display_errors','0');
$private=dirname(__DIR__,3).'/tramstats-private';
$configFile=$private.'/config.php';
if(!is_file($configFile)){http_response_code(503);exit('TramStats: configuration unavailable');}
$config=require $configFile;
if(!is_array($config)||($config['TRAMSTATS_HOST']??null)!=='tramstats.anlex.cz'){http_response_code(503);exit('TramStats: configuration invalid');}
if(strtolower((string)($_SERVER['HTTP_HOST']??''))!==$config['TRAMSTATS_HOST']){http_response_code(404);exit;}
if(($config['TRAMSTATS_ENABLED']??null)!=='1'){http_response_code(503);header('Cache-Control: no-store');exit('TramStats: probíhá příprava nasazení.');}
if(!in_array(strtolower((string)($_SERVER['HTTPS']??'')),['on','1'],true)){
    if(!in_array($_SERVER['REQUEST_METHOD']??'',['GET','HEAD'],true)){http_response_code(403);exit;}
    $uri=(string)($_SERVER['REQUEST_URI']??'/');
    if($uri===''||$uri[0]!=='/'||preg_match('/[\r\n]/',$uri))$uri='/';
    header('Location: https://'.$config['TRAMSTATS_HOST'].$uri,true,302);exit;
}
define('TRAMSTATS_PRODUCTION_CONFIG',$config);
require $private.'/app/backend/router.php';
