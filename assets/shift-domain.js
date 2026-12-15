(()=>{
'use strict';

const HIDDEN_OVERVIEW_LINES=new Set(['MJ','JP']);

function minutes(value){
  if(!value)return null;
  const [h,m]=String(value).split(':').map(Number);
  return Number.isFinite(h)&&Number.isFinite(m)?h*60+m:null;
}

function blocks(shift){
  const parts=shift?.parts||[];
  const split=Number(shift?.splitSeq);
  if(shift?.actualShift==='Š'&&Number.isFinite(split)&&split>0){
    return [
      {key:'morning',parts:parts.filter(p=>Number(p.partNo)<=split)},
      {key:'afternoon',parts:parts.filter(p=>Number(p.partNo)>split)}
    ].filter(block=>block.parts.length);
  }
  return [{key:'main',parts}];
}

function blockRange(parts){
  let first=null,last=null;
  for(const part of parts||[]){
    if(!part.start||!part.end)continue;
    const startBase=minutes(part.start);
    let endBase=minutes(part.end);
    if(startBase==null||endBase==null)continue;
    const offset=(Number(part.startDayOffset)||0)*1440;
    const start=startBase+offset;
    let end=endBase+offset;
    if(end<start)end+=1440;
    if(first==null||start<first)first=start;
    if(last==null||end>last)last=end;
  }
  if(first==null||last==null||last<first)return null;
  return {start:first,end:last,duration:last-first};
}

function durationMinutes(shift){
  const ranges=blocks(shift).map(block=>blockRange(block.parts)).filter(Boolean);
  return ranges.length?ranges.reduce((sum,range)=>sum+range.duration,0):null;
}

function lineTokens(line){
  return String(line||'').split('+').map(x=>x.trim()).filter(Boolean);
}

function lineMeta(part,code){return (part.lineParts||[]).find(l=>l.line===code)?.lineMeta;}
function visibility(part,code){return lineMeta(part,code)?.show_overview|| (HIDDEN_OVERVIEW_LINES.has(code)?'never':'always');}
function performanceRows(shift){
  const hasValue=value=>value!=null&&value!=='';
  return blocks(shift).map((block,index)=>{
    const badges=[];
    const seen=new Set();
    const courseBadges=new Map();
    let start='',end='';

    for(const part of block.parts){
      if(!start&&part.start)start=part.start;
      if(part.end)end=part.end;
      const line=lineTokens(part.line).filter(code=>visibility(part,code)==='always').join('+');
      if(!line)continue;

      if(line==='Z'){
        if(!seen.has('Z')){
          badges.push({key:'Z',kind:'special',code:'Z',lines:['Z'],label:'Záloha'});
          seen.add('Z');
        }
        continue;
      }
      if(line==='73'){
        if(!seen.has('73')){
          badges.push({key:'73',kind:'special',code:'73',lines:['73'],label:'Cvičná jízda'});
          seen.add('73');
        }
        continue;
      }

      if(hasValue(part.course)){
        const key=`course|${part.course}`;
        const tokens=lineTokens(line);
        let badge=courseBadges.get(key);
        if(!badge){
          badge={key,kind:'course',lines:[],course:part.course,order:null,label:''};
          courseBadges.set(key,badge);
          badges.push(badge);
        }
        for(const token of tokens)if(!badge.lines.includes(token))badge.lines.push(token);
        badge.label=`${badge.lines.join('+')}/${part.course}`;
        continue;
      }

      const order=part.order??'';
      const key=`order|${line}|${order}`;
      if(seen.has(key))continue;
      seen.add(key);
      badges.push({
        key,
        kind:'order',
        lines:lineTokens(line),
        order:hasValue(order)?order:null,
        course:null,
        label:hasValue(order)?`${line}/${order}`:line
      });
    }

    return {
      key:block.key||`block-${index+1}`,
      parts:block.parts,
      badges,
      start,
      end,
      interval:start&&end?`${start}–${end}`:''
    };
  }).filter(row=>row.badges.length||row.interval);
}


const assignmentSpecial={Z:'Záloha',MJ:'MJ',JP:'Jiné práce','73':'Cvičná jízda','Š':'Školení',PLP:'Lékařská prohlídka',So:'Výstrojní sklad'};
function assignmentGroups(parts){
 const records=(parts||[]).map(p=>({p,line:lineTokens(p.line).filter(code=>{const meta=lineMeta(p,code);return !meta||meta.show_overview!=='never';}).join('+'),course:String(p.course??'').trim(),order:String(p.order??'').trim()}));
 const normal=r=>r.line!==''&&lineTokens(r.line).every(l=>{const m=lineMeta(r.p,l);return m?.category?['day','night','replacement','special_service'].includes(m.category)||(m.category==='manipulation'&&/^\d+$/.test(l)):/^\d+$/.test(l)&&!assignmentSpecial[l];});
 const courses=new Map(),groups=new Map();
 for(const r of records){if(!normal(r)||!r.course||!r.order)continue;if(!courses.has(r.course))courses.set(r.course,new Set());courses.get(r.course).add(r.order);}
 const night=l=>/^9[1-9]$/.test(l);
 for(const r of records){
  if(!r.line)continue;
  if(r.order&&lineTokens(r.line).every(l=>lineMeta(r.p,l)?.show_overview==='conditional'||(!lineMeta(r.p,l)&&l==='MJ'))&&records.some(q=>q!==r&&normal(q)&&q.order===r.order&&q.course===r.course))continue;
  const regular=normal(r),byCourse=regular&&r.course&&courses.get(r.course)?.size>1;
  const suffix=regular?(byCourse?r.course:r.order):'';
  const key=regular?(byCourse?'course|'+r.course:r.order?'order|'+r.order+'|'+r.course:'line|'+r.line+'|'+r.course):'special|'+r.line;
  let g=groups.get(key);
  if(!g){g={key,lines:[],vehicles:[],snack:!!byCourse,special:!regular,label:'',suffix};groups.set(key,g);}
  for(const l of lineTokens(r.line))if(!g.lines.includes(l))g.lines.push(l);
  if(regular)g.lines.sort((a,b)=>Number(night(b))-Number(night(a)));
  g.label=regular?g.lines.join('+')+(suffix?'/'+suffix:''):(lineMeta(r.p,r.line)?.name||assignmentSpecial[r.line]||r.line);
  const v=[r.p.frontVehicle,r.p.rearVehicle].filter(Boolean).join('+');
  if(v&&(g.snack||g.special?!g.vehicles.includes(v):g.vehicles.at(-1)!==v))g.vehicles.push(v);
 }
 return [...groups.values()];
}
function compactRows(shift){
 const fmt=n=>String(Math.floor(n/60)%24).padStart(2,'0')+':'+String(n%60).padStart(2,'0');
 return blocks(shift).map(block=>{
  const range=blockRange(block.parts);
  return {key:block.key,groups:assignmentGroups(block.parts),reserve:false,interval:range?fmt(range.start)+'–'+fmt(range.end):'',parts:block.parts};
 }).filter(r=>r.groups.length||r.interval);
}

function durationMetric(shift){
  const parts=shift?.parts||[];
  const split=Number(shift?.splitSeq);
  const validSplit=shift?.actualShift!=='Š'||(Number.isInteger(split)&&split>0&&parts.some(p=>Number(p.partNo)<=split)&&parts.some(p=>Number(p.partNo)>split));
  // Without a known split boundary, only the union of documented part intervals is safe.
  const intervals=parts.map(p=>blockRange([p])).filter(Boolean).sort((a,b)=>a.start-b.start);
  let covered=0,end=-Infinity;
  for(const r of intervals){covered+=Math.max(0,r.end-Math.max(r.start,end));end=Math.max(end,r.end);}
  const value=validSplit?durationMinutes(shift):intervals.length?covered:null;
  return {value,complete:validSplit&&parts.length>0&&parts.every(p=>minutes(p.start)!=null&&minutes(p.end)!=null)};
}
window.TramStatsShiftDomain={blocks,blockRange,durationMinutes,durationMetric,performanceRows,compactRows,assignmentGroups};
})();

