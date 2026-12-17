(()=>{
'use strict';
const Shared=window.TramStatsShared,Domain=window.TramStatsShiftDomain;
const nonLines=new Set(['Z','MJ','JP','73','Š','PLP','So','P13']);
const statisticalLine=(code,meta)=>meta?.category&&meta.category!=='unclassified'?['day','night','replacement','special_service'].includes(meta.category):!nonLines.has(code);
const isoDate=d=>[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
const dayAdd=(s,n)=>{const d=new Date(s+'T12:00:00');d.setDate(d.getDate()+n);return isoDate(d)};
const metric=values=>Shared.measure(values);
const work=Shared.isWorkingShift;
const workShifts=rows=>rows.filter(work);
const parts=rows=>rows.flatMap(s=>(s.parts||[]).map(p=>({...p,shift:s})));
const kmOf=s=>metric(s.parts?.length?s.parts.map(p=>p.km):[null]);
const timeOf=s=>Domain.durationMetric(s);
function aggregate(rows,lineByCode=new Map()){
  const w=workShifts(rows),p=parts(w),lineMap=new Map(),vehicleMap=new Map(),familyMap=new Map(),depotMap=new Map(),typeMap=new Map(),daily=new Map();
  const kmMetric=metric(w.flatMap(s=>s.parts?.length?s.parts.map(x=>x.km):[null]));
  const timeMetric=Shared.measureMetrics(w.map(timeOf));
  for(const s of w){
    const d=daily.get(s.date)||{date:s.date,shifts:0,kmItems:[],timeItems:[]};
    d.shifts++;d.kmItems.push(...(s.parts?.length?s.parts.map(x=>x.km):[null]));d.timeItems.push(timeOf(s));daily.set(s.date,d);
    const ty=s.actualShift||'—';const t=typeMap.get(ty)||{name:window.TramStatsShared.shiftType(ty,s.shiftType).label,shifts:0,kmItems:[],timeItems:[]};
    t.shifts++;t.kmItems.push(...(s.parts?.length?s.parts.map(x=>x.km):[null]));t.timeItems.push(timeOf(s));typeMap.set(ty,t);
    if(s.depot){
      const d=depotMap.get(s.depot)||{name:s.depot,shifts:0,kmItems:[],timeItems:[],lines:new Set()};
      d.shifts++;d.kmItems.push(...(s.parts?.length?s.parts.map(x=>x.km):[null]));d.timeItems.push(timeOf(s));depotMap.set(s.depot,d);
    }
    const dayLines=new Set();
    for(const part of s.parts||[]){
      const distinct=[...new Set([part.frontVehicle,part.rearVehicle].filter(Boolean))];
      for(const id of distinct){
        const v=vehicleMap.get(id)||{name:id,count:0,days:new Set(),kmItems:[],timeItems:[],type:part.frontVehicle===id?part.frontVehicleMeta?.family:part.rearVehicleMeta?.family};
        v.count++;v.days.add(s.date);v.kmItems.push(part.km);v.timeItems.push(window.TramStatsVehicleDomain.partDuration(part));
        vehicleMap.set(id,v);
      }
      const families=new Map();
      for(const id of distinct){const family=(id===part.frontVehicle?part.frontVehicleMeta:part.rearVehicleMeta)?.family||part.vehicleType||null;if(family){if(!families.has(family))families.set(family,[]);families.get(family).push(id);}}
      for(const [family,ids] of families){
        const t=familyMap.get(family)||{name:family,shifts:new Set(),vehicles:new Set(),kmItems:[],timeItems:[]};
        t.shifts.add(s.date);ids.forEach(id=>t.vehicles.add(id));t.kmItems.push(families.size===1&&ids.length===distinct.length?part.km:null);t.timeItems.push(families.size===1&&ids.length===distinct.length?window.TramStatsVehicleDomain.partDuration(part):null);familyMap.set(family,t);
      }
      const entries=part.lineParts||[];
      const valid=entries.filter(x=>x.line&&statisticalLine(x.line,x.lineMeta||lineByCode.get(x.line)));
            for(const e of valid){
        dayLines.add(e.line);
        const l=lineMap.get(e.line)||{name:e.line,shifts:new Set(),parts:new Set(),kmItems:[],vehicles:new Set(),depots:new Set(),first:null,last:null};
        l.shifts.add(s.date);l.parts.add(s.date+'|'+part.partNo);
        // Missing line-level km is unknown, even when the part has a known combined total.
        l.kmItems.push(e.km);
        distinct.forEach(id=>l.vehicles.add(id));if(s.depot)l.depots.add(s.depot);
        if(!l.first||s.date<l.first)l.first=s.date;if(!l.last||s.date>l.last)l.last=s.date;
        lineMap.set(e.line,l);
      }
      if(!entries.length&&part.line){
        // Do not invent line splits when no line association is available.
        for(const line of part.line.split('+').filter(x=>x&&statisticalLine(x,lineByCode.get(x)))){
          dayLines.add(line);
          const l=lineMap.get(line)||{name:line,shifts:new Set(),parts:new Set(),kmItems:[],vehicles:new Set(),depots:new Set(),first:null,last:null};
          l.shifts.add(s.date);l.parts.add(s.date+'|'+part.partNo);
          l.kmItems.push(part.line.includes('+')?null:part.km);
          distinct.forEach(id=>l.vehicles.add(id));if(s.depot)l.depots.add(s.depot);
          if(!l.first||s.date<l.first)l.first=s.date;if(!l.last||s.date>l.last)l.last=s.date;
          lineMap.set(line,l);
        }
      }
    }
    if(s.depot&&depotMap.has(s.depot))dayLines.forEach(l=>depotMap.get(s.depot).lines.add(l));
  }
  return {rows,w,p,lineMap,vehicleMap,familyMap,depotMap,typeMap,daily,
    shifts:w.length,km:kmMetric,time:timeMetric,
    lines:lineMap.size,vehicles:vehicleMap.size};
}
function monthly(a,field='km'){
 const out=new Map();
 for(const [date,row] of a.daily){
   const key=date.slice(0,7),item=out.get(key)||{name:key,shifts:0,kmItems:[],timeItems:[]};
   item.shifts+=row.shifts;item.kmItems.push(...row.kmItems);item.timeItems.push(...row.timeItems);out.set(key,item);
 }
 return [...out.values()].sort((x,y)=>x.name.localeCompare(y.name));
}
function withCoverage(a,from,to){
 if(!from||!to||from>to)return {...a,missingDays:0};
 const observed=new Set(a.rows.filter(s=>s.actualShift).map(s=>s.date));
 let missingDays=0;
 for(let date=from;date<=to;date=dayAdd(date,1))if(!observed.has(date))missingDays++;
 const adjust=m=>missingDays?{...m,complete:false}:a.w.length?m:{value:0,complete:true,known:0,total:0};
 return {...a,missingDays,km:adjust(a.km),time:adjust(a.time)};
}
function alignComparison(current,prior,grain,calendar){
 if(!calendar)return current.map((_,i)=>prior[i]);
 const map=new Map(prior.map(x=>[x.key,x]));
 return current.map(x=>{
  const key=grain==='year'?String(Number(x.key)-1):grain==='month'?String(Number(x.key.slice(0,4))-1)+x.key.slice(4):previousYearDate(x.key);
  return grain==='day'&&key.slice(5)!==x.key.slice(5)?undefined:map.get(key);
 });
}
function previousYearDate(date){
 const year=Number(date.slice(0,4))-1,month=Number(date.slice(5,7)),day=Number(date.slice(8));
 return String(year).padStart(4,'0')+date.slice(4,8)+String(Math.min(day,new Date(year,month,0).getDate())).padStart(2,'0');
}
function cumulativeMonths(a){
 let running=0,known=false,complete=true;
 return monthly(a).map(x=>{const m=metric(x.kmItems);if(m.value!=null){running+=m.value;known=true;}complete=complete&&m.complete;return {name:x.name,value:known?running:null,complete};});
}
function series(a,from,to,grain,field,cumulative=false){
 const keyOf=date=>date.slice(0,grain==='year'?4:grain==='month'?7:10);
 const groups=new Map(),observed=new Set(a.rows.filter(s=>s.actualShift).map(s=>s.date));
 for(const s of a.w){const key=keyOf(s.date);if(!groups.has(key))groups.set(key,[]);groups.get(key).push(s);}
 const out=[];let running=0,known=false,complete=true;
 if(!from||!to||from>to)return out;
 for(let cursor=from;cursor<=to;){
  const key=keyOf(cursor),start=cursor;
  let end=grain==='day'?cursor:grain==='year'?key+'-12-31':key+'-'+String(new Date(Number(key.slice(0,4)),Number(key.slice(5,7)),0).getDate()).padStart(2,'0');
  if(end>to)end=to;
  const rows=(groups.get(key)||[]).filter(s=>s.date>=start&&s.date<=end);
  let missing=0;for(let day=start;day<=end;day=dayAdd(day,1))if(!observed.has(day))missing++;
  let m=field==='shifts'?{value:rows.length,complete:true}:Shared.measureMetrics(rows.map(field==='time'?timeOf:kmOf));
  if(!rows.length)m={value:missing?null:0,complete:!missing};
  if(missing)m={...m,complete:false};
  if(cumulative){if(m.value!=null){running+=m.value;known=true;}complete=complete&&m.complete;m={value:known?running:null,complete};}
  out.push({key,from:start,to:end,...m,missing});
  cursor=dayAdd(end,1);
 }
 return out;
}
const milestoneSteps={km:10000,time:60000,shifts:100,vehicles:50,lines:10};
function milestones(rows){
 const sorted=workShifts(rows).sort((a,b)=>a.date.localeCompare(b.date)),out=[],totals={km:0,time:0,shifts:0,vehicles:0,lines:0},steps=milestoneSteps,seenVehicles=new Set(),seenLines=new Set(),seenFamilies=new Set();
 for(const s of sorted){
  const old={...totals};totals.km+=kmOf(s).value??0;totals.time+=timeOf(s).value??0;totals.shifts++;
  for(const p of s.parts||[]){for(const id of [p.frontVehicle,p.rearVehicle])if(id)seenVehicles.add(id);for(const l of (p.lineParts?.length?p.lineParts:String(p.line||'').split('+').filter(Boolean).map(line=>({line}))))if(l.line&&statisticalLine(l.line,l.lineMeta))seenLines.add(l.line);for(const family of [p.frontVehicle?(p.frontVehicleMeta?.family||p.vehicleType):null,p.rearVehicle?(p.rearVehicleMeta?.family||p.vehicleType):null])if(family&&!seenFamilies.has(family)){seenFamilies.add(family);out.push({kind:'family',value:family,date:s.date});}}
  totals.vehicles=seenVehicles.size;totals.lines=seenLines.size;
  for(const k of Object.keys(steps))for(let v=(Math.floor(old[k]/steps[k])+1)*steps[k];v<=totals[k];v+=steps[k])out.push({kind:k,value:v,date:s.date});
 }
 return out;
}
function shiftAnalysis(a){
 const starts=Array(24).fill(0),ends=Array(24).fill(0),lengths=[],weekdays=Array(7).fill(0),types=new Map(),reserve={only:0,withDrive:0,other:0,minutes:[]},bp={count:0,days:0,minutes:[],available:a.w.every(s=>s.breaksAvailable===true)},times=[];
 let missingStarts=0,missingEnds=0,missingLengths=0;
 for(const s of a.rows){
  if(!s.actualShift)continue;
  const t=Shared.shiftType(s.actualShift,s.shiftType),item=types.get(s.actualShift)||{name:t.label,count:0,category:t.category,time:[]};item.count++;if(work(s))item.time.push(timeOf(s));types.set(s.actualShift,item);
 }
 for(const s of a.w){
  const ps=s.parts||[],r=Domain.blockRange(ps),h=Number.isFinite(r?.start)?Math.floor(r.start/60)%24:null;if(Number.isInteger(h)&&h>=0&&h<24)starts[h]++;else missingStarts++;
  const eh=Number.isFinite(r?.end)?Math.floor(r.end/60)%24:null;if(Number.isInteger(eh)&&eh>=0&&eh<24)ends[eh]++;else missingEnds++;
  const m=timeOf(s);if(m.complete&&m.value!=null){times.push(m.value);const hour=Math.floor(m.value/60);lengths[hour]=(lengths[hour]||0)+1;}else missingLengths++;
  weekdays[(new Date(s.date+'T12:00:00').getDay()+6)%7]++;
  const codes=p=>String(p.line||'').split('+').filter(Boolean);
  const isReserve=p=>codes(p).length>0&&codes(p).every(c=>c==='Z'||p.lineParts?.find(l=>l.line===c)?.lineMeta?.category==='reserve');
  const reserves=ps.filter(isReserve);
  if(reserves.length){if(ps.every(isReserve))reserve.only++;else if(ps.some(p=>!isReserve(p)&&(p.frontVehicle||p.rearVehicle||p.km>0)))reserve.withDrive++;else reserve.other++;for(const p of reserves)reserve.minutes.push(Domain.blockRange([p])?.duration??null);}
  if(s.breaksAvailable===true){const bs=s.breaks||[];bp.count+=bs.length;if(bs.length)bp.days++;for(const b of bs)bp.minutes.push(Domain.blockRange([b])?.duration??null);}
 }
 const set=new Set(a.w.map(s=>s.date));let streak=0;for(const date of set){if(set.has(dayAdd(date,-1)))continue;let n=0,day=date;while(set.has(day)){n++;day=dayAdd(day,1);}streak=Math.max(streak,n);}
 return {starts,ends,lengths:Array.from(lengths,v=>v||0),weekdays,types,reserve,bp,missingStarts,missingEnds,missingLengths,avg:times.length?times.reduce((x,y)=>x+y,0)/times.length:null,streak};
}
function calendarDays(a,from,to,year,today){
 const rows=new Map(a.rows.map(s=>[s.date,s])),out=[];
 for(let date=year+'-01-01';date<=year+'-12-31';date=dayAdd(date,1)){
  const s=rows.get(date),actual=Boolean(s?.actualShift),working=actual&&work(s),type=actual?Shared.shiftType(s.actualShift,s.shiftType):null;
  const status=date>=today?'future':date<from||date>to?'outside':!actual?'unknown':working?'work':type.category==='free'||type.category==='sick'?'free':'unknown';
  out.push({date,status,actual:actual&&date>=from&&date<=to&&date<today,type:type?.label||null,code:s?.actualShift||null,km:working?kmOf(s):null,time:working?timeOf(s):null});
 }
 return out;
}
function lineAnalysis(a,code){
 const days=new Map(),orders=new Set(),families=new Map(),vehicles=new Set();
 for(const s of a.w)for(const p of s.parts||[]){
  const entries=p.lineParts||[],tokens=String(p.line||'').split('+');
  const matches=entries.filter(e=>e.line===code);
  if(!matches.length&&(entries.length||!tokens.includes(code)))continue;
  const values=matches.length?matches.map(e=>e.km):[tokens.length===1?p.km:null];
  const day=days.get(s.date)||[];day.push(...values);days.set(s.date,day);
  if(p.order!=null&&p.order!=='')orders.add(String(p.order));
  const ids=[...new Set([p.frontVehicle,p.rearVehicle].filter(Boolean))];ids.forEach(id=>vehicles.add(id));
  const fs=new Set(ids.map(id=>(id===p.frontVehicle?p.frontVehicleMeta:p.rearVehicleMeta)?.family||p.vehicleType||null));
  for(const family of fs){if(!family)continue;const group=families.get(family)||{name:family,days:new Set(),kmItems:[]};group.days.add(s.date);group.kmItems.push(...(fs.size===1?values:[null]));families.set(family,group);}
 }
 return {days,orders,vehicles,families,km:metric([...days.values()].flat()),shifts:days.size};
}
function lineSeries(a,detail,from,to,grain,field){
 return series(a,from,to,grain,'shifts').map(bucket=>{
  const rows=[...detail.days].filter(([date])=>date>=bucket.from&&date<=bucket.to);
  const m=field==='shifts'?{value:rows.length,complete:true}:rows.length?metric(rows.flatMap(([,v])=>v)):{value:0,complete:true};
  const uncertain=a.w.some(s=>s.date>=bucket.from&&s.date<=bucket.to&&!(s.parts||[]).length);
  return {...bucket,value:!rows.length&&(bucket.missing||uncertain)?null:m.value,complete:m.complete&&!bucket.missing&&!uncertain};
 });
}
function firstVehicles(rows){
 const first=new Map();
 for(const s of workShifts(rows).sort((a,b)=>a.date.localeCompare(b.date)))for(const p of s.parts||[])for(const [id,meta] of [[p.frontVehicle,p.frontVehicleMeta],[p.rearVehicle,p.rearVehicleMeta]])if(id&&!first.has(id))first.set(id,{id,date:s.date,family:meta?.family||p.vehicleType||null});
 return [...first.values()];
}
function familyAnalysis(a,code){
 const days=new Map(),vehicles=new Set();
 for(const s of a.w)for(const p of s.parts||[]){
  const ids=[...new Set([p.frontVehicle,p.rearVehicle].filter(Boolean))];
  const families=ids.map(id=>(id===p.frontVehicle?p.frontVehicleMeta:p.rearVehicleMeta)?.family||p.vehicleType||null);
  if(!families.includes(code))continue;
  ids.forEach((id,i)=>{if(families[i]===code)vehicles.add(id);});
  const values=days.get(s.date)||[];values.push(families.every(x=>x===code)?p.km:null);days.set(s.date,values);
 }
 return {days,vehicles,shifts:days.size,km:metric([...days.values()].flat())};
}
function familyHistory(a,from,to,grain='year'){
 const buckets=grain==='week'?[]:series(a,from,to,grain,'km');
 if(grain==='week')for(let cursor=from;cursor<=to;){
  const weekday=(new Date(cursor+'T12:00:00').getDay()+6)%7,end=dayAdd(cursor,6-weekday),last=end>to?to:end;
  const bucket=series(a,cursor,last,'day','km');
  buckets.push({key:cursor,from:cursor,to:last,complete:bucket.every(x=>x.complete),missing:bucket.reduce((n,x)=>n+x.missing,0)});
  cursor=dayAdd(last,1);
 }
 return buckets.map(b=>{
  const groups=new Map(),rows=a.w.filter(s=>s.date>=b.from&&s.date<=b.to);
  for(const s of rows)for(const p of s.parts||[]){
   const ids=[...new Set([p.frontVehicle,p.rearVehicle].filter(Boolean))];
   const families=new Set(ids.map(id=>(id===p.frontVehicle?p.frontVehicleMeta:p.rearVehicleMeta)?.family||p.vehicleType||null));
   const key=families.size===1&&![...families].includes(null)?[...families][0]:'__unknown';
   const list=groups.get(key)||[];list.push(p.km);groups.set(key,list);
  }
  return {...b,groups:new Map([...groups].map(([key,v])=>[key,metric(v)]))};
 });
}
function recordAnalysis(a,from,to,lineByCode=new Map()){
 const result={day:[],month:[],year:[],career:[],timing:[],lines:[],vehicles:[]};
 const extreme=(target,key,label,unit,rows,min=false,allowZero=false)=>{
  const candidates=rows.filter(x=>Number.isFinite(x.value)&&(allowZero?x.value>=0:x.value>0));
  if(!candidates.length)return;
  const value=(min?Math.min:Math.max)(...candidates.map(x=>x.value));
  target.push({key,label,unit,value,entries:candidates.filter(x=>Math.abs(x.value-value)<1e-8)});
 };
 const dayRows=a.w.map(s=>{
  const one=aggregate([s],lineByCode),km=kmOf(s),time=timeOf(s),r=Domain.blockRange(s.parts||[]);
  return {date:s.date,from:s.date,to:s.date,km:km.complete?km.value:null,time:time.complete?time.value:null,vehicles:one.vehicles,lines:one.lines,start:time.complete?r?.start:null,end:time.complete?r?.end:null};
 });
 for(const [key,label,unit,min] of [['km','Nejvyšší nájezd','km',false],['km','Nejnižší nájezd','km',true],['time','Nejdelší směna','time',false],['time','Nejkratší směna','time',true],['vehicles','Nejvíce různých vozů','count',false],['lines','Nejvíce různých linek','count',false]])extreme(result.day,key,label,unit,dayRows.map(x=>({...x,value:x[key]})),min);
 extreme(result.timing,'start','Nejčasnější nástup','clock',dayRows.map(x=>({...x,value:x.start})),true,true);
 extreme(result.timing,'end','Nejpozdější konec','clock',dayRows.map(x=>({...x,value:x.end})),false,true);
 const dates=[...new Set(a.w.map(s=>s.date))].sort(),runs=[];
 for(const date of dates){const last=runs.at(-1);if(last&&dayAdd(last.to,1)===date){last.to=date;last.value++;}else runs.push({from:date,to:date,value:1});}
 extreme(result.timing,'streak','Nejdelší série směn','days',runs);
 extreme(result.timing,'bp','Nejdelší BP','time',a.w.flatMap(s=>s.breaksAvailable===true?(s.breaks||[]).map(b=>({date:s.date,value:Domain.blockRange([b])?.duration})):[]));
 for(const grain of ['month','year']){
  const groups=series(a,from,to,grain,'km').filter(x=>grain==='year'?x.from===x.key+'-01-01'&&x.to===x.key+'-12-31':x.from===x.key+'-01'&&x.to===x.key+'-'+String(new Date(Number(x.key.slice(0,4)),Number(x.key.slice(5,7)),0).getDate()).padStart(2,'0')).filter(x=>!x.missing).map(x=>{
   const agg=aggregate(a.rows.filter(s=>s.date>=x.from&&s.date<=x.to),lineByCode);
   return {...x,km:agg.km.complete?agg.km.value:null,time:agg.time.complete?agg.time.value:null,shifts:agg.shifts,vehicles:agg.vehicles};
  });
  if(groups.length<2)continue;
  for(const [key,label,unit] of [['km','Nejvyšší nájezd','km'],['time','Nejvíce pracovních hodin','time'],['shifts','Nejvíce pracovních směn','count'],['vehicles','Nejvíce různých vozů','count']]){
   const rows=groups.map(x=>({...x,value:x[key]}));if(rows.filter(x=>Number.isFinite(x.value)).length>=2)extreme(result[grain],key,label,unit,rows);
  }
 }
 const lineRows=[...a.lineMap.values()].map(x=>({code:x.name,value:x.shifts.size,km:metric(x.kmItems)}));
 const carRows=[...a.vehicleMap.values()].map(x=>({code:x.name,value:x.days.size,km:metric(x.kmItems)}));
 extreme(result.lines,'line','Nejčastější linka','count',lineRows);
 extreme(result.lines,'line','Nejvíce kilometrů na lince','km',lineRows.map(x=>({...x,value:x.km.complete?x.km.value:null})));
 extreme(result.vehicles,'vehicle','Nejčastější vůz','count',carRows);
 extreme(result.vehicles,'vehicle','Nejvíce kilometrů s vozem','km',carRows.map(x=>({...x,value:x.km.complete?x.km.value:null})));
 extreme(result.vehicles,'family','Nejvíce směn s typem','count',[...a.familyMap.values()].map(x=>({code:x.name,value:x.shifts.size})));
 result.career=[...result.timing.filter(x=>x.key==='streak'),...result.lines.slice(0,1),...result.vehicles.slice(0,1)];
 return result;
}
function careerProgress(a){
 const current={km:a.km.value,time:a.time.value,shifts:a.shifts,vehicles:a.vehicles,lines:a.lines};
 return Object.entries(milestoneSteps).map(([kind,step])=>{const value=current[kind];const base=value==null?null:Math.floor(value/step)*step;return {kind,value,base,next:base==null?null:base+step,remaining:base==null?null:base+step-value,progress:base==null?null:(value-base)/step,complete:kind==='km'?a.km.complete:kind==='time'?a.time.complete:true};});
}
window.TramStatsStatisticsDomain={withCoverage,alignComparison,recordAnalysis,careerProgress,firstVehicles,familyAnalysis,familyHistory,lineAnalysis,lineSeries,shiftAnalysis,calendarDays,series,milestones,aggregate,monthly,kmOf,timeOf,previousYearDate,cumulativeMonths,statisticalLine};
})();
