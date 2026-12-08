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
      const line=String(part.line||'').trim();
      if(!line||HIDDEN_OVERVIEW_LINES.has(line))continue;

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


function compactRows(shift){
  const clock=t=>{const m=minutes(t);return m==null?'':String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0');};
  const isLine=p=>lineTokens(p.line).some(l=>/^\d+$/.test(l)&&l!=='73');
  const consist=p=>[p.frontVehicle,p.rearVehicle].filter(Boolean).join('+');
  const adjacent=(a,b)=>a&&b&&minutes(a.end)!=null&&minutes(a.end)===minutes(b.start)&&((Number(a.startDayOffset)||0)+(minutes(a.end)<minutes(a.start)?1:0))===(Number(b.startDayOffset)||0);
  return blocks(shift).map(block=>{
    const ps=block.parts,groups=[];let reserve=false;
    for(let i=0;i<ps.length;i++){
      const p=ps[i],line=String(p.line||''),v=consist(p);
      if(line==='Z'){reserve=true;continue;}
      if(line==='JP'||(!line&&/^jiné práce\s*$/i.test(String(p.note||'').trim())))continue;
      if(line==='MJ'&&((isLine(ps[i-1]||{})&&adjacent(ps[i-1],p)&&consist(ps[i-1])===v&&v)||(isLine(ps[i+1]||{})&&adjacent(p,ps[i+1])&&consist(ps[i+1])===v&&v)))continue;
      const snack=p.isSnack===true&&p.course!=null&&p.course!=='';
      const special=!isLine(p);
      const label=line==='73'?'Cvičná jízda':line==='Z'?'Záloha':line==='MJ'?'MJ':line==='Š'?'Školení':line==='JP'?'Jiné práce':line==='PLP'?'Lékařská prohlídka':line==='So'?'Výstrojní sklad':line||'Neznámý výkon';
      const key=snack?'course|'+p.course:special?'special|'+line:'order|'+line+'|'+(p.order||'');
      let g=groups.at(-1);
      if(!g||g.key!==key){g={key,label:snack?line+'/'+p.course:special?label:label+(p.order?'/'+p.order:''),lines:lineTokens(line),vehicles:[],snack,special};groups.push(g);}
      if(snack){for(const l of lineTokens(line))if(!g.lines.includes(l))g.lines.push(l);g.label=g.lines.join('+')+'/'+p.course;}
      if(v&&(snack||special?!g.vehicles.includes(v):g.vehicles.at(-1)!==v))g.vehicles.push(v);
    }
    if(!groups.length&&reserve)groups.push({key:'Z',label:'Záloha',vehicles:[],special:true});
    const range=blockRange(ps),fmt=n=>String(Math.floor(n/60)%24).padStart(2,'0')+':'+String(n%60).padStart(2,'0');
    return {key:block.key,groups,reserve:reserve&&groups.some(g=>g.key!=='Z'),interval:range?fmt(range.start)+'–'+fmt(range.end):'',parts:ps};
  }).filter(r=>r.groups.length||r.interval);
}

function durationMetric(shift){
  const value=durationMinutes(shift),parts=shift?.parts||[];
  return {value,complete:parts.length>0&&parts.every(p=>minutes(p.start)!=null&&minutes(p.end)!=null)};
}
window.TramStatsShiftDomain={blocks,blockRange,durationMinutes,durationMetric,performanceRows,compactRows};
})();

