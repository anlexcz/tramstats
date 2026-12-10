<?php
declare(strict_types=1);
require __DIR__.'/bootstrap.php';
require __DIR__.'/records.php';
require __DIR__.'/shift-audit.php';
function verify(bool $condition,string $message):void {
    if(!$condition)throw new RuntimeException($message);
}
try {
    verify(shift_interval(['start_time'=>'23:00','end_time'=>'01:00','start_day_offset'=>0])===[82800,90000],'Midnight interval');
    verify(shift_interval(['start_time'=>'01:00','end_time'=>'02:00','start_day_offset'=>1])===[90000,93600],'Day offset');
    verify(record_value('km','0',false)==='0','Known zero');
    verify(record_value('km','',false)===null,'Unknown km');
    verify(record_value('km','8,992',false)==='8.992','Decimal conversion');
    foreach([['date','2026-02-30'],['km','-1'],['start_time','25:00'],['part_no','0']] as [$field,$value]){
        $rejected=false;try{record_value($field,$value,true);}catch(InvalidArgumentException $e){$rejected=true;}
        verify($rejected,"Validation: $field");
    }
    echo "PASS: value validation and midnight intervals\n";
    $db=tramstats_db();
    foreach(record_specs($db) as $entity=>[$table,$keys,$fields]){
        $quote=static fn($s)=>chr(96).$s.chr(96);
        $db->query('SELECT '.implode(',',array_map($quote,[...$keys,...$fields])).' FROM '.$quote($table).' LIMIT 1')->fetchAll();
        echo "PASS: $entity schema\n";
    }
    $dates=$db->query('SELECT DISTINCT shift_date FROM shift_parts ORDER BY shift_date')->fetchAll(PDO::FETCH_COLUMN);
    $flagged=0;
    foreach($dates as $date){$a=shift_audit($db,$date);if($a['warnings'])$flagged++;}
    echo "Audited dates: ".count($dates)."; dates with warnings: $flagged\n";
    echo "PASS: read-only backend checks (no data changed)\n";
}catch(Throwable $e){fwrite(STDERR,"FAIL: ".$e->getMessage().PHP_EOL);exit(1);}
