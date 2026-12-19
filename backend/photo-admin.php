<?php
declare(strict_types=1);
require_once __DIR__.'/photo-admin-storage.php';
require_once __DIR__.'/photo-location.php';
function photo_admin_id(mixed $v):string {
    if((!is_string($v)&&!is_int($v))||!preg_match('/^[1-9][0-9]{0,19}$/D',(string)$v))throw new InvalidArgumentException('Neplatné ID.');
    return (string)$v;
}
function photo_admin_detail(PDO $db,string $id):array {
    $q=$db->prepare("SELECT id,original_name,mime,size_bytes,width,height,taken_at,taken_at_source,utc_offset_minutes,time_zone,latitude,longitude,orientation,stop_name,description,auto_match_enabled FROM photos WHERE id=? AND status='ready'");$q->execute([$id]);$p=$q->fetch(PDO::FETCH_ASSOC);
    if(!$p)throw new InvalidArgumentException('Fotografie neexistuje.');
    $p['id']=(string)$p['id'];
    $hasOverride=(bool)$db->query("SELECT COUNT(*) FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='photos' AND column_name='vehicle_override'")->fetchColumn();
    $p['vehicle_override_available']=$hasOverride;
    if($hasOverride){$q=$db->prepare('SELECT vehicle_override FROM photos WHERE id=?');$q->execute([$id]);$p['vehicle_override']=(int)$q->fetchColumn();}

    if(photo_location_enabled($db)){
        $q=$db->prepare('SELECT location_source,location_distance_m,location_ref FROM photos WHERE id=?');$q->execute([$id]);$p+= $q->fetch(PDO::FETCH_ASSOC);
        if($p['latitude']!==null&&$p['longitude']!==null){[$stops,$depots]=photo_location_data();$p['location_candidates']=photo_location_candidates((float)$p['latitude'],(float)$p['longitude'],$stops,$depots);$p['location_candidate']=$p['location_candidates'][0]??null;}
    }
    $q=$db->prepare('SELECT shift_date,source FROM shift_photos WHERE photo_id=? ORDER BY shift_date');$q->execute([$id]);$p['shifts']=$q->fetchAll(PDO::FETCH_ASSOC);
    $q=$db->prepare('SELECT p.id AS part_id,p.shift_date,p.part_no,p.start_time,p.end_time,p.front_vehicle,p.rear_vehicle,p.order_no,(SELECT GROUP_CONCAT(sl.line ORDER BY sl.seq SEPARATOR \'+\') FROM shift_part_lines sl WHERE sl.shift_date=p.shift_date AND sl.part_no=p.part_no) AS line_codes,l.source FROM shift_part_photos l JOIN shift_parts p ON p.id=l.part_id WHERE l.photo_id=? ORDER BY p.shift_date,p.part_no');$q->execute([$id]);$p['parts']=$q->fetchAll(PDO::FETCH_ASSOC);
    foreach($p['parts'] as &$r){$r['part_id']=(string)$r['part_id'];$r['lines']=$r['line_codes']??null;unset($r['line_codes']);}unset($r);
    $q=$db->prepare('SELECT vehicle_id,source FROM vehicle_photos WHERE photo_id=? ORDER BY vehicle_id');$q->execute([$id]);$p['vehicles']=$q->fetchAll(PDO::FETCH_ASSOC);
    $q=$db->prepare('SELECT variant,width,height,size_bytes,mime FROM photo_variants WHERE photo_id=? ORDER BY variant');$q->execute([$id]);$p['variants']=$q->fetchAll(PDO::FETCH_ASSOC);
    $p['original']=photo_media_url($id,'orig');$p['web']=photo_media_url($id,'web');$p['revision']=hash('sha256',json_encode($p,JSON_THROW_ON_ERROR));return $p;
}
function photo_admin_candidates(PDO $db,mixed $date):array {
    $date=record_value('date',$date,true);
    $q=$db->prepare('SELECT date FROM shifts WHERE date=?');$q->execute([$date]);$exists=(bool)$q->fetchColumn();
    $q=$db->prepare('SELECT id AS part_id,part_no,start_time,end_time,front_vehicle,rear_vehicle FROM shift_parts WHERE shift_date=? ORDER BY part_no');$q->execute([$date]);$rows=$q->fetchAll(PDO::FETCH_ASSOC);
    foreach($rows as &$r)$r['part_id']=(string)$r['part_id'];unset($r);
    return ['exists'=>$exists,'parts'=>$rows];
}
function photo_admin_save(PDO $db,array $body):void {
    $moves=[];
    try{
        $id=photo_admin_id($body['id']??null);$db->beginTransaction();
        $q=$db->prepare("SELECT id FROM photos WHERE id=? AND status='ready' FOR UPDATE");$q->execute([$id]);if(!$q->fetchColumn())throw new InvalidArgumentException('Fotografie neexistuje.');
        $old=photo_admin_detail($db,$id);
        if(!is_string($body['revision']??null)||!hash_equals($old['revision'],$body['revision'])){$db->rollBack();respond(409,['ok'=>false,'error'=>'Fotografie byla mezitím změněna. Načtěte detail znovu.']);}
        $mode=$body['mode']??'keep';if(!in_array($mode,['keep','auto','none','shift','part'],true))throw new InvalidArgumentException('Neplatný režim párování.');
        $stop=record_value('stop_name',array_key_exists('stop_name',$body)?$body['stop_name']:$old['stop_name'],false);
        if($stop!==null&&(!preg_match('//u',$stop)||preg_match_all('/./us',$stop)>150))throw new InvalidArgumentException('Místo je příliš dlouhé nebo neplatné.');
        $desc=record_value('description',array_key_exists('description',$body)?$body['description']:$old['description'],false);
        $vehicles=$body['manual_vehicles']??null;
        $override=$body['vehicle_override']??null;
        if($override!==null&&(!is_bool($override)||!$old['vehicle_override_available']||$vehicles===null))throw new InvalidArgumentException('Ruční přepsání vozů vyžaduje migraci 006 a seznam vozů.');
        if($override===false)$vehicles=[];

        if($vehicles!==null){
            if(!is_array($vehicles)||!array_is_list($vehicles)||count($vehicles)>50)throw new InvalidArgumentException('Neplatný seznam vozů.');
            $vehicles=array_unique(array_map(static fn($v)=>record_value('vehicle_id',$v,true),$vehicles));$q=$db->prepare('SELECT id FROM vehicles WHERE id=?');
            foreach($vehicles as $v){$q->execute([$v]);if($q->fetchColumn()===false)throw new InvalidArgumentException('Neznámý vůz: '.$v);}
        }
        if($mode==='shift'){$date=record_value('date',$body['shift_date']??null,true);if(!photo_admin_candidates($db,$date)['exists'])throw new InvalidArgumentException('Směna neexistuje.');}
        if($mode==='part'){$part=photo_admin_id($body['part_id']??null);$q=$db->prepare('SELECT id FROM shift_parts WHERE id=?');$q->execute([$part]);if(!$q->fetchColumn())throw new InvalidArgumentException('Část neexistuje.');}
        if(array_key_exists('taken_at',$body)){
            $taken=$body['taken_at'];
            if(!is_string($taken)&&$taken!==null)throw new InvalidArgumentException('Neplatný čas pořízení.');
            $taken=$taken===null||$taken===''?null:str_replace('T',' ',$taken);
            if($taken!==null){
                if(strlen($taken)===16)$taken.=':00';
                $dt=DateTimeImmutable::createFromFormat('!Y-m-d H:i:s',$taken,new DateTimeZone('UTC'));
                if(!$dt||$dt->format('Y-m-d H:i:s')!==$taken||(int)substr($taken,0,4)<1000)throw new InvalidArgumentException('Neplatný čas pořízení.');
            }
            if($taken!==$old['taken_at'])photo_admin_change_time($db,$id,$taken,$moves);
        }
        $q=$db->prepare('UPDATE photos SET stop_name=?,description=? WHERE id=?');$q->execute([$stop,$desc,$id]);
        if(isset($body['location_choice'])){
            $choice=$body['location_choice'];$v=null;
            if(!is_array($choice)||!is_string($choice['source']??null)||!is_string($choice['ref']??null))throw new InvalidArgumentException('Neplatný výběr místa.');
            foreach($old['location_candidates']??[] as $candidate)if($candidate['source']===$choice['source']&&$candidate['ref']===$choice['ref']){$v=$candidate;break;}
            if(!$v||$stop!==$v['name'])throw new InvalidArgumentException('Návrh místa již není platný. Vyhledejte místo znovu.');
            // Choosing a candidate is an explicit manual correction, preserved by later recalculations.
            $q=$db->prepare("UPDATE photos SET stop_name=?,location_source='manual',location_distance_m=?,location_ref=? WHERE id=?");$q->execute([$v['name'],$v['distance'],$v['ref'],$id]);
        }elseif(($body['location_auto']??false)===true){
            if(!photo_location_enabled($db))throw new InvalidArgumentException('Vyžaduje migraci 005.');
            if(empty($old['location_candidate'])||$old['location_candidate']['suggestion'])throw new InvalidArgumentException('Jednoznačné automatické místo není dostupné.');
            $v=$old['location_candidate'];$q=$db->prepare('UPDATE photos SET stop_name=?,location_source=?,location_distance_m=?,location_ref=? WHERE id=?');$q->execute([$v['name'],$v['source'],$v['distance'],$v['ref'],$id]);
        }elseif(photo_location_enabled($db)&&$stop!==$old['stop_name']){
            $q=$db->prepare("UPDATE photos SET location_source='manual',location_distance_m=NULL,location_ref=NULL WHERE id=?");$q->execute([$id]);
        }
        if($mode!=='keep'){
            foreach(['shift_part_photos','shift_photos'] as $table){$q=$db->prepare("DELETE FROM $table WHERE photo_id=?");$q->execute([$id]);}
            $q=$db->prepare('UPDATE photos SET auto_match_enabled=? WHERE id=?');$q->execute([$mode==='none'?0:1,$id]);
            if($mode==='shift'){$q=$db->prepare("INSERT INTO shift_photos(shift_date,photo_id,source) VALUES(?,?,'manual')");$q->execute([$date,$id]);}
            if($mode==='part'){$q=$db->prepare("INSERT INTO shift_part_photos(part_id,photo_id,source) VALUES(?,?,'manual')");$q->execute([$part,$id]);}
        }
        if($override!==null){$q=$db->prepare('UPDATE photos SET vehicle_override=? WHERE id=?');$q->execute([$override?1:0,$id]);}
        if($vehicles!==null){
            $q=$db->prepare("DELETE FROM vehicle_photos WHERE photo_id=? AND source='manual'");$q->execute([$id]);
            $q=$db->prepare("INSERT INTO vehicle_photos(vehicle_id,photo_id,source) VALUES(?,?,'manual') ON DUPLICATE KEY UPDATE source='manual'");foreach($vehicles as $v)$q->execute([$v,$id]);
        }
        photo_reconcile($db,$id);$result=photo_admin_detail($db,$id);$db->commit();respond(200,['ok'=>true,'photo'=>$result]);
    }catch(Throwable $e){if($db->inTransaction())$db->rollBack();photo_admin_restore_moves($moves);if(!$e instanceof InvalidArgumentException)error_log($e->getMessage());respond($e instanceof InvalidArgumentException?400:500,['ok'=>false,'error'=>$e instanceof InvalidArgumentException?$e->getMessage():'Uložení fotografie selhalo.']);}
}

/** Atomic, explicitly scoped batch edits. No capture-time or filesystem changes. */
function photo_admin_batch(PDO $db,array $body):void {
    try{
        $ids=$body['ids']??null;$op=$body['operation']??null;
        if(!is_array($ids)||!array_is_list($ids)||count($ids)<1||count($ids)>100||($body['confirm']??false)!==true)throw new InvalidArgumentException('Potvrďte výběr 1 až 100 fotografií.');
        if(!in_array($op,['place','description','vehicles','shift','auto_place','auto_vehicles','auto_shift'],true))throw new InvalidArgumentException('Neplatná hromadná akce.');
        $ids=array_values(array_unique(array_map('photo_admin_id',$ids)));sort($ids,SORT_STRING);
        $db->beginTransaction();
        $q=$db->prepare("SELECT id FROM photos WHERE id=? AND status='ready' FOR UPDATE");
        foreach($ids as $id){$q->execute([$id]);if(!$q->fetchColumn())throw new InvalidArgumentException('Fotografie neexistuje: '.$id);}
        $value=$body['value']??null;
        if(in_array($op,['place','description'],true)){
            if(!array_key_exists('value',$body)||!is_string($value)||!preg_match('//u',$value))throw new InvalidArgumentException('Neplatný text.');
            $value=record_value($op==='place'?'stop_name':'description',$value,false);
            if($op==='place'&&$value!==null&&preg_match_all('/./us',$value)>150)throw new InvalidArgumentException('Místo je příliš dlouhé.');
        }
        if(in_array($op,['place','auto_place'],true)&&!photo_location_enabled($db))throw new InvalidArgumentException('Vyžaduje migraci 005.');
        if(in_array($op,['vehicles','auto_vehicles'],true)){
            if(!(bool)$db->query("SELECT COUNT(*) FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='photos' AND column_name='vehicle_override'")->fetchColumn())throw new InvalidArgumentException('Vyžaduje migraci 006.');
            $vehicles=$op==='auto_vehicles'?[]:$value;
            if(!is_array($vehicles)||!array_is_list($vehicles)||count($vehicles)>50)throw new InvalidArgumentException('Neplatný seznam vozů.');
            $vehicles=array_unique(array_map(static fn($v)=>record_value('vehicle_id',$v,true),$vehicles));
            $q=$db->prepare('SELECT id FROM vehicles WHERE id=?');foreach($vehicles as $v){$q->execute([$v]);if(!$q->fetchColumn())throw new InvalidArgumentException('Neznámý vůz: '.$v);}
        }
        if($op==='shift'){
            $mode=$body['mode']??null;
            if(!in_array($mode,['none','shift','part'],true))throw new InvalidArgumentException('Neplatný výkon.');
            if($mode!=='none'){
                $date=record_value('date',$body['shift_date']??null,true);$c=photo_admin_candidates($db,$date);
                if(!$c['exists'])throw new InvalidArgumentException('Směna neexistuje.');
                if($mode==='part'){$part=photo_admin_id($body['part_id']??null);if(!in_array($part,array_column($c['parts'],'part_id'),true))throw new InvalidArgumentException('Část nepatří ke směně.');}
            }
        }
        $updated=0;$skipped=[];
        foreach($ids as $id){
            if($op==='place'){$q=$db->prepare("UPDATE photos SET stop_name=?,location_source='manual',location_distance_m=NULL,location_ref=NULL WHERE id=?");$q->execute([$value,$id]);}
            elseif($op==='description'){$q=$db->prepare('UPDATE photos SET description=? WHERE id=?');$q->execute([$value,$id]);}
            elseif($op==='auto_place'){
                $p=photo_admin_detail($db,$id);$v=$p['location_candidate']??null;
                if(!$v||$v['suggestion']){$skipped[]=$id;continue;}
                $q=$db->prepare('UPDATE photos SET stop_name=?,location_source=?,location_distance_m=?,location_ref=? WHERE id=?');$q->execute([$v['name'],$v['source'],$v['distance'],$v['ref'],$id]);
            }elseif(in_array($op,['vehicles','auto_vehicles'],true)){
                $q=$db->prepare('UPDATE photos SET vehicle_override=? WHERE id=?');$q->execute([$op==='vehicles'?1:0,$id]);
                $q=$db->prepare('DELETE FROM vehicle_photos WHERE photo_id=?');$q->execute([$id]);
                $q=$db->prepare("INSERT INTO vehicle_photos(vehicle_id,photo_id,source) VALUES(?,?,'manual')");foreach($vehicles as $v)$q->execute([$v,$id]);
                if($op==='auto_vehicles')photo_reconcile_vehicles($db,$id);
            }else{
                $m=$op==='auto_shift'?'auto':$mode;
                foreach(['shift_part_photos','shift_photos'] as $table){$q=$db->prepare("DELETE FROM $table WHERE photo_id=?");$q->execute([$id]);}
                $q=$db->prepare('UPDATE photos SET auto_match_enabled=? WHERE id=?');$q->execute([$m==='none'?0:1,$id]);
                if($m==='shift'){$q=$db->prepare("INSERT INTO shift_photos(shift_date,photo_id,source) VALUES(?,?,'manual')");$q->execute([$date,$id]);}
                if($m==='part'){$q=$db->prepare("INSERT INTO shift_part_photos(part_id,photo_id,source) VALUES(?,?,'manual')");$q->execute([$part,$id]);}
                photo_reconcile($db,$id);
            }
            $updated++;
        }
        $db->commit();respond(200,['ok'=>true,'updated'=>$updated,'skipped'=>$skipped]);
    }catch(Throwable $e){if($db->inTransaction())$db->rollBack();if(!$e instanceof InvalidArgumentException)error_log($e->getMessage());respond($e instanceof InvalidArgumentException?400:500,['ok'=>false,'error'=>$e instanceof InvalidArgumentException?$e->getMessage():'Hromadná úprava selhala.']);}
}
