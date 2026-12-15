<?php
declare(strict_types=1);
require_once __DIR__.'/dictionaries.php';
function shift_interval(array $r): array {
    $seconds=static function(string $t):int { $p=explode(':',$t);return (int)$p[0]*3600+(int)$p[1]*60+(int)($p[2]??0); };
    $offset=(int)$r['start_day_offset']*86400;
    $a=$seconds($r['start_time'])+$offset;$b=$seconds($r['end_time'])+$offset;
    return [$a,$b<$a?$b+86400:$b];
}
function shift_audit(PDO $db,string $date): array {
    $q=$db->prepare('SELECT * FROM shift_parts WHERE shift_date=? ORDER BY part_no');$q->execute([$date]);$parts=$q->fetchAll();
    $q=$db->prepare('SELECT * FROM breaks WHERE shift_date=? ORDER BY break_no');$q->execute([$date]);$breaks=$q->fetchAll();
    $q=$db->prepare('SELECT * FROM shift_part_lines WHERE shift_date=? ORDER BY part_no,seq');$q->execute([$date]);$lines=$q->fetchAll();
    $policies=dictionary_ready($db)?$db->query('SELECT code,km_policy FROM `lines`')->fetchAll(PDO::FETCH_KEY_PAIR):[];
    $warnings=[];$last=null;$ranges=[];$total=0;$missing=0;
    $meters=static fn($km):int=>(int)round((float)$km*1000);
    foreach($parts as $i=>$p){
        $n=(int)$p['part_no'];[$a,$b]=shift_interval($p);
        if($n!==$i+1)$warnings[]="Nesouvislé číslování části $n";
        if($last!==null&&$a<$last)$warnings[]="Překryv nebo chybná návaznost části $n";
        $last=$b;$ranges[]=[$a,$b];
        $rows=array_values(array_filter($lines,static fn($l)=>(int)$l['part_no']===$n));
        $zeroEligible=$rows&&!$p['front_vehicle']&&!$p['rear_vehicle']&&!array_filter($rows,static fn($l)=>($policies[$l['line']]??'required')!=='zero_if_missing'||($l['km']!==null&&(float)$l['km']!==0.0));
        if($p['km']===null&&!$zeroEligible){$missing++;$warnings[]="Část $n: neznámé km";}elseif($p['km']!==null){$total+=$meters($p['km']);}
        $known=0;$unknown=0;
        foreach($rows as $j=>$l){if((int)$l['seq']!==$j+1)$warnings[]="Část $n: nesouvislé pořadí linek";if($l['km']===null){if(!$zeroEligible||($p['km']!==null&&(float)$p['km']!==0.0))$unknown++;}else $known+=$meters($l['km']);}
        if($p['km']!==null&&$rows&&($known>$meters($p['km'])||($unknown===0&&$known!==$meters($p['km']))))$warnings[]="Část $n: nesouhlasí rozpad km";
        if(count($rows)>1&&$unknown)$warnings[]="Část $n: neúplný rozpad km po linkách";
    }
    $last=null;
    foreach($breaks as $i=>$bp){
        $n=(int)$bp['break_no'];[$a,$b]=shift_interval($bp);
        if($n!==$i+1)$warnings[]="Nesouvislé číslování BP $n";
        if($last!==null&&$a<$last)$warnings[]="Překryv nebo chybná návaznost BP $n";
        $last=$b;
        if($ranges&&($a<min(array_column($ranges,0))||$b>max(array_column($ranges,1))))$warnings[]="BP $n mimo časové hranice směny";
    }
    return ['date'=>$date,'parts'=>$parts,'breaks'=>$breaks,'lines'=>$lines,'km_known'=>$total/1000,'km_missing'=>$missing,'warnings'=>$warnings];
}
