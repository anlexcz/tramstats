<?php
declare(strict_types=1);
// Parse decimal kilometres as integer metres, without floating-point arithmetic.
function editor_km_meters(string $value): int {
    if(!preg_match('/^([0-9]{1,7})(?:[,.]([0-9]{1,3}))?$/D',trim($value),$m))throw new InvalidArgumentException('Neplatné kilometry.');
    return (int)$m[1]*1000+(int)str_pad($m[2]??'',3,'0');
}
function editor_km_decimal(int $m): string {return intdiv($m,1000).'.'.str_pad((string)($m%1000),3,'0',STR_PAD_LEFT);}
function editor_km_parse(string $expression,int $count): array {
    $expression=trim($expression);
    $terms=$expression===''?['0']:explode('+',$expression);
    if(count($terms)>500)throw new InvalidArgumentException('Příliš mnoho složek km.');
    $values=array_map('editor_km_meters',$terms);
    $total=array_sum($values);
    if($total>9999999999)throw new InvalidArgumentException('Kilometry mimo rozsah.');
    if($count>1&&count($values)!==1&&count($values)!==$count)throw new InvalidArgumentException('Počet složek km neodpovídá počtu linek.');
    $split=$count===0?[]:($count===1?[$total]:($total===0?array_fill(0,$count,0):(count($values)===$count?$values:array_fill(0,$count,null))));
    return ['km'=>editor_km_decimal($total),'lines'=>array_map(static fn($v)=>$v===null?null:editor_km_decimal($v),$split)];
}
