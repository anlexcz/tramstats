<?php
declare(strict_types=1);
// Only the dedicated hosting entry point loads this private configuration.
function tramstats_production(): bool {return defined('TRAMSTATS_PRODUCTION_CONFIG');}
function tramstats_setting(string $name): string|false {
    if(!tramstats_production())return getenv($name);
    $value=TRAMSTATS_PRODUCTION_CONFIG[$name]??false;
    return is_string($value)?$value:false;
}
function tramstats_base_path(): string {return tramstats_production()?'/':'/tramstats/';}
function tramstats_url(string $path=''): string {return tramstats_base_path().ltrim($path,'/');}
function tramstats_https(): bool {
    return in_array(strtolower((string)($_SERVER['HTTPS']??'')),['on','1'],true);
}
function tramstats_http_allowed(): bool {
    if(tramstats_production()){
        return in_array(PHP_SAPI,['apache2handler','cgi-fcgi','fpm-fcgi','litespeed'],true)
            && tramstats_setting('TRAMSTATS_ENABLED')==='1'
            && tramstats_https()
            && strtolower((string)($_SERVER['HTTP_HOST']??''))===tramstats_setting('TRAMSTATS_HOST');
    }
    return in_array(PHP_SAPI,['cli-server','apache2handler'],true)
        && getenv('TRAMSTATS_LOCAL_DEV')==='1'
        && in_array($_SERVER['REMOTE_ADDR']??'',['127.0.0.1','::1'],true);
}
function tramstats_rebase(string $source): string {
    return tramstats_production()?str_replace('/tramstats/','/',$source):$source;
}
function tramstats_output_template(string $file): void {
    $html=strtolower(pathinfo($file,PATHINFO_EXTENSION))==='html';
    if(!$html&&!tramstats_production()){readfile($file);return;}
    $source=file_get_contents($file);
    if($source===false){http_response_code(500);return;}
    $source=tramstats_rebase($source);
    if($html){
        $icon='<link rel="icon" type="image/webp" href="'.tramstats_url('assets/favicon.webp').'">';
        $source=str_ireplace('</head>',$icon.'</head>',$source);
    }
    echo $source;
}
