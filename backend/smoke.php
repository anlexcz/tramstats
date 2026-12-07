<?php
declare(strict_types=1);
require __DIR__.'/bootstrap.php';
try {
    $db = tramstats_db();
    foreach (tramstats_tables() as $name => $sql) {
        $rows = tramstats_rows($db,$name);
        json_encode($rows, JSON_THROW_ON_ERROR);
        echo $name, ': ', count($rows), PHP_EOL;
    }
    echo "PASS: all read queries and JSON serialization", PHP_EOL;
} catch (Throwable $e) {
    fwrite(STDERR, 'FAIL: '.$e->getMessage().PHP_EOL);
    exit(1);
}
