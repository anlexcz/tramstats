<?php
declare(strict_types=1);
require_once __DIR__.'/runtime.php';
require_once __DIR__.'/photos.php';
require_once __DIR__.'/photo-storage.php';
function tramstats_db(): PDO {
    $host = tramstats_setting('TRAMSTATS_DB_HOST') ?: '127.0.0.1';
    $name = tramstats_setting('TRAMSTATS_DB_NAME') ?: 'tramstats';
    $user = tramstats_setting('TRAMSTATS_DB_USER');
    $pass = tramstats_setting('TRAMSTATS_DB_PASSWORD');
    if(tramstats_production()){
        foreach(['TRAMSTATS_DB_HOST','TRAMSTATS_DB_NAME','TRAMSTATS_DB_USER','TRAMSTATS_DB_PASSWORD'] as $key){
            $value=tramstats_setting($key);
            if($value===false||$value===''||$value==='CHANGE_ME')throw new RuntimeException('Production DB configuration missing');
        }
        if(strtolower($user)==='root')throw new RuntimeException('Production DB cannot use root');
    }
    if ($user === false || $user === '') { throw new RuntimeException('Database user not configured'); }
    return new PDO("mysql:host={$host};dbname={$name};charset=utf8mb4", $user, $pass === false ? '' : $pass, [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        PDO::ATTR_EMULATE_PREPARES => false,
        PDO::ATTR_STRINGIFY_FETCHES => true,
    ]);
}
function tramstats_tables(): array {
    return [
        'shifts'=>"SELECT s.date,s.shift_type,s.depot,s.split_seq,s.note,s.completion_status,s.closure_reason,s.closed_at,s.planned_shift FROM shifts s ORDER BY s.date",
        'shift_parts'=>'SELECT * FROM shift_parts ORDER BY shift_date,part_no',
        'shift_part_lines'=>'SELECT * FROM shift_part_lines ORDER BY shift_date,part_no,seq',
        'vehicles'=>'SELECT * FROM vehicles ORDER BY id',
        'depots'=>'SELECT * FROM depots ORDER BY code',
        'lines'=>'SELECT * FROM `lines` ORDER BY code',
        'shift_types'=>'SELECT * FROM shift_types ORDER BY code',
        'breaks'=>'SELECT * FROM breaks ORDER BY shift_date,break_no',
        'rosters'=>'SELECT * FROM rosters ORDER BY valid_from,id',
        'roster_days'=>'SELECT * FROM roster_days ORDER BY roster_id,day_no',
        'shift_courses'=>'SELECT * FROM shift_courses ORDER BY shift_date,course',
        'photos'=>'SELECT id,original_file,taken_at,description FROM photos ORDER BY id',
        'photo_variants'=>'SELECT * FROM photo_variants ORDER BY photo_id,variant',
        'shift_photos'=>'SELECT * FROM shift_photos ORDER BY shift_date,sort_order,photo_id',
        'shift_part_photos'=>'SELECT * FROM shift_part_photos ORDER BY shift_date,part_no,photo_id',
        'vehicle_photos'=>'SELECT * FROM vehicle_photos ORDER BY vehicle_id,photo_id',
    ];
}
function tramstats_rows(PDO $db, string $table): array {
    $queries = tramstats_tables();
    if (!isset($queries[$table])) { throw new InvalidArgumentException('Unknown table'); }
    if($table==='shift_part_photos'&&photos_v2($db))return $db->query('SELECT p.shift_date,p.part_no,l.part_id,l.photo_id,l.source FROM shift_part_photos l JOIN shift_parts p ON p.id=l.part_id ORDER BY p.shift_date,p.part_no,l.photo_id')->fetchAll();
    if(photos_v2($db)&&$table==='photos'){
        $rows=$db->query("SELECT id,taken_at,description,stop_name FROM photos WHERE status='ready' ORDER BY id")->fetchAll();
        foreach($rows as &$row)$row['original_file']=photo_media_url($row['id'],'orig');unset($row);
        return $rows;
    }
    if(photos_v2($db)&&$table==='photo_variants'){
        $rows=$db->query("SELECT v.photo_id,v.variant,v.width,v.height,v.size_bytes FROM photo_variants v JOIN photos p ON p.id=v.photo_id WHERE p.status='ready' ORDER BY v.photo_id,v.variant")->fetchAll();
        foreach($rows as &$row)$row['file']=photo_media_url($row['photo_id'],$row['variant']);unset($row);
        return $rows;
    }
    return $db->query($queries[$table])->fetchAll();
}
