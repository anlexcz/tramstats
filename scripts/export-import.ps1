param([Parameter(Mandatory=$true)][string]$Workbook,[string]$Output="$env:USERPROFILE\Downloads\tramstats-import.sql")
$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.IO.Compression.FileSystem
$zip=[IO.Compression.ZipFile]::OpenRead((Resolve-Path $Workbook).Path)
function ReadXml($path) {
  $entry=$zip.GetEntry($path)
  if(!$entry){throw "Missing ZIP entry: $path"}
  $reader=[IO.StreamReader]::new($entry.Open())
  try { [xml]$reader.ReadToEnd() } finally {$reader.Dispose()}
}
function Nodes($x,$name){ $x.SelectNodes("//*[local-name()='$name']") }
function CellText($c) {
  $v=$c.SelectSingleNode("./*[local-name()='v']")
  if($c.t -eq 'inlineStr'){return (($c.SelectNodes(".//*[local-name()='t']") | ForEach-Object {$_.InnerText}) -join '')}
  if(!$v){return ''}
  if($c.t -eq 's'){return $shared[[int]$v.InnerText]}
  if($c.t -eq 'e'){throw "Spreadsheet error in $($c.r)"}
  return $v.InnerText
}
function Identifier($s){ return ([char]96)+$s+([char]96) }
function Literal($s,$col){
  if($null -eq $s -or $s -eq ''){return 'NULL'}
  if($col -in @('date','shift_date','valid_from','valid_to','anchor_date')){
    if($s -match '^\d+(\.\d+)?$'){$s=[datetime]::FromOADate([double]::Parse($s,[cultureinfo]::InvariantCulture)).ToString('yyyy-MM-dd')}
    if($s -notmatch '^\d{4}-\d{2}-\d{2}$'){throw "Invalid date: $s"}
  }
  if($col -in @('start_time','end_time')){
    if($s -match '^\d+(\.\d+)?$'){$s=[timespan]::FromDays([double]::Parse($s,[cultureinfo]::InvariantCulture)).ToString('hh\:mm\:ss')}
    if($s -notmatch '^\d{1,2}:\d{2}(:\d{2})?$'){throw "Invalid time: $s"}
  }
  if($col -eq 'taken_at' -and $s -match '^\d+(\.\d+)?$'){$s=[datetime]::FromOADate([double]::Parse($s,[cultureinfo]::InvariantCulture)).ToString('yyyy-MM-dd HH:mm:ss')}
  if($col -in @('km','latitude','longitude')){$s=$s.Replace(',','.'); if($s -notmatch '^-?\d+(\.\d+)?$'){throw "Invalid decimal: $s"}}
  if($col -eq 'is_snack'){switch -Regex ($s){'^(TRUE|1)$'{return '1'} '^(FALSE|0)$'{return '0'} default{throw "Invalid boolean: $s"}}}
  $hex=[BitConverter]::ToString([Text.Encoding]::UTF8.GetBytes([string]$s)).Replace('-','')
  return "CONVERT(UNHEX('$hex') USING utf8mb4)"
}
function InsertRow($table,$cols,$values){
  $ident=($cols | ForEach-Object {Identifier $_}) -join ','
  $lits=for($i=0;$i -lt $cols.Count;$i++){Literal $values[$i] $cols[$i]}
  "INSERT INTO $(Identifier $table) ($ident) VALUES ($($lits -join ','));"
}
try {
  $shared=@()
  if($zip.GetEntry('xl/sharedStrings.xml')){$shared=@(Nodes (ReadXml 'xl/sharedStrings.xml') 'si' | ForEach-Object {($_.SelectNodes(".//*[local-name()='t']") | ForEach-Object {$_.InnerText}) -join ''})}
  $wb=ReadXml 'xl/workbook.xml'
  $rels=ReadXml 'xl/_rels/workbook.xml.rels'
  $paths=@{}
  foreach($rel in (Nodes $rels 'Relationship')){$target=[string]$rel.Target; if($target.StartsWith('/')){$target=$target.TrimStart('/')}else{$target="xl/$target"};$paths[[string]$rel.Id]=$target}
  $sheetPaths=@{}
  foreach($s in (Nodes $wb 'sheet')){$rid=$s.GetAttribute('id','http://schemas.openxmlformats.org/officeDocument/2006/relationships');$sheetPaths[[string]$s.name]=$paths[$rid]}
  $spec=[ordered]@{
    shift_types='code,name';depots='code,name';lines='code,alias,name';vehicles='id,type,family';shifts='date,shift_type,depot,split_seq,note';shift_parts='shift_date,part_no,course,order_no,vehicle_type,front_vehicle,rear_vehicle,start_time,end_time,start_day_offset,km,note';shift_part_lines='shift_date,part_no,seq,line,km';breaks='shift_date,break_no,start_time,end_time,start_day_offset,from_place,to_place,note';shift_courses='shift_date,course,is_snack';rosters='id,name,valid_from,valid_to,anchor_date,cycle_length';roster_days='roster_id,day_no,roster_code';tags='id,code,name';shift_part_tags='shift_date,part_no,tag_id';photos='id,original_file,taken_at,latitude,longitude,description';photo_variants='photo_id,variant,file,width,height,size_bytes';shift_photos='shift_date,photo_id,sort_order';shift_part_photos='shift_date,part_no,photo_id';vehicle_photos='vehicle_id,photo_id'
  }
  $data=@{}
  foreach($name in $spec.Keys){
    if(!$sheetPaths.ContainsKey($name)){throw "Missing sheet $name"}
    $cols=$spec[$name].Split(',')
    $rows=[Collections.Generic.List[object]]::new()
    $headerSeen=$false
    foreach($row in (Nodes (ReadXml $sheetPaths[$name]) 'row')){
      $values=[string[]]::new($cols.Count)
      foreach($c in $row.SelectNodes("./*[local-name()='c']")){
        $letters=([string]$c.r -replace '\d','')
        $idx=0;foreach($ch in $letters.ToCharArray()){$idx=$idx*26+([int]$ch-64)}
        if($idx -ge 1 -and $idx -le $cols.Count){
          $value=[string](CellText $c)
          $column=$cols[$idx-1]
          if(($name -eq 'vehicles' -and $column -eq 'id') -or $column -in @('front_vehicle','rear_vehicle','vehicle_id')){
            $value=$value.Trim()
            if($value -match '^\d+(\.\d+)?([Ee][+-]?\d+)?
      }
      if([int]$row.r -eq 1){if(($values -join ',') -cne $spec[$name]){throw "Unexpected header in $name"};$headerSeen=$true;continue}
      if(@($values | Where-Object { -not [string]::IsNullOrWhiteSpace($_) }).Count -eq 0){continue}
      if([string]::IsNullOrWhiteSpace($values[0])){throw "Missing key in $name row $($row.r); populated columns: $($(for($i=0;$i -lt $cols.Count;$i++){if(-not [string]::IsNullOrWhiteSpace($values[$i])){$cols[$i]}}) -join ', ')"}
      $rows.Add($values)
    }
    if(!$headerSeen){throw "Missing header in $name"}
    $data[$name]=$rows
    Write-Host "$name : $($rows.Count)"
  }
  $vehicleIds=@{};$types=@{}
  foreach($v in $data.vehicles){$vehicleIds[[string]$v[0]]=$true;if($types.ContainsKey($v[1]) -and $types[$v[1]] -cne $v[2]){throw "Conflicting vehicle family: $($v[1])"};$types[$v[1]]=$v[2]}
  $missing=@{}
  foreach($p in $data.shift_parts){foreach($idx in @(5,6)){if($p[$idx] -and !$vehicleIds.ContainsKey([string]$p[$idx])){$missing[[string]$p[$idx]]=$p[4]}}}
  if($missing.Count){Write-Host ("Unmatched vehicle IDs: " + (($missing.Keys | Sort-Object) -join ", "))}
  foreach($id in $missing.Keys){if($id -eq '9297' -and $missing[$id] -eq '15T' -and $types['15T'] -eq '15T'){Write-Warning 'Adding 9297 as 15T from recorded shift part 2026-11-03/5; source catalog lacks this vehicle.';$data.vehicles.Add([string[]]@('9297','15T','15T'))}else{throw "Unresolved vehicle reference: $id"}}
  $sql=[Collections.Generic.List[string]]::new()
  $sql.Add('SET NAMES utf8mb4;')
  $sql.Add('SET SESSION sql_mode = ''STRICT_ALL_TABLES,NO_ZERO_DATE,NO_ZERO_IN_DATE,ERROR_FOR_DIVISION_BY_ZERO'';')
  $sql.Add('START TRANSACTION;')
  foreach($name in $spec.Keys){
    if($name -eq 'vehicles'){foreach($t in ($types.Keys | Sort-Object)){$sql.Add((InsertRow 'vehicle_types' @('code','family') @($t,$types[$t])))}}
    foreach($r in $data[$name]){$sql.Add((InsertRow $name ($spec[$name].Split(',')) $r))}
  }
  $sql.Add('COMMIT;')
  [IO.File]::WriteAllLines($Output,$sql,[Text.UTF8Encoding]::new($false))
  Write-Host "SQL written: $Output"
} finally {$zip.Dispose()}
){
              $number=[decimal]::Parse($value,[Globalization.NumberStyles]::Float,[cultureinfo]::InvariantCulture)
              if($number -eq [decimal]::Truncate($number)){$value=$number.ToString('0',[cultureinfo]::InvariantCulture)}
            }
          }
          $values[$idx-1]=$value
        }
      }
      if([int]$row.r -eq 1){if(($values -join ',') -cne $spec[$name]){throw "Unexpected header in $name"};$headerSeen=$true;continue}
      if(@($values | Where-Object { -not [string]::IsNullOrWhiteSpace($_) }).Count -eq 0){continue}
      if([string]::IsNullOrWhiteSpace($values[0])){throw "Missing key in $name row $($row.r); populated columns: $($(for($i=0;$i -lt $cols.Count;$i++){if(-not [string]::IsNullOrWhiteSpace($values[$i])){$cols[$i]}}) -join ', ')"}
      $rows.Add($values)
    }
    if(!$headerSeen){throw "Missing header in $name"}
    $data[$name]=$rows
    Write-Host "$name : $($rows.Count)"
  }
  $vehicleIds=@{};$types=@{}
  foreach($v in $data.vehicles){$vehicleIds[$v[0]]=$true;if($types.ContainsKey($v[1]) -and $types[$v[1]] -cne $v[2]){throw "Conflicting vehicle family: $($v[1])"};$types[$v[1]]=$v[2]}
  $missing=@{}
  foreach($p in $data.shift_parts){foreach($idx in @(5,6)){if($p[$idx] -and !$vehicleIds.ContainsKey($p[$idx])){$missing[$p[$idx]]=$p[4]}}}
  foreach($id in $missing.Keys){if($id -eq '9297' -and $missing[$id] -eq '15T' -and $types['15T'] -eq '15T'){Write-Warning 'Adding 9297 as 15T from recorded shift part 2026-11-03/5; source catalog lacks this vehicle.';$data.vehicles.Add([string[]]@('9297','15T','15T'))}else{throw "Unresolved vehicle reference: $id"}}
  $sql=[Collections.Generic.List[string]]::new()
  $sql.Add('SET NAMES utf8mb4;')
  $sql.Add('SET SESSION sql_mode = ''STRICT_ALL_TABLES,NO_ZERO_DATE,NO_ZERO_IN_DATE,ERROR_FOR_DIVISION_BY_ZERO'';')
  $sql.Add('START TRANSACTION;')
  foreach($name in $spec.Keys){
    if($name -eq 'vehicles'){foreach($t in ($types.Keys | Sort-Object)){$sql.Add((InsertRow 'vehicle_types' @('code','family') @($t,$types[$t])))}}
    foreach($r in $data[$name]){$sql.Add((InsertRow $name ($spec[$name].Split(',')) $r))}
  }
  $sql.Add('COMMIT;')
  [IO.File]::WriteAllLines($Output,$sql,[Text.UTF8Encoding]::new($false))
  Write-Host "SQL written: $Output"
} finally {$zip.Dispose()}
