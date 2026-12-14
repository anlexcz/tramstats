<?php
declare(strict_types=1);
require_once __DIR__.'/../backend/evidence-audit.php';
function expect(bool $ok,string $label):void{if(!$ok)throw new RuntimeException($label);echo "PASS $label\n";}
$s=['shift_type'=>'R','depot'=>'KO','split_seq'=>null,'type_name'=>'Ranní'];
$p=['id'=>'1','part_no'=>'1','front_vehicle'=>'9272','rear_vehicle'=>null,'vehicle_type'=>'15T','course'=>null,'order_no'=>'7','start_time'=>'23:00:00','end_time'=>'01:00:00','start_day_offset'=>'0','km'=>'10.000'];
$v=['9272'=>['type'=>'15T','family'=>'15T']];
$l=[['part_no'=>'1','seq'=>'1','line'=>'3','km'=>'10.000']];
$rules=fn($s,$p,$l,$b=[])=>array_column(evidence_findings($s,$p,$l,$b,[],$v),'rule_code');
expect($rules($s,[$p],$l)===[],'valid overnight shift');
expect($rules(null,[],[])===['K01'],'missing day');
expect(in_array('KM03',$rules($s,[$p],[array_replace($l[0],['km'=>'11.000'])]),true),'km mismatch');
$z=array_replace($p,['front_vehicle'=>null,'order_no'=>null,'vehicle_type'=>null,'km'=>null]);
expect($rules($s,[$z],[array_replace($l[0],['line'=>'Z','km'=>null])])===[],'reserve without driving');
expect(in_array('KM01',$rules($s,[array_replace($p,['km'=>null])],$l),true),'unknown km');
expect(in_array('K03',$rules(array_replace($s,['shift_type'=>'V']),[$p],$l),true),'free day with performance');
$bp=['break_no'=>'1','start_time'=>'00:15:00','end_time'=>'00:30:00','start_day_offset'=>'1','from_place'=>'A','to_place'=>'A'];
expect($rules($s,[$p],$l,[$bp])===[],'overnight break');
$f=evidence_findings($s,[array_replace($p,['km'=>null])],$l,[],[],$v);
$g=evidence_findings($s,[array_replace($p,['km'=>null,'note'=>'unrelated'])],$l,[],[],$v);
expect($f===$g,'unrelated note preserves fingerprint');
echo "Evidence rule smoke tests complete\n";
