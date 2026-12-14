(()=>{
'use strict';

const minutes=value=>{
  if(!value)return null;
  const [h,m]=String(value).split(':').map(Number);
  return Number.isFinite(h)&&Number.isFinite(m)?h*60+m:null;
};
const partDuration=part=>{
  let start=minutes(part.start),end=minutes(part.end);
  if(start==null||end==null)return null;
  start+=(Number(part.startDayOffset)||0)*1440;
  end+=(Number(part.startDayOffset)||0)*1440;
  if(end<start)end+=1440;
  return end-start;
};
const performanceLabel=part=>{
  const line=part.line||'';
  if(part.order)return `${line||'—'}/${part.order}`;
  return line||'—';
};
function occurrences(db,vehicleId){
  const id=String(vehicleId);
  const out=[];
  for(const shift of db.shifts||[]){
    for(const part of shift.parts||[]){
      if(part.frontVehicle!==id&&part.rearVehicle!==id)continue;
      out.push({
        vehicleId:id,
        date:shift.date,
        year:String(shift.date||'').slice(0,4),
        shift,
        part,
        performance:performanceLabel(part),
        duration:partDuration(part),
        km:part.km,
        photos:Array.isArray(part.photos)?part.photos.filter(p=>(p.vehicleIds||[]).includes(id)):[]
      });
    }
  }
  return out.sort((a,b)=>b.date.localeCompare(a.date)||Number(b.part.partNo)-Number(a.part.partNo));
}
function summary(rows){
  const kmMetric=window.TramStatsShared.measure(rows.map(row=>row.km));
  const durationMetric=window.TramStatsShared.measure(rows.map(row=>row.duration));
  return {
    count:rows.length,
    km:kmMetric.value,duration:durationMetric.value,kmMetric,durationMetric
  };
}
function yearly(rows){
  const grouped=new Map();
  for(const row of rows){
    if(!row.year)continue;
    if(!grouped.has(row.year))grouped.set(row.year,[]);
    grouped.get(row.year).push(row);
  }
  return [...grouped.entries()]
    .map(([year,items])=>({year,rows:items,...summary(items)}))
    .filter(item=>item.count>0)
    .sort((a,b)=>b.year.localeCompare(a.year));
}
function byVehicle(db){
  const map=new Map();
  for(const vehicle of db.tables?.vehicles||[]){
    const rows=occurrences(db,vehicle.id);
    if(!rows.length)continue;
    map.set(vehicle.id,{vehicle,rows,summary:summary(rows),years:yearly(rows)});
  }
  return map;
}
function daysAgo(iso,now=new Date()){
  if(!iso)return null;
  const date=new Date(`${iso}T12:00:00`);
  const today=new Date(now.getFullYear(),now.getMonth(),now.getDate(),12);
  return Math.round((today-date)/86400000);
}
function calendarAge(iso,now=new Date()){
  if(!iso)return '';
  const [y,m,d]=iso.split('-').map(Number);
  const target=Date.UTC(now.getFullYear(),now.getMonth(),now.getDate());
  const start=Date.UTC(y,m-1,d);if(!Number.isFinite(start)||start>target)return '';
  if(start===target)return 'dnes';if(target-start===86400000)return 'včera';
  const at=months=>{const a=new Date(Date.UTC(y,m-1+months,1));const last=new Date(Date.UTC(a.getUTCFullYear(),a.getUTCMonth()+1,0)).getUTCDate();return Date.UTC(a.getUTCFullYear(),a.getUTCMonth(),Math.min(d,last));};
  let months=(now.getFullYear()-y)*12+now.getMonth()-(m-1);while(at(months)>target)months--;
  const values=[Math.floor(months/12),months%12,Math.round((target-at(months))/86400000)];
  const words=[['rok','roky','let'],['měsíc','měsíce','měsíců'],['den','dny','dní']];
  return values.map((n,i)=>n?n+' '+words[i][n===1?0:n>=2&&n<=4?1:2]:'').filter(Boolean).join(' ');
}
function lineStats(rows){
 const map=new Map();
 for(const row of rows){
   const entries=(row.part.lineParts||[]).filter(e=>e.line);
   const codes=[...new Set(entries.length?entries.map(e=>e.line):String(row.part.line||'').split('+').filter(Boolean))];
   for(const code of codes){
     const x=map.get(code)||{name:code,count:0,kmItems:[],timeItems:[]};x.count++;
     const kms=entries.filter(e=>e.line===code).map(e=>e.km);
     x.kmItems.push(codes.length===1&&row.km!=null?row.km:kms.length&&kms.every(k=>typeof k==='number'&&Number.isFinite(k))?kms.reduce((a,b)=>a+b,0):null);
     x.timeItems.push(codes.length===1?row.duration:null);map.set(code,x);
   }
 }
 return [...map.values()].map(x=>({...x,kmMetric:window.TramStatsShared.measure(x.kmItems),durationMetric:window.TramStatsShared.measure(x.timeItems)})).sort((a,b)=>a.name.localeCompare(b.name,'cs',{numeric:true}));
}
function pairStats(rows,id){
 const map=new Map();
 for(const row of rows){
   const other=row.part.frontVehicle===id?row.part.rearVehicle:row.part.frontVehicle;
   if(!other||other===id)continue;
   if(!map.has(other))map.set(other,[]);map.get(other).push(row);
 }
 return [...map].map(([name,items])=>({name,...summary(items)})).sort((a,b)=>b.count-a.count||a.name.localeCompare(b.name,'cs',{numeric:true}));
}
window.TramStatsVehicleDomain={calendarAge,lineStats,pairStats,occurrences,summary,yearly,byVehicle,partDuration,performanceLabel,daysAgo};
})();
