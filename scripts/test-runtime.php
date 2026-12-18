<?php
declare(strict_types=1);
if(PHP_SAPI!=='cli')exit(1);
$prod=($argv[1]??'')==='production';
if($prod)define('TRAMSTATS_PRODUCTION_CONFIG',['TRAMSTATS_HOST'=>'tramstats.anlex.cz','TRAMSTATS_ENABLED'=>'1']);
require dirname(__DIR__).'/backend/runtime.php';
function check(bool $ok,string $label): void {if(!$ok){fwrite(STDERR,"FAIL $label\n");exit(1);}echo "PASS $label\n";}
$base=$prod?'/':'/tramstats/';
check(tramstats_base_path()===$base,'base path');
check(tramstats_url('api/')===$base.'api/','API URL');
check(tramstats_url('media/photos/12/thumb')===$base.'media/photos/12/thumb','media URL');
check(tramstats_rebase('<base href="/tramstats/"><script>fetch("/tramstats/api/")</script>')==='<base href="'.$base.'"><script>fetch("'.$base.'api/")</script>','HTML and JS paths');
check(!tramstats_http_allowed(),'CLI does not allow HTTP actions');
$_SERVER['HTTPS']='on';check(tramstats_https(),'HTTPS detection');
$_SERVER['HTTPS']='off';check(!tramstats_https(),'HTTP detection');
ob_start();tramstats_output_template(dirname(__DIR__).'/backend/public/login.html');$page=ob_get_clean();
check(str_contains($page,'<link rel="icon" type="image/webp" href="'.$base.'assets/favicon.webp">'),'favicon on login page');
check(is_file(dirname(__DIR__).'/assets/favicon.webp'),'favicon file exists');
