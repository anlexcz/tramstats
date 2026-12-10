<?php
declare(strict_types=1);
require_once __DIR__.'/photos.php';
function tramstats_db(): PDO {
    $host = getenv('TRAMSTATS_DB_HOST') ?: '127.0.0.1';
    $name = getenv('TRAMSTATS_DB_NAME') ?: 'tramstats';
    $user = getenv('TRAMSTATS_DB_USER');
    $pass = getenv('TRAMSTATS_DB_PASSWORD');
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
        'shifts'=>'SELECT date,shift_type,depot,split_seq,note,completion_status,closure_reason,closed_at FROM shifts ORDER BY date',
        'shift_parts'=>'SELECT * FROM shift_parts ORDER BY shift_date,part_no',
        'shift_part_lines'=>'SELECT * FROM shift_part_lines ORDER BY shift_date,part_no,seq',
        'vehicles'=>'SELECT * FROM vehicles ORDER BY id',
        'depots'=>'SELECT * FROM depots ORDER BY code',
        'lines'=>'SELECT * FROM `lines` ORDER BY code',
        'shift_types'=>'SELECT * FROM shift_types ORDER BY code',
        'breaks'=>'SELECT * FROM breaks ORDER BY shift_date,break_no',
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
    return $db->query($queries[$table])->fetchAll();
}
