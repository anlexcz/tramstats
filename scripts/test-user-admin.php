<?php
declare(strict_types=1);
require __DIR__.'/../backend/bootstrap.php';
require __DIR__.'/../backend/user-admin.php';
if(PHP_SAPI!=='cli'||getenv('TRAMSTATS_DB_NAME')!=='tramstats_test'){fwrite(STDERR,"Use disposable tramstats_test only.\n");exit(1);}
$db=tramstats_db();
if($db->query('SELECT DATABASE()')->fetchColumn()!=='tramstats_test')exit(1);
function check(bool $ok,string $label):void{if(!$ok)throw new RuntimeException($label);echo "PASS $label\n";}
function rejected(callable $fn,string $class,string $label):void{try{$fn();}catch(Throwable $e){check($e instanceof $class,$label);return;}throw new RuntimeException($label);}
$ids=[];$prefix='test_f63_'.bin2hex(random_bytes(6));$tokens=[];
try{
 foreach(['admin','viewer'] as $role){
  $q=$db->prepare('INSERT INTO users(username,password_hash,role) VALUES(?,?,?)');$q->execute([$prefix.'_'.$role,password_hash(bin2hex(random_bytes(16)),PASSWORD_DEFAULT),$role]);$ids[$role]=$db->lastInsertId();
  $tokens[$role]=hash('sha256',random_bytes(32));$q=$db->prepare('INSERT INTO user_sessions(token_hash,user_id,expires_at) VALUES(?,?,DATE_ADD(UTC_TIMESTAMP(),INTERVAL 1 HOUR))');$q->execute([$tokens[$role],$ids[$role]]);
 }
 $actor=['id'=>$ids['admin'],'role'=>'admin'];$target=$ids['viewer'];
 $call=fn($action,$body)=>account_mutate($db,$actor,$action,$body,$tokens['admin']);
 $get=static function()use($db,$target){$q=$db->prepare('SELECT role,active FROM users WHERE id=?');$q->execute([$target]);return $q->fetch();};
 $sessions=static function()use($db,$target){$q=$db->prepare('SELECT COUNT(*) FROM user_sessions WHERE user_id=?');$q->execute([$target]);return (int)$q->fetchColumn();};
 rejected(fn()=>account_mutate($db,['id'=>$target,'role'=>'viewer'],'user_activate',['id'=>$target],$tokens['viewer']),LogicException::class,'viewer blocked');
 rejected(fn()=>account_mutate($db,$actor,'user_activate',['id'=>$target],str_repeat('0',64)),LogicException::class,'invalid session blocked');
 rejected(fn()=>$call('user_role',['id'=>$target,'role'=>'public']),InvalidArgumentException::class,'invalid role');
 foreach(['1x',0,-1,true,[], '18446744073709551616'] as $id)rejected(fn()=>$call('user_activate',['id'=>$id]),InvalidArgumentException::class,'invalid id');
 rejected(fn()=>$call('user_activate',['id'=>'18446744073709551615']),OutOfBoundsException::class,'unknown id');
 rejected(fn()=>$call('user_deactivate',['id'=>$actor['id']]),DomainException::class,'self deactivate blocked');
 rejected(fn()=>$call('user_role',['id'=>$actor['id'],'role'=>'viewer']),DomainException::class,'self demotion blocked');
 rejected(fn()=>account_guard(['id'=>'2'],['id'=>'1','role'=>'admin','active'=>1],'viewer',true,1),DomainException::class,'last admin demotion guard');
 rejected(fn()=>account_guard(['id'=>'2'],['id'=>'1','role'=>'admin','active'=>1],'admin',false,1),DomainException::class,'last admin deactivate guard');
 $call('user_role',['id'=>$target,'role'=>'admin']);check($get()['role']==='admin'&&$sessions()===0,'role change revokes sessions');
 $call('user_role',['id'=>$target,'role'=>'viewer']);check($get()['role']==='viewer','demotion');
 $q=$db->prepare('INSERT INTO user_sessions(token_hash,user_id,expires_at) VALUES(?,?,DATE_ADD(UTC_TIMESTAMP(),INTERVAL 1 HOUR))');$q->execute([$tokens['viewer'],$target]);
 $call('user_deactivate',['id'=>$target]);check(!(bool)$get()['active']&&$sessions()===0,'deactivate revokes sessions');
 $call('user_activate',['id'=>$target]);check((bool)$get()['active'],'activate');
 $q->execute([$tokens['viewer'],$target]);$call('user_revoke',['id'=>$target]);check($sessions()===0&&(bool)$get()['active'],'revoke keeps account active');
 $created=$call('create_user',['username'=>$prefix.'_new','role'=>'viewer']);$ids['new']=$created['id'];check(isset($created['password']),'create account');
 $secret='Test-'.bin2hex(random_bytes(12));
 $oldHashQuery=$db->prepare('SELECT password_hash FROM users WHERE id=?');$oldHashQuery->execute([$target]);$oldHash=$oldHashQuery->fetchColumn();
 rejected(fn()=>$call('reset_password',['id'=>$target,'password'=>'short','repeat'=>'short']),InvalidArgumentException::class,'short password blocked');
 rejected(fn()=>$call('reset_password',['id'=>$target,'password'=>$secret,'repeat'=>$secret.'x']),InvalidArgumentException::class,'password mismatch blocked');
 rejected(fn()=>$call('reset_password',['id'=>$actor['id'],'password'=>$secret,'repeat'=>$secret]),DomainException::class,'self reset blocked');
 $q=$db->prepare('INSERT INTO user_sessions(token_hash,user_id,expires_at) VALUES(?,?,DATE_ADD(UTC_TIMESTAMP(),INTERVAL 1 HOUR))');$q->execute([$tokens['viewer'],$target]);
 $reset=$call('reset_password',['id'=>$target,'password'=>$secret,'repeat'=>$secret]);
 $oldHashQuery->execute([$target]);$newHash=$oldHashQuery->fetchColumn();
 check(password_verify($secret,$newHash)&&$newHash!==$oldHash&&!isset($reset['password'])&&$sessions()===0,'manual reset updates hash and revokes sessions without echoing password');
 rejected(fn()=>$call('user_rename',['id'=>$target,'username'=>$prefix.'_admin']),DomainException::class,'duplicate username blocked');
 rejected(fn()=>$call('user_rename',['id'=>$target,'username'=>'bad name']),InvalidArgumentException::class,'invalid username blocked');
 $renamed=$prefix.'_renamed';$call('user_rename',['id'=>$target,'username'=>$renamed]);
 $q=$db->prepare('SELECT username FROM users WHERE id=?');$q->execute([$target]);check($q->fetchColumn()===$renamed&&$get()['role']==='viewer'&&(bool)$get()['active'],'rename preserves account');
 rejected(fn()=>$call('user_delete',['id'=>$target]),InvalidArgumentException::class,'delete confirmation required');
 rejected(fn()=>$call('user_delete',['id'=>$actor['id'],'confirm'=>true]),DomainException::class,'self delete blocked');
 $q=$db->prepare('INSERT INTO user_sessions(token_hash,user_id,expires_at) VALUES(?,?,DATE_ADD(UTC_TIMESTAMP(),INTERVAL 1 HOUR))');$q->execute([$tokens['viewer'],$target]);
 $call('user_delete',['id'=>$target,'confirm'=>true]);check(!$get()&&$sessions()===0,'delete account revokes sessions');
 rejected(fn()=>$call('user_delete',['id'=>$target,'confirm'=>true]),OutOfBoundsException::class,'deleted account missing');
 $q=$db->prepare("SELECT before_data,after_data FROM audit_log WHERE entity='users' AND user_id=?");$q->execute([$actor['id']]);$audit=json_encode($q->fetchAll());check($audit!==false&&!str_contains($audit,$secret)&&!str_contains($audit,$tokens['viewer'])&&!str_contains($audit,'password_hash'),'audit excludes secrets');
}finally{
 if(isset($ids['admin'])){$q=$db->prepare('DELETE FROM audit_log WHERE user_id=?');$q->execute([$ids['admin']]);}
 foreach($ids as $id){$q=$db->prepare('DELETE FROM users WHERE id=?');$q->execute([$id]);}
}
