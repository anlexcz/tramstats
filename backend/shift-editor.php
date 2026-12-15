<?php
declare(strict_types=1);
require_once __DIR__.'/shift-km.php';
require_once __DIR__.'/photos.php';
require_once __DIR__.'/dictionaries.php';
// Whole-shift editor. Existing part numbers are source identities for this save.
function editor_snapshot(PDO $db,string $date,bool $lock=false): array {
    $spec=['shift'=>['shifts','date','date'],
        'parts'=>['shift_parts','shift_date','part_no'],'lines'=>['shift_part_lines','shift_date','part_no,seq'],
        'breaks'=>['breaks','shift_date','break_no'],'tags'=>['shift_part_tags','shift_date','part_no,tag_id'],
        'part_photos'=>['shift_part_photos','shift_date','part_no,photo_id'],
        'photos'=>['shift_photos','shift_date','photo_id'],'courses'=>['shift_courses','shift_date','course']];
    $out=[];
    if(photos_v2($db))unset($spec['part_photos']);
    foreach($spec as $key=>[$table,$column,$order]){
        $q=$db->prepare("SELECT * FROM `$table` WHERE `$column`=? ORDER BY $order".($lock?' FOR UPDATE':''));
        $q->execute([$date]);$rows=$q->fetchAll(PDO::FETCH_ASSOC);
        $out[$key]=in_array($key,['shift','plan'],true)?($rows[0]??null):$rows;
    }
    if(photos_v2($db))$out['part_photos']=photos_part_snapshot($db,$date,$lock);
    $q=$db->prepare('SELECT d.roster_code FROM rosters r JOIN roster_days d ON d.roster_id=r.id AND d.day_no=MOD(MOD(DATEDIFF(?,r.anchor_date),r.cycle_length)+r.cycle_length,r.cycle_length)+1 WHERE r.valid_from<=? AND (r.valid_to IS NULL OR r.valid_to>=?) ORDER BY r.valid_from DESC LIMIT 1');
    $q->execute([$date,$date,$date]);$out['roster_code']=$q->fetchColumn()?:null;
    $out['revision']=hash('sha256',json_encode($out,JSON_THROW_ON_ERROR));
    return $out;
}
function editor_fields(array $row,array $fields,array $required=[]): array {
    $out=[];
    foreach($fields as $f)$out[$f]=record_value($f,$row[$f]??null,in_array($f,$required,true));
    return $out;
}
function editor_insert(PDO $db,string $table,array $row): void {
    // All callers use fixed server-side table and column lists.
    $cols=implode(',',array_map(static fn($k)=>"`$k`",array_keys($row)));
    $q=$db->prepare("INSERT INTO `$table` ($cols) VALUES (".implode(',',array_fill(0,count($row),'?')).")");
    $q->execute(array_values($row));
}
function editor_list(mixed $v): array {
    if(!is_array($v)||!array_is_list($v)||count($v)>500)throw new InvalidArgumentException('Invalid list');
    foreach($v as $r)if(!is_array($r))throw new InvalidArgumentException('Invalid row');
    return $v;
}
function editor_apply(PDO $db,array $user,array $body): array {
    if(!$db->inTransaction())throw new LogicException('Transaction required');
        $date=record_value('date',$body['date']??null,true);
        $header=$body['shift']??null;
        if(!is_array($header))throw new InvalidArgumentException('Missing shift');
        $parts=editor_list($body['parts']??null);
        $breaks=editor_list($body['breaks']??null);
        $old=editor_snapshot($db,$date,true);
        if(!is_string($body['revision']??null)||!hash_equals($old['revision'],$body['revision'])){
            throw new RuntimeException('Směna byla změněna. Načtěte ji znovu.');
        }
        $auto=($body['auto_evidence']??false)===true;
        if($auto){$header['completion_status']=$old['shift']['completion_status']??'unreviewed';$header['closure_reason']=$old['shift']['closure_reason']??null;}
        if(!array_key_exists('planned_shift',$header))$header['planned_shift']=$old['shift']['planned_shift']??($old['shift']?null:$old['roster_code']);
        $h=editor_fields($header,['shift_type','planned_shift','depot','split_seq','note','completion_status','closure_reason'],['shift_type','completion_status']);
        if(dictionary_ready($db)){
            dictionary_shift_allowed($db,$h['planned_shift'],'ps',$old['shift']['planned_shift']??null);
            dictionary_shift_allowed($db,$h['shift_type'],'ss',$old['shift']['shift_type']??null);
        }else{
            // Preserve compatibility before the F3 migration; 009 removes implicit dictionary creation.
            $ps=$h['planned_shift'];
            if($ps!==null){
                $q=$db->prepare('SELECT 1 FROM shift_types WHERE code=?');$q->execute([$ps]);
                if(!$q->fetchColumn()){
                    $q=$db->prepare('SELECT 1 FROM roster_days WHERE roster_code=? LIMIT 1');$q->execute([$ps]);
                    if(!$q->fetchColumn()&&$ps!=='MD')throw new InvalidArgumentException('Neznámý kód PS.');
                    $q=$db->prepare('INSERT INTO shift_types(code,name) VALUES (?,?) ON DUPLICATE KEY UPDATE code=VALUES(code)');$q->execute([$ps,$ps==='MD'?'Manipulační den':$ps]);
                }
            }
        }
        if($h['split_seq']!==null&&((int)$h['split_seq']>=count($parts)||$h['shift_type']!=='Š'))throw new InvalidArgumentException('Invalid split');
        $h['closed_at']=$h['completion_status']==='complete'?($old['shift']['closed_at']??gmdate('Y-m-d H:i:s')):null;
        if($old['shift']){
            $set=implode(',',array_map(static fn($k)=>"`$k`=?",array_keys($h)));
            $q=$db->prepare("UPDATE shifts SET $set WHERE date=?");$q->execute([...array_values($h),$date]);
        }else editor_insert($db,'shifts',['date'=>$date,...$h]);
        if(array_key_exists('courses',$body)){
            $courses=editor_list($body['courses']);
            $q=$db->prepare('DELETE FROM shift_courses WHERE shift_date=?');$q->execute([$date]);
            foreach($courses as $c)editor_insert($db,'shift_courses',['shift_date'=>$date,...editor_fields($c,['course','is_snack'],['course','is_snack'])]);
        }
        $existing=array_column($old['parts'],null,'part_no');$used=[];$normalized=[];
        $previousStart=null;$day=0;$ranges=[];
        foreach($parts as $i=>$p){
            $source=record_value('part_no',$p['source_part_no']??null,false);
            if($source!==null){
                $source=(int)$source;
                if(!isset($existing[$source])||isset($used[$source]))throw new InvalidArgumentException('Invalid or duplicate source part');
                $used[$source]=true;
            }
            $v=editor_fields($p,['course','order_no','vehicle_type','front_vehicle','rear_vehicle','start_time','end_time','start_day_offset','km','note'],['start_time','end_time','start_day_offset']);
            if($auto){
                $clock=shift_interval([...$v,'start_day_offset'=>0])[0];
                if($previousStart!==null&&$clock<$previousStart)$day++;
                $previousStart=$clock;
                $original=$source!==null?$existing[$source]:null;
                // Preserve documented offsets for unchanged historical intervals.
                if($original&&substr($original['start_time'],0,5)===substr($v['start_time'],0,5)&&$original['start_day_offset']>$day)$day=(int)$original['start_day_offset'];
                $v['start_day_offset']=$day;
                $ranges[]=shift_interval($v);
                if($v['front_vehicle']||$v['rear_vehicle']){
                    $q=$db->prepare('SELECT family,type FROM vehicles WHERE id=?');$families=[];
                    foreach(array_filter([$v['front_vehicle'],$v['rear_vehicle']]) as $id){$q->execute([$id]);$vehicle=$q->fetch();if(!$vehicle)throw new InvalidArgumentException('Neznámý vůz '.$id);$families[]=$vehicle['family']?:$vehicle['type'];}
                    if(count(array_unique($families))!==1)throw new InvalidArgumentException('Rozdílné typy vozů.');
                    if(!$original||$original['front_vehicle']!==$v['front_vehicle']||$original['rear_vehicle']!==$v['rear_vehicle']||!$v['vehicle_type'])$v['vehicle_type']=$families[0];
                }
            }
            $rows=editor_list($p['lines']??null);$lines=[];
            foreach($rows as $j=>$l)$lines[]=['seq'=>$j+1,...editor_fields($l,['line','km'],['line'])];
            if(array_key_exists('km_expression',$p)){
                if(!is_string($p['km_expression']))throw new InvalidArgumentException('Neplatné kilometry.');
                $parsed=editor_km_parse($p['km_expression'],count($lines));
                $v['km']=$parsed['km'];
                foreach($lines as $j=>&$line)$line['km']=$parsed['lines'][$j];
                unset($line);
            }
            $normalized[]=['source'=>$source,'part'=>['shift_date'=>$date,'part_no'=>$i+1,...$v],'lines'=>$lines,'tags'=>array_key_exists('tags',$p)?editor_list($p['tags']):null,'photos'=>array_key_exists('photos',$p)?editor_list($p['photos']):null];
        }
        $removed=array_diff_key($existing,$used);
        if($removed&&($body['confirm_remove_parts']??false)!==true)throw new InvalidArgumentException('Confirm removal of existing parts');
        $photoV2=photos_v2($db);
        if($photoV2)foreach($old['part_photos'] as $link)if(isset($removed[$link['part_no']]))photos_disable_auto($db,$link['photo_id']);
        // Restore dependent links by source identity, never by the new ordinal.
        $q=$db->prepare('DELETE FROM shift_parts WHERE shift_date=?');$q->execute([$date]);
        foreach($normalized as $entry){
            $p=$entry['part'];
            // Preserve the server-owned identity across the transactional rebuild.
            // Older schemas remain usable until migration 003 is applied.
            if($entry['source']!==null&&isset($existing[$entry['source']]['id']))$p['id']=$existing[$entry['source']]['id'];
            editor_insert($db,'shift_parts',$p);
            $partId=$photoV2?(string)($p['id']??$db->lastInsertId()):null;
            $key=['shift_date'=>$date,'part_no'=>$p['part_no']];
            foreach($entry['lines'] as $l)editor_insert($db,'shift_part_lines',[...$key,...$l]);
            if($entry['tags']!==null){
                foreach($entry['tags'] as $t){
                    $id=record_value('tag_id',$t['tag_id']??null,true);
                    if(!ctype_digit($id))throw new InvalidArgumentException('Invalid tag');
                    editor_insert($db,'shift_part_tags',[...$key,'tag_id'=>$id]);
                }
            }elseif($entry['source']!==null){
                foreach($old['tags'] as $t)if((int)$t['part_no']===$entry['source'])editor_insert($db,'shift_part_tags',[...$key,'tag_id'=>$t['tag_id']]);
            }
            if($photoV2){
                $previous=$entry['source']===null?[]:array_values(array_filter($old['part_photos'],static fn($l)=>(int)$l['part_no']===$entry['source']));
                photos_restore_part($db,$partId,$previous,$entry['photos']);
            }elseif($entry['photos']!==null){
                foreach($entry['photos'] as $t)editor_insert($db,'shift_part_photos',[...$key,'photo_id'=>record_value('photo_id',$t['photo_id']??null,true)]);
            }elseif($entry['source']!==null){
                foreach($old['part_photos'] as $t)if((int)$t['part_no']===$entry['source'])editor_insert($db,'shift_part_photos',[...$key,'photo_id'=>$t['photo_id']]);
            }
        }
        $q=$db->prepare('DELETE FROM breaks WHERE shift_date=?');$q->execute([$date]);
        $previousBP=null;
        foreach($breaks as $i=>$b){
            $v=editor_fields($b,['start_time','end_time','start_day_offset','from_place','to_place','note'],['start_time','end_time','start_day_offset']);
            if($auto&&$ranges){
                $first=min(array_column($ranges,0));$last=max(array_column($ranges,1));$candidates=[];
                for($d=0;$d<=intdiv($last,86400);$d++){[$a,$z]=shift_interval([...$v,'start_day_offset'=>$d]);if($a>=$first&&$z<=$last&&($previousBP===null||$a>=$previousBP))$candidates[]=$d;}
                if(count($candidates)===1)$v['start_day_offset']=$candidates[0];
                elseif(!in_array((int)$v['start_day_offset'],$candidates,true))throw new InvalidArgumentException('BP '.($i+1).': nelze určit návaznost na směnu.');
                [$bpStart,$bpEnd]=shift_interval($v);
                if($bpEnd<=$bpStart)throw new InvalidArgumentException('BP '.($i+1).': musí mít kladnou délku.');
                $previousBP=$bpEnd;
            }
            editor_insert($db,'breaks',['shift_date'=>$date,'break_no'=>$i+1,...$v]);
        }
        if(array_key_exists('photos',$body)){
            $photos=editor_list($body['photos']);
            if($photoV2)photos_restore_shift($db,$date,$old['photos'],$photos);
            else{
                $q=$db->prepare('DELETE FROM shift_photos WHERE shift_date=?');$q->execute([$date]);
                foreach($photos as $i=>$p)editor_insert($db,'shift_photos',['shift_date'=>$date,'photo_id'=>record_value('photo_id',$p['photo_id']??null,true),'sort_order'=>$i]);
            }
        }
        if(array_key_exists('vehicle_photo_links',$body)){
            foreach(editor_list($body['vehicle_photo_links']) as $v){
                $vehicle=record_value('vehicle_id',$v['vehicle_id']??null,true);$photo=record_value('photo_id',$v['photo_id']??null,true);
                $q=$db->prepare($photoV2?"INSERT INTO vehicle_photos(vehicle_id,photo_id,source) VALUES(?,?,'manual') ON DUPLICATE KEY UPDATE source='manual'":'INSERT INTO vehicle_photos(vehicle_id,photo_id) VALUES(?,?) ON DUPLICATE KEY UPDATE photo_id=VALUES(photo_id)');$q->execute([$vehicle,$photo]);
            }
        }
        if($photoV2)photo_reconcile_shift($db,$date,$old);
        $audit=shift_audit($db,$date);
        if($auto){
            $warnings=$audit['warnings'];
            foreach($normalized as $entry){$p=$entry['part'];$codes=array_column($entry['lines'],'line');if(!$codes)$warnings[]='Část '.$p['part_no'].': chybí linka';if(array_filter($codes,static fn($l)=>ctype_digit($l)&&$l!=='73')&&(!$p['front_vehicle']||!$p['order_no']))$warnings[]='Část '.$p['part_no'].': chybí vůz nebo pořadí';}
            $q=$db->prepare('SELECT name FROM shift_types WHERE code=?');$q->execute([$h['shift_type']]);$typeName=(string)$q->fetchColumn();
            $nonwork=!in_array($h['shift_type'],['R','O','CD','N','Š'],true)&&preg_match('/volno|dovolen|neschopnost|překážk/iu',$typeName);
            if($nonwork&&($normalized||$breaks||!empty($body['courses'])||!empty($body['photos'])))$warnings[]='Nepracovní směna obsahuje výkon nebo související evidenci.';
            if($h['shift_type']==='Š'&&$h['split_seq']===null)$warnings[]='Chybí hranice šejdru.';
            $state=($warnings||(!$normalized&&!$nonwork))?'incomplete':'complete';
            if(($old['shift']['completion_status']??null)==='complete'&&!empty($old['shift']['closure_reason']))$state='complete';
            $q=$db->prepare('UPDATE shifts SET completion_status=?,closed_at=? WHERE date=?');$q->execute([$state,$state==='complete'?($old['shift']['closed_at']??gmdate('Y-m-d H:i:s')):null,$date]);
            $audit['warnings']=$warnings;
        }
        if(!$auto&&$h['completion_status']==='complete'&&$audit['warnings']&&!trim((string)$h['closure_reason']))throw new InvalidArgumentException('Směna má upozornění; doplňte důvod uzavření.');
        $after=editor_snapshot($db,$date);
        editor_insert($db,'audit_log',['user_id'=>$user['id'],'action'=>'save_shift_editor','entity'=>'shift','entity_key'=>$date,'before_data'=>json_encode($old,JSON_THROW_ON_ERROR),'after_data'=>json_encode($after,JSON_THROW_ON_ERROR)]);
        return ['ok'=>true,'editor'=>$after,'audit'=>$audit];
}
function editor_save(PDO $db,array $user,array $body): void {
    try{
        $date=$body['date']??'';
        $db->beginTransaction();
        $result=editor_apply($db,$user,$body);
        $db->commit();respond(200,$result);
    }catch(InvalidArgumentException $e){if($db->inTransaction())$db->rollBack();respond(400,['ok'=>false,'error'=>$e->getMessage()]);}
    catch(Throwable $e){if($db->inTransaction())$db->rollBack();error_log('Shift save '.$date.': '.$e->getMessage());$code=$e instanceof PDOException?($e->errorInfo[1]??null):null;$hint=match($code){1452=>'Některá hodnota nemá odpovídající záznam v číselníku.',1062=>'Duplicitní záznam.',1406=>'Některá hodnota je příliš dlouhá.',default=>'Podrobnosti jsou v PHP error logu.'};respond(409,['ok'=>false,'error'=>'Směnu nelze uložit. '.$hint.' Žádné změny nebyly provedeny.']);}
}
