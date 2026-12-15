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
  const kmMetric=metric(w.flatMap(s=>s.parts.length?s.parts.map(x=>x.km):[null]));
  const timeMetric=Shared.measureMetrics(w.map(timeOf));
  for(const s of w){
    const d=daily.get(s.date)||{date:s.date,shifts:0,kmItems:[],timeItems:[]};
    d.shifts++;d.kmItems.push(...(s.parts.length?s.parts.map(x=>x.km):[null]));d.timeItems.push(timeOf(s));daily.set(s.date,d);
    const ty=s.actualShift||'—';const t=typeMap.get(ty)||{name:window.TramStatsShared.shiftType(ty,s.shiftType).label,shifts:0,kmItems:[],timeItems:[]};
    t.shifts++;t.kmItems.push(...(s.parts.length?s.parts.map(x=>x.km):[null]));t.timeItems.push(timeOf(s));typeMap.set(ty,t);
    if(s.depot){
      const d=depotMap.get(s.depot)||{name:s.depot,shifts:0,kmItems:[],timeItems:[],lines:new Set()};
      d.shifts++;d.kmItems.push(...(s.parts.length?s.parts.map(x=>x.km):[null]));d.timeItems.push(timeOf(s));depotMap.set(s.depot,d);
    }
    const dayLines=new Set();
    for(const part of s.parts){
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
      const valid=entries.filter(x=>x.line&&statisticalLine(x.line,x.lineMeta));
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
function previousYearDate(date){
 const year=Number(date.slice(0,4))-1,month=Number(date.slice(5,7)),day=Number(date.slice(8));
 return String(year).padStart(4,'0')+date.slice(4,8)+String(Math.min(day,new Date(year,month,0).getDate())).padStart(2,'0');
}
function cumulativeMonths(a){
 let running=0,known=false,complete=true;
 return monthly(a).map(x=>{const m=metric(x.kmItems);if(m.value!=null){running+=m.value;known=true;}complete=complete&&m.complete;return {name:x.name,value:known?running:null,complete};});
}
window.TramStatsStatisticsDomain={aggregate,monthly,kmOf,timeOf,previousYearDate,cumulativeMonths,statisticalLine};
})();
