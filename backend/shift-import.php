<?php
declare(strict_types=1);
require_once __DIR__.'/shift-audit.php';
// Import shares editor validation, transaction, identity and photo reconciliation.
function import_keys(array $row,array $required,array $optional=[]): void {
    foreach($required as $k)if(!array_key_exists($k,$row))throw new InvalidArgumentException('Chybí pole '.$k);
    foreach(array_keys($row) as $k)if(!in_array($k,[...$required,...$optional],true))throw new InvalidArgumentException('Neznámé pole '.$k);
}
function import_scalar(mixed $v): ?string {
    if($v===null)return null;
    if(!is_string($v)&&!is_int($v))throw new InvalidArgumentException('Očekáván text nebo celé číslo.');
    return (string)$v;
}
function import_clock(mixed $v): string {
    $v=import_scalar($v);
    if($v===null||!preg_match('/^(?:[01][0-9]|2[0-3]):[0-5][0-9]$/D',$v))throw new InvalidArgumentException('Čas musí být HH:MM.');
    return $v.':00';
}
function import_course(array &$courses,string $code,bool $snack): void {
    if(array_key_exists($code,$courses)&&$courses[$code]!== (int)$snack)throw new InvalidArgumentException('Rozpor typu kurzu '.$code);
    $courses[$code]=(int)$snack;
}
function import_payload(array $input): array {
    import_keys($input,['version','shifts']);
    if($input['version']!==1)throw new InvalidArgumentException('Nepodporovaná verze.');
    $rows=editor_list($input['shifts']);if(!$rows||count($rows)>100)throw new InvalidArgumentException('Import vyžaduje 1–100 směn.');
    $result=[];
    foreach($rows as $s){
        import_keys($s,['date','depot','parts','breaks'],['ps','ss','split_seq','courses','note']);
        $date=record_value('date',$s['date'],true);
        if(isset($result[$date]))throw new InvalidArgumentException('Duplicitní datum '.$date);
        $header=['planned_shift'=>import_scalar($s['ps']??null),'shift_type'=>record_value('shift_type',$s['ss']??null,false),'depot'=>import_scalar($s['depot']),'split_seq'=>record_value('split_seq',$s['split_seq']??null,false)];if(array_key_exists('note',$s))$header['note']=import_scalar($s['note']);
        $parts=[];$courses=[];
        foreach(editor_list($s['parts']) as $p){
            import_keys($p,['course','lines','order','vehicles','from','to','km'],['source_part_no','is_snack','note']);
            foreach(['lines','vehicles'] as $k)if(!is_array($p[$k])||!array_is_list($p[$k]))throw new InvalidArgumentException('Neplatný seznam '.$k);
            if(count($p['vehicles'])>2||count($p['lines'])>20)throw new InvalidArgumentException('Příliš mnoho vozů nebo linek.');
            $vehicles=array_map('import_scalar',$p['vehicles']);$codes=array_map('import_scalar',$p['lines']);
            if(in_array(null,$vehicles,true)||in_array(null,$codes,true)||in_array('',$vehicles,true)||in_array('',$codes,true)||count(array_unique($vehicles))!==count($vehicles))throw new InvalidArgumentException('Neplatné vozy nebo linky.');
            $course=record_value('course',$p['course'],false);
            if(array_key_exists('is_snack',$p)){
                if(!is_bool($p['is_snack'])||$course===null)throw new InvalidArgumentException('is_snack vyžaduje kurz a boolean.');
                import_course($courses,$course,$p['is_snack']);
            }
            $km=$p['km']===null?null:import_scalar($p['km']);
            if($km==='')throw new InvalidArgumentException('Neznámé km zapisujte jako null.');
            $parsed=$km===null?['km'=>null,'lines'=>array_fill(0,count($codes),null)]:editor_km_parse($km,count($codes));
            if($km!==null&&str_contains($km,'+')&&count(explode('+',$km))!==count($codes))throw new InvalidArgumentException('Rozpad km musí odpovídat linkám.');
            $lines=[];foreach($codes as $i=>$code)$lines[]=['line'=>$code,'km'=>$parsed['lines'][$i]];
            $parts[]=['course'=>$course,'order_no'=>import_scalar($p['order']),'front_vehicle'=>$vehicles[0]??null,'rear_vehicle'=>$vehicles[1]??null,'vehicle_type'=>null,'start_time'=>import_clock($p['from']),'end_time'=>import_clock($p['to']),'start_day_offset'=>0,'km'=>$parsed['km'],'lines'=>$lines,'source_part_no'=>$p['source_part_no']??null];
            if(array_key_exists('note',$p))$parts[array_key_last($parts)]['note']=import_scalar($p['note']);
        }
        foreach(editor_list($s['courses']??[]) as $c){
            import_keys($c,['course','is_snack']);if(!is_bool($c['is_snack']))throw new InvalidArgumentException('is_snack musí být boolean.');
            import_course($courses,record_value('course',$c['course'],true),$c['is_snack']);
        }
        $breaks=[];foreach(editor_list($s['breaks']) as $b){
            import_keys($b,['from','to','from_place','to_place','note']);
            $breaks[]=['start_time'=>import_clock($b['from']),'end_time'=>import_clock($b['to']),'start_day_offset'=>0,'from_place'=>import_scalar($b['from_place']),'to_place'=>import_scalar($b['to_place']),'note'=>import_scalar($b['note'])];
        }
        $result[$date]=['date'=>$date,'shift'=>$header,'parts'=>$parts,'breaks'=>$breaks,'course_types'=>$courses,'ps_auto'=>!array_key_exists('ps',$s),'split_auto'=>!array_key_exists('split_seq',$s),'auto_evidence'=>true,'confirm_remove_parts'=>true];
    }
    ksort($result);return $result;
}
// Same classification thresholds as assets/shift-form.js.
function import_classify(array $parts): array {
    $day=0;$prev=null;$blocks=[];
    foreach($parts as $i=>$p){
        $clock=shift_interval([...$p,'start_day_offset'=>0])[0];
        if($prev!==null&&$clock<$prev)$day++;
        $prev=$clock;
        [$a,$b]=shift_interval([...$p,'start_day_offset'=>$day]);
        $last=count($blocks)-1;
        if($last>=0&&$a<$blocks[$last]['end'])throw new InvalidArgumentException('Překryv částí: určete SS ručně.');
        if($last>=0&&$a-$blocks[$last]['end']<7200)$blocks[$last]['end']=$b;
        else $blocks[]=['start'=>$a,'end'=>$b,'index'=>$i];
    }
    if(count($blocks)===2)return ['code'=>'Š','split'=>$blocks[1]['index']];
    if(count($blocks)!==1)throw new InvalidArgumentException('SS nelze určit automaticky. Uveďte ss.');
    $a=$blocks[0]['start'];$b=$blocks[0]['end'];$length=$b-$a;$mid=($a+$b)/2;
    $code=$b>=28*3600?'N':($length>=12*3600||($length>10*3600&&abs($mid-(14*3600+15*60))<=($length-10*3600)/2)?'CD':($a<10.5*3600&&$mid<14*3600?'R':'O'));
    return ['code'=>$code,'split'=>null];
}
function import_prepare(array $body,array $old): array {
    if(!array_key_exists('note',$body['shift']))$body['shift']['note']=$old['shift']['note']??null;
    if($body['ps_auto']??false)$body['shift']['planned_shift']=!empty($old['shift'])?($old['shift']['planned_shift']??null):($old['roster_code']??null);
    if($body['shift']['shift_type']===null){
        $classified=import_classify($body['parts']);
        $body['shift']['shift_type']=$classified['code'];
        if($body['split_auto']??false)$body['shift']['split_seq']=$classified['split'];
    }elseif($body['shift']['shift_type']==='Š'&&($body['split_auto']??false)){
        $classified=import_classify($body['parts']);
        if($classified['code']!=='Š')throw new InvalidArgumentException('Určete hranici šejdru.');
        $body['shift']['split_seq']=$classified['split'];
    }
    if($body['shift']['shift_type']==='Š'&&$body['shift']['split_seq']===null)throw new InvalidArgumentException('Chybí hranice šejdru.');
    unset($body['ps_auto'],$body['split_auto']);
    $existing=array_column($old['parts'],null,'part_no');$used=[];
    $oldLines=[];foreach($old['lines'] as $l)$oldLines[$l['part_no']][]=$l['line'];
    // Reserve explicitly mapped identities first so automatic matches cannot steal them.
    foreach($body['parts'] as &$p){
        if($p['source_part_no']===null)continue;
        $n=record_value('part_no',$p['source_part_no'],true);
        if(!isset($existing[$n])||isset($used[$n]))throw new InvalidArgumentException('Neplatná původní část.');
        $p['source_part_no']=$n;$used[$n]=true;
    }unset($p);
    foreach($body['parts'] as &$p){
        if($p['source_part_no']!==null)continue;
        $matches=[];
        foreach($existing as $n=>$o)if(!isset($used[$n])&&$o['start_time']===$p['start_time']&&$o['end_time']===$p['end_time']&&(string)$o['order_no']===(string)$p['order_no']&&($oldLines[$n]??[])===array_column($p['lines'],'line'))$matches[]=$n;
        if(count($matches)>1)throw new InvalidArgumentException('Nejednoznačná identita části. Použijte source_part_no.');
        $n=$matches[0]??null;$p['source_part_no']=$n;if($n!==null)$used[$n]=true;
    }unset($p);
    foreach([...$old['tags'],...$old['part_photos']] as $link)if(!isset($used[$link['part_no']]))throw new InvalidArgumentException('Část '.$link['part_no'].' má fotografie nebo štítky. Určete source_part_no odpovídající části.');
    $types=array_column($old['courses'],'is_snack','course');
    $courses=$body['course_types'];unset($body['course_types']);
    foreach($body['parts'] as &$p){
        if($p['source_part_no']!==null){
            $o=$existing[$p['source_part_no']];
            if($o['front_vehicle']===$p['front_vehicle']&&$o['rear_vehicle']===$p['rear_vehicle'])$p['vehicle_type']=$o['vehicle_type'];
        }
        if(!array_key_exists('note',$p))$p['note']=$existing[$p['source_part_no']]['note']??null;
        if($p['course']!==null&&!array_key_exists($p['course'],$courses)){
            if(!array_key_exists($p['course'],$types))throw new InvalidArgumentException('Určete is_snack pro nový kurz '.$p['course']);
            $courses[$p['course']]=(int)$types[$p['course']];
        }
    }unset($p);
    $body['courses']=[];foreach($courses as $code=>$snack)$body['courses'][]=['course'=>(string)$code,'is_snack'=>$snack];
    $body['revision']=$old['revision'];return $body;
}
function import_projection(array $snapshot): array {
    $fields=static function(array $row,array $keys): array {$out=[];foreach($keys as $k)$out[$k]=isset($row[$k])?(string)$row[$k]:null;return $out;};
    $map=static fn(array $rows,array $keys)=>array_map(static fn($r)=>$fields($r,$keys),$rows);
    return ['shift'=>$snapshot['shift']===null?null:$fields($snapshot['shift'],['planned_shift','shift_type','depot','split_seq','note']),
        'parts'=>$map($snapshot['parts'],['part_no','course','order_no','vehicle_type','front_vehicle','rear_vehicle','start_time','end_time','start_day_offset','km','note']),
        'lines'=>$map($snapshot['lines'],['part_no','seq','line','km']),
        'breaks'=>$map($snapshot['breaks'],['break_no','start_time','end_time','start_day_offset','from_place','to_place','note']),
        'courses'=>$map($snapshot['courses'],['course','is_snack'])];
}
function import_links(array $snapshot): array {
    return ['ids'=>array_column($snapshot['parts'],'id','part_no'),'tags'=>$snapshot['tags'],'part_photos'=>$snapshot['part_photos'],'photos'=>$snapshot['photos']];
}
function import_check_dictionaries(PDO $db,array $body): void {
    $checks=[['shift_types','code',$body['shift']['shift_type']],['shift_types','code',$body['shift']['planned_shift']],['depots','code',$body['shift']['depot']]];
    foreach($body['parts'] as $p){
        foreach(['front_vehicle','rear_vehicle'] as $k)$checks[]=['vehicles','id',$p[$k]];
        foreach($p['lines'] as $l)$checks[]=['lines','code',$l['line']];
    }
    foreach($checks as [$table,$column,$value]){
        if($value===null)continue;
        $q=$db->prepare("SELECT 1 FROM `$table` WHERE `$column`=?");$q->execute([$value]);
        if(!$q->fetchColumn()){
            if($table==='shift_types'&&$value===$body['shift']['planned_shift']&&$value!==$body['shift']['shift_type']){
                $q=$db->prepare('SELECT 1 FROM roster_days WHERE roster_code=? LIMIT 1');$q->execute([$value]);
                if($q->fetchColumn()||$value==='MD')continue;
            }
            throw new InvalidArgumentException('Neznámý údaj v číselníku '.$table.': '.$value);
        }
    }
}
function shift_import_action(PDO $db,array $user,string $action,array $request): void {
    $date=null;
    try{
        $payload=$request['payload']??null;if(!is_array($payload))throw new InvalidArgumentException('Chybí payload.');
        $rows=import_payload($payload);$commit=$action==='shift_import_commit';
        $db->beginTransaction();$old=[];$prepared=[];$revisions=[];
        foreach($rows as $date=>$body){$old[$date]=editor_snapshot($db,$date,true);$revisions[$date]=$old[$date]['revision'];$prepared[$date]=import_prepare($body,$old[$date]);import_check_dictionaries($db,$prepared[$date]);}
        $token=hash('sha256',json_encode([$payload,$revisions],JSON_THROW_ON_ERROR));
        if($commit&&(!is_string($request['token']??null)||!hash_equals($token,$request['token'])))throw new RuntimeException('Náhled již není aktuální.');
        $results=[];
        foreach($prepared as $date=>$body){
            $db->exec('SAVEPOINT import_one');
            $before=import_projection($old[$date]);$result=editor_apply($db,$user,$body);$after=import_projection($result['editor']);
            $same=$before===$after&&import_links($old[$date])===import_links($result['editor']);
            if($same)$db->exec('ROLLBACK TO SAVEPOINT import_one');
            $db->exec('RELEASE SAVEPOINT import_one');
            $results[]=['date'=>$date,'operation'=>$same?'unchanged':($old[$date]['shift']?'update':'insert'),'before'=>$before,'after'=>$after,'warnings'=>$result['audit']['warnings']??[],'issues'=>[]];
        }
        foreach($results as &$r){
            $overview=evidence_overview($db,$r['date']);
            $r['issues']=$overview['rows'][0]['issues']??[];
        }unset($r);
        if($commit)$db->commit();else $db->rollBack();
        respond(200,['ok'=>true,'committed'=>$commit,'token'=>$token,'rows'=>$results]);
    }catch(Throwable $e){
        if($db->inTransaction())$db->rollBack();
        if($e instanceof InvalidArgumentException)respond(400,['ok'=>false,'date'=>$date,'error'=>$e->getMessage()]);
        if($e instanceof RuntimeException&&!($e instanceof PDOException))respond(409,['ok'=>false,'date'=>$date,'error'=>$e->getMessage()]);
        error_log('Shift import: '.$e->getMessage());respond(409,['ok'=>false,'date'=>$date,'error'=>'Import selhal. Žádné změny nebyly uloženy. Zkontrolujte číselníky a PHP error log.']);
    }
}
