<?php
declare(strict_types=1);
// Account changes are serialized by locking users in primary-key order.
function account_id(mixed $value): string {
    if(!is_int($value)&&!is_string($value))throw new InvalidArgumentException('Neplatné ID.');
    $id=(string)$value;
    if(!preg_match('/^[1-9][0-9]{0,19}$/D',$id)||(strlen($id)===20&&strcmp($id,'18446744073709551615')>0))throw new InvalidArgumentException('Neplatné ID.');
    return $id;
}
function account_role(mixed $role): string {
    if(!in_array($role,['admin','viewer'],true))throw new InvalidArgumentException('Neplatná role.');
    return $role;
}
function account_guard(array $actor,array $target,string $role,bool $active,int $admins): void {
    if((string)$actor['id']===(string)$target['id']&&(!$active||$role!=='admin'))throw new DomainException('Vlastní účet nelze deaktivovat ani odebrat jeho administrátorská oprávnění.');
    if($target['role']==='admin'&&(bool)$target['active']&&(!$active||$role!=='admin')&&$admins<=1)throw new DomainException('Musí zůstat alespoň jeden aktivní administrátor.');
}
function account_audit(PDO $db,string $actor,string $action,string $id,?array $before,?array $after): void {
    $q=$db->prepare("INSERT INTO audit_log(user_id,action,entity,entity_key,before_data,after_data) VALUES(?,?,'users',?,?,?)");
    $q->execute([$actor,$action,$id,$before===null?null:json_encode($before,JSON_THROW_ON_ERROR),$after===null?null:json_encode($after,JSON_THROW_ON_ERROR)]);
}
function account_mutate(PDO $db,array $user,string $action,array $body,string $sessionHash): array {
    $create=$action==='create_user';
    $id=$create?null:account_id($body['id']??null);
    $role=in_array($action,['create_user','user_role'],true)?account_role($body['role']??($create?'viewer':null)):null;
    $name=$body['username']??null;
    if(($create||$action==='user_rename')&&(!is_string($name)||!preg_match('/^[A-Za-z0-9_.-]{1,100}$/D',$name)))throw new InvalidArgumentException('Neplatné uživatelské jméno.');
    if(!in_array($action,['create_user','reset_password','user_role','user_activate','user_deactivate','user_revoke','user_rename','user_delete'],true))throw new InvalidArgumentException('Neplatná akce.');
    $password=null;
    if($action==='reset_password'){
        $password=$body['password']??null;
        if(!is_string($password)||strlen($password)<12)throw new InvalidArgumentException('Zadejte heslo o délce alespoň 12 znaků.');
        if(strlen($password)>72)throw new InvalidArgumentException('Heslo je příliš dlouhé. Zkraťte ho.');
        if(str_contains($password,"\0"))throw new InvalidArgumentException('Heslo obsahuje nepovolený znak.');
        if($password!==($body['repeat']??null))throw new InvalidArgumentException('Zadaná hesla se neshodují.');
    }
    if($action==='user_delete'&&($body['confirm']??false)!==true)throw new InvalidArgumentException('Smazání účtu musí být potvrzeno.');
    $actor=(string)$user['id'];
    $db->beginTransaction();
    try {
        $rows=$db->query('SELECT id,username,role,active FROM users ORDER BY id FOR UPDATE')->fetchAll(PDO::FETCH_ASSOC);
        $byId=[];$admins=0;
        foreach($rows as $row){$byId[(string)$row['id']]=$row;if($row['role']==='admin'&&(bool)$row['active'])++$admins;}
        $me=$byId[$actor]??null;
        $q=$db->prepare('SELECT user_id FROM user_sessions WHERE token_hash=? AND user_id=? AND expires_at>UTC_TIMESTAMP() FOR UPDATE');$q->execute([$sessionHash,$actor]);
        if(!$me||$me['role']!=='admin'||!(bool)$me['active']||!$q->fetchColumn())throw new LogicException('Administrátorské přihlášení již není platné.');
        $result=[];
        if($create){
            foreach($rows as $row)if($row['username']===$name)throw new DomainException('Uživatelské jméno již existuje.');
            $password=bin2hex(random_bytes(16));
            $q=$db->prepare('INSERT INTO users(username,password_hash,role) VALUES(?,?,?)');$q->execute([$name,password_hash($password,PASSWORD_DEFAULT),$role]);
            $id=$db->lastInsertId();account_audit($db,$actor,$action,$id,null,['username'=>$name,'role'=>$role,'active'=>true]);
            $result=['password'=>$password,'id'=>$id];
        }else{
            $target=$byId[$id]??null;
            if(!$target)throw new OutOfBoundsException('Účet nebyl nalezen.');
            $before=['username'=>$target['username'],'role'=>$target['role'],'active'=>(bool)$target['active']];
            if($action==='user_delete'){
                account_guard($me,$target,$target['role'],false,$admins);
                $q=$db->prepare('DELETE FROM user_sessions WHERE user_id=?');$q->execute([$id]);$result['revoked']=$q->rowCount();
                $q=$db->prepare('DELETE FROM users WHERE id=?');$q->execute([$id]);
                account_audit($db,$actor,$action,$id,$before,null);
                $db->commit();return $result;
            }
            $after=$before;$revoke=false;
            if($action==='user_rename'){
                foreach($rows as $row)if((string)$row['id']!==$id&&$row['username']===$name)throw new DomainException('Uživatelské jméno již existuje.');
                $after['username']=$name;
            }
            if($action==='user_role')$after['role']=$role;
            if($action==='user_activate')$after['active']=true;
            if($action==='user_deactivate')$after['active']=false;
            account_guard($me,$target,$after['role'],$after['active'],$admins);
            if($after!==$before){
                $q=$db->prepare('UPDATE users SET username=?,role=?,active=? WHERE id=?');$q->execute([$after['username'],$after['role'],$after['active']?1:0,$id]);
                $revoke=$before['role']!==$after['role']||($before['active']&&!$after['active']);
            }
            if($action==='reset_password'){
                if($actor===$id)throw new DomainException('Vlastní heslo změňte v uživatelském menu.');
                $q=$db->prepare('UPDATE users SET password_hash=? WHERE id=?');$q->execute([password_hash($password,PASSWORD_DEFAULT),$id]);$revoke=true;
            }
            if($action==='user_revoke'||$action==='user_deactivate')$revoke=true;
            if($revoke){$q=$db->prepare('DELETE FROM user_sessions WHERE user_id=?');$q->execute([$id]);$result['revoked']=$q->rowCount();}
            account_audit($db,$actor,$action,$id,$before,$after+['revoked'=>$result['revoked']??0]);
        }
        $db->commit();return $result;
    }catch(Throwable $e){if($db->inTransaction())$db->rollBack();throw $e;}
}
