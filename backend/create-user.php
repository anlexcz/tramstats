<?php
declare(strict_types=1);
require __DIR__.'/bootstrap.php';
if(PHP_SAPI!=='cli')exit(1);
$name=$argv[1]??'';$role=$argv[2]??'admin';
if(!preg_match('/^[A-Za-z0-9_.-]{1,100}$/D',$name)||!in_array($role,['admin','viewer'],true)){fwrite(STDERR,"Usage: create-user.php username admin|viewer\n");exit(1);}
$password=bin2hex(random_bytes(16));
$db=tramstats_db();
$q=$db->prepare('INSERT INTO users(username,password_hash,role) VALUES(?,?,?)');
$q->execute([$name,password_hash($password,PASSWORD_DEFAULT),$role]);
echo "Username: $name\nTemporary password: $password\n";
