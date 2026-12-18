<?php
declare(strict_types=1);
require_once __DIR__.'/dictionaries.php';
// Shared value validation for the dedicated editors and imports.
function record_value(string $column,mixed $value,bool $required): mixed {
    if($value===''||$value===null){if($required)throw new InvalidArgumentException("Required: $column");return null;}
    if(!is_string($value)&&!is_int($value)&&!is_float($value))throw new InvalidArgumentException("Invalid: $column");
    $v=(string)$value;
    if(in_array($column,['date','shift_date'],true)){
        if(!preg_match('/^\d{4}-\d{2}-\d{2}$/D',$v)||!checkdate((int)substr($v,5,2),(int)substr($v,8,2),(int)substr($v,0,4)))throw new InvalidArgumentException("Invalid date: $column");
    }
    if(in_array($column,['start_time','end_time'],true)&&!preg_match('/^(?:[01]?\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/D',$v))throw new InvalidArgumentException("Invalid time: $column");
    if(in_array($column,['part_no','seq','break_no','split_seq','start_day_offset','sort_order'],true)){
        $min=in_array($column,['start_day_offset','sort_order'],true)?0:1;
        if(!ctype_digit($v)||(int)$v<$min||(int)$v>32767)throw new InvalidArgumentException("Invalid integer: $column");
    }
    if($column==='km'){
        $v=str_replace(',','.',$v);
        if(!preg_match('/^\d{1,7}(?:\.\d{1,3})?$/D',$v))throw new InvalidArgumentException('Invalid km');
    }
    if($column==='is_snack'&&!in_array($v,['0','1'],true))throw new InvalidArgumentException('Invalid is_snack');
    if($column==='status'&&!in_array($v,['planned','cancelled'],true))throw new InvalidArgumentException('Invalid status');
    if($column==='completion_status'&&!in_array($v,['unreviewed','incomplete','complete'],true))throw new InvalidArgumentException('Invalid completion status');
    if($column==='taken_at'){
        $v=str_replace('T',' ',$v);
        if(!preg_match('/^\d{4}-\d{2}-\d{2} [0-2]\d:[0-5]\d(?::[0-5]\d)?$/D',$v))throw new InvalidArgumentException('Invalid photo date');
    }
    if(strlen($v)>65535)throw new InvalidArgumentException("Value too long: $column");
    return $v;
}
