<?php
declare(strict_types=1);
require_once __DIR__.'/shift-audit.php';
require_once __DIR__.'/shift-km.php';

function evidence_blank($v): bool {return $v===null||trim((string)$v)==='';}
function evidence_nonwork(array $s): bool {
 if(isset($s['type_category']))return in_array($s['type_category'],['free','sick'],true);
 return in_array($s['shift_type'],['V','VVS','D','PN','SD'],true)||preg_match('/volno|dovolen|nemoc|neschopnost|překážk/iu',$s['type_name']??'')===1;
}
function evidence_km($v): ?int {return evidence_blank($v)?null:editor_km_meters((string)$v);}
function evidence_findings(?array $s,array $parts,array $lines,array $breaks,array $courses,array $vehicles,array $dictionary=[]): array {
 $out=[];
 $add=static function(string $rule,string $target,string $severity,string $message,array $values)use(&$out):void{
  $out[]=['rule_code'=>$rule,'target_key'=>$target,'severity'=>$severity,'message'=>$message,'fingerprint'=>hash('sha256',json_encode([$rule,$target,$values],JSON_UNESCAPED_UNICODE|JSON_THROW_ON_ERROR))];
 };
 if(!$s){$add('K01','shift','missing','Chybí evidence dne',[]);return $out;}
 $type=$s['shift_type'];$nonwork=evidence_nonwork($s);$work=!$nonwork;$split=(int)($s['split_seq']??0);
 if($work&&!$parts)$add('K02','shift','missing','Pracovní směna bez částí',[$type]);
 if($nonwork&&($parts||$breaks||$courses))$add('K03','shift','error','Nepracovní směna obsahuje výkon, BP nebo kurz',[$type,count($parts),count($breaks),$courses]);
 // Depot is optional only when every recorded part is explicitly a non-driving activity.
 $nonDepotCodes=$dictionary?array_keys(array_filter($dictionary,static fn($r)=>in_array($r['category'],['other_work','partial_leave'],true))):['Š','PLP','So','JP'];
 $partCodes=[];foreach($lines as $l)$partCodes[$l['part_no']][]=$l['line'];
 $onlyNonDepot=count($parts)>0;
 foreach($parts as $p){
  $codes=$partCodes[$p['part_no']]??[];
  if(!$codes||array_diff($codes,$nonDepotCodes)||!evidence_blank($p['front_vehicle'])||!evidence_blank($p['rear_vehicle'])||($p['km']!==null&&evidence_km($p['km'])>0)){$onlyNonDepot=false;break;}
 }
 if($work&&!$onlyNonDepot&&evidence_blank($s['depot']))$add('K04','shift','missing','Chybí vozovna',[$type]);
 if(($type==='Š'&&($split<1||$split>=count($parts)))||($type!=='Š'&&$split!==0))$add('K05','shift','error','Neplatné rozdělení šejdru',[$type,$split,count($parts)]);
 $byPart=[];foreach($lines as $l)$byPart[$l['part_no']][]=$l;
 $snacks=[];foreach($courses as $c)if((int)$c['is_snack']===1)$snacks[(string)$c['course']]=true;
 $ranges=[];$last=null;$previous=null;
 foreach($parts as $i=>$p){
  $n=(int)$p['part_no'];$target='part:'.($p['id']??$n);$rows=$byPart[$n]??[];$codes=array_column($rows,'line');
  $ctx=[$codes,$p['start_time'],$p['end_time'],(int)$p['start_day_offset']];
  $reserve=$codes===['Z'];$regular=false;$driving=false;
  foreach($codes as $code){$meta=$dictionary[$code]??null;if($meta){if(in_array($meta['category'],['day','night','replacement','special_service'],true)||($meta['category']==='manipulation'&&ctype_digit((string)$code)))$regular=true;if($meta['km_policy']==='required')$driving=true;}else{if(ctype_digit((string)$code)&&$code!=='73')$regular=true;if(ctype_digit((string)$code)||$code==='MJ')$driving=true;}}
  $front=$p['front_vehicle'];$rear=$p['rear_vehicle'];$vt=$p['vehicle_type'];$km=evidence_km($p['km']);
  if($driving&&evidence_blank($front))$add('V01',$target,'missing',"Část $n: chybí přední vůz",$ctx);
  if(!$codes)$add('V02',$target,'missing',"Část $n: chybí linka nebo druh výkonu",$ctx);
  if($regular&&evidence_blank($p['order_no']))$add('V03',$target,'missing',"Část $n: chybí pořadí",[$ctx,$p['course']]);
  // A shift-level snack course does not establish membership of an individual part.
  // Flag only a missing course supported by matching adjacent parts in the same block.
  if($regular&&evidence_blank($p['course'])&&$i>0&&$i+1<count($parts)){
   $prev=$parts[$i-1];$next=$parts[$i+1];
   $sameBlock=$type!=='Š'||($split>0&&(((int)$prev['part_no']<=$split&&(int)$next['part_no']<=$split)||((int)$prev['part_no']>$split&&(int)$next['part_no']>$split)));
   $course=(string)($prev['course']??'');
   $prevCodes=array_column($byPart[$prev['part_no']]??[],'line');$nextCodes=array_column($byPart[$next['part_no']]??[],'line');
   if($sameBlock&&isset($snacks[$course])&&$course===(string)($next['course']??'')&&$codes===$prevCodes&&$codes===$nextCodes)
    $add('V04',$target,'review',"Část $n: prověřte chybějící kurz mezi výkony stejného svačináře",[$ctx,$course,$prevCodes,$nextCodes]);
  }
  $families=[];$bad=false;
  foreach([$front,$rear] as $v)if(!evidence_blank($v)){
   $ref=$vehicles[$v]??null;
   if(!$ref||(!evidence_blank($vt)&&!in_array($vt,[$ref['type'],$ref['family']],true)))$bad=true;
   if($ref)$families[]=$ref['family']?:$ref['type'];
  }
  if($bad||count(array_unique($families))>1||(!evidence_blank($rear)&&evidence_blank($front)))$add('V08',$target,'error',"Část $n: nesoulad vozů a typu",[$front,$rear,$vt,$families]);
  if(!evidence_blank($front)&&$front===$rear)$add('V09',$target,'error',"Část $n: shodný přední a zadní vůz",[$front,$rear]);
  [$a,$b]=shift_interval($p);$ranges[]=['a'=>$a,'b'=>$b,'n'=>$n];
  if($last!==null&&$a<$last)$add('V05',$target,'error',"Část $n: překryv nebo chybné pořadí časů",[$a,$b,$last,$previous]);
  if($n!==$i+1)$add('V07',$target,'error',"Část $n: nesouvislé číslování",[$n,$i+1]);
  if($last===null||$b>$last){$last=$b;$previous=$target;}
  if($driving&&$km===null)$add('KM01',$target,'missing',"Část $n: chybí osobní kilometry",$ctx);
  $known=0;$unknown=0;$splitValues=[];$badSeq=false;
  foreach($rows as $j=>$l){$v=evidence_km($l['km']);$splitValues[]=[$l['line'],$v,(int)$l['seq']];if($v===null)$unknown++;else $known+=$v;if((int)$l['seq']!==$j+1)$badSeq=true;}
  if(count($rows)>1&&$unknown)$add('KM02',$target,'missing',"Část $n: neúplný rozpad km po linkách",[$ctx,$km,$splitValues]);
  if($badSeq||($km!==null&&$rows&&($known>$km||(!$unknown&&$known!==$km))))$add('KM03',$target,'error',"Část $n: nesouhlas rozpadu km nebo pořadí linek",[$km,$splitValues]);
  if($driving&&$km===0)$add('KM04',$target,'review',"Část $n: nulové km u jízdního výkonu",$ctx);
  if($reserve&&$km!==null&&$km>0)$add('KM05',$target,'error',"Část $n: záloha bez výjezdu má kladné km",[$ctx,$km]);
 }
 $last=null;$previous=null;
 foreach($breaks as $i=>$bp){
  $n=(int)$bp['break_no'];$target='bp:'.$n;[$a,$b]=shift_interval($bp);$ctx=[$a,$b,$bp['from_place'],$bp['to_place']];
  if($last!==null&&$a<$last)$add('BP01',$target,'error',"BP $n: překryv nebo chybné pořadí",[$a,$b,$last,$previous]);
  if($last===null||$b>$last){$last=$b;$previous=$n;}
  if(!$ranges||$a<min(array_column($ranges,'a'))||$b>max(array_column($ranges,'b')))$add('BP02',$target,'error',"BP $n: mimo hranice směny",[$a,$b,$ranges]);
  if($type==='Š'&&$split>0&&$split<count($parts)){
   $left=array_filter($ranges,static fn($r)=>$r['n']<=$split);$right=array_filter($ranges,static fn($r)=>$r['n']>$split);
   if($left&&$right){$end=max(array_column($left,'b'));$start=min(array_column($right,'a'));if($end<$start&&$a<$start&&$b>$end)$add('BP03',$target,'error',"BP $n: zasahuje do šejdrpauzy",[$a,$b,$end,$start]);}
  }
  if(evidence_blank($bp['from_place'])||evidence_blank($bp['to_place']))$add('BP04',$target,'missing',"BP $n: chybí místo začátku nebo konce",$ctx);
  if($n!==$i+1)$add('BP05',$target,'error',"BP $n: nesouvislé číslování",[$n,$i+1]);
  if($a===$b)$add('BP07',$target,'error',"BP $n: nulová délka",[$a,$b]);
 }
 return $out;
}
function evidence_ready(PDO $db): bool {
 $q=$db->query("SELECT COUNT(*) FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name='audit_exceptions'");
 return (int)$q->fetchColumn()===1;
}
function evidence_overview(PDO $db,?string $only=null): array {
 $today=(new DateTimeImmutable('today',new DateTimeZone('Europe/Prague')))->format('Y-m-d');
 $first=$db->query('SELECT MIN(date) FROM shifts')->fetchColumn();
 if(!$first||$first>=$today)return ['from'=>$first?:null,'to'=>$today,'rows'=>[]];
 $from=$only??$first;$to=$only?(new DateTimeImmutable($only))->modify('+1 day')->format('Y-m-d'):$today;
 if($from<$first||$from>=$today)return ['from'=>$first,'to'=>$today,'rows'=>[]];
 $fetch=static function(string $sql)use($db,$from,$to):array{$q=$db->prepare($sql);$q->execute([$from,$to]);return $q->fetchAll();};
 // Build indexes explicitly; avoids per-date queries.
 $dictionary=[];$ready=dictionary_ready($db);if($ready)foreach($db->query('SELECT code,category,km_policy FROM `lines`')->fetchAll() as $row)$dictionary[$row['code']]=$row;
 $shifts=[];foreach($fetch('SELECT s.*,'.($ready?'COALESCE(t.display_name,t.name) AS type_name,t.category AS type_category':'t.name AS type_name').' FROM shifts s JOIN shift_types t ON t.code=s.shift_type WHERE s.date>=? AND s.date<?') as $s)$shifts[$s['date']]=$s;
 $sets=[];foreach(['shift_parts'=>'part_no','shift_part_lines'=>'part_no,seq','breaks'=>'break_no','shift_courses'=>'course'] as $table=>$order){
  $sets[$table]=[];foreach($fetch("SELECT * FROM $table WHERE shift_date>=? AND shift_date<? ORDER BY shift_date,$order") as $r)$sets[$table][$r['shift_date']][]=$r;
 }
 $vehicles=[];foreach($db->query('SELECT id,type,family FROM vehicles')->fetchAll() as $v)$vehicles[$v['id']]=$v;
 $exceptions=[];foreach($fetch('SELECT * FROM audit_exceptions WHERE shift_date>=? AND shift_date<?') as $e)$exceptions[$e['shift_date'].'|'.$e['rule_code'].'|'.$e['target_key'].'|'.$e['fingerprint']]=$e;
 $rows=[];
 for($d=new DateTimeImmutable($from);$d->format('Y-m-d')<$to;$d=$d->modify('+1 day')){
  $date=$d->format('Y-m-d');$s=$shifts[$date]??null;$p=$sets['shift_parts'][$date]??[];$l=$sets['shift_part_lines'][$date]??[];
  $issues=evidence_findings($s,$p,$l,$sets['breaks'][$date]??[],$sets['shift_courses'][$date]??[],$vehicles,$dictionary);
  if(!$issues)continue;
  foreach($issues as &$issue){$e=$exceptions[$date.'|'.$issue['rule_code'].'|'.$issue['target_key'].'|'.$issue['fingerprint']]??null;$issue['accepted']=$e!==null;$issue['reason']=$e['reason']??null;}unset($issue);
  $performance=[];foreach($p as $part){$codes=[];foreach($l as $line)if($line['part_no']===$part['part_no'])$codes[]=$line['line'];$label=implode('+',$codes);if($label&&($part['order_no']||$part['course']))$label.='/'.($part['order_no']?:$part['course']);if($label&&!in_array($label,$performance,true))$performance[]=$label;}
  $rows[]=['date'=>$date,'exists'=>$s!==null,'shift_type'=>$s['shift_type']??null,'type_name'=>$s['type_name']??'Bez evidence','performance'=>implode(' · ',$performance),'legacy_reason'=>$s['closure_reason']??null,'issues'=>$issues];
 }
 return ['from'=>$first,'to'=>$today,'rows'=>array_reverse($rows)];
}
function evidence_action(PDO $db,array $user,string $action,?array $body=null): void {
 if(!evidence_ready($db))respond(409,['ok'=>false,'error'=>'Kontrola evidence vyžaduje migraci 007_audit_exceptions.sql.']);
 if($action==='evidence_audit'){
  if(($_SERVER['REQUEST_METHOD']??'')!=='GET')respond(405,['ok'=>false,'error'=>'GET required']);
  $db->beginTransaction();$result=evidence_overview($db);$db->commit();respond(200,['ok'=>true,...$result]);
 }
 try{$date=record_value('date',$body['date']??null,true);}catch(InvalidArgumentException $e){respond(400,['ok'=>false,'error'=>'Neplatné datum']);}
 $rule=$body['rule_code']??null;$target=$body['target_key']??null;$fingerprint=$body['fingerprint']??null;
 if(!is_string($rule)||!is_string($target)||!is_string($fingerprint)||!preg_match('/^[a-f0-9]{64}$/D',$fingerprint))respond(400,['ok'=>false,'error'=>'Neplatný nález.']);
 $db->beginTransaction();
 if($action==='evidence_reopen'){
  $q=$db->prepare('DELETE FROM audit_exceptions WHERE shift_date=? AND rule_code=? AND target_key=? AND fingerprint=?');$q->execute([$date,$rule,$target,$fingerprint]);$db->commit();respond(200,['ok'=>true]);
 }
 $reason=$body['reason']??null;
 if(!is_string($reason)||trim($reason)===''||strlen($reason)>4000){$db->rollBack();respond(400,['ok'=>false,'error'=>'Vyplňte důvod přijetí omezení.']);}
 $current=evidence_overview($db,$date);$found=false;foreach($current['rows'] as $r)foreach($r['issues'] as $i)if($i['rule_code']===$rule&&$i['target_key']===$target&&hash_equals($i['fingerprint'],$fingerprint))$found=true;
 if(!$found){$db->rollBack();respond(409,['ok'=>false,'error'=>'Nález se změnil. Obnovte kontrolu.']);}
 $q=$db->prepare('INSERT INTO audit_exceptions(shift_date,rule_code,target_key,fingerprint,reason,accepted_by) VALUES(?,?,?,?,?,?) ON DUPLICATE KEY UPDATE reason=VALUES(reason),accepted_by=VALUES(accepted_by),accepted_at=CURRENT_TIMESTAMP');
 $q->execute([$date,$rule,$target,$fingerprint,trim($reason),$user['id']]);$db->commit();respond(200,['ok'=>true]);
}
