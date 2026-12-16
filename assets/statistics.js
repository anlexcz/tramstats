(()=>{
'use strict';
const root=document.querySelector('#statistics'),status=document.querySelector('#status');
const Shared=window.TramStatsShared,Domain=window.TramStatsShiftDomain;
const tabs=[['overview','Přehled'],['shifts','Směny'],['lines','Linky'],['vehicles','Vozy'],['records','Rekordy']];
const Stats=window.TramStatsStatisticsDomain;
const {monthly,kmOf,timeOf}=Stats;
const now=new Date(),today=[now.getFullYear(),String(now.getMonth()+1).padStart(2,'0'),String(now.getDate()).padStart(2,'0')].join('-');
const isoDate=d=>[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
const dayAdd=(s,n)=>{const d=new Date(s+'T12:00:00');d.setDate(d.getDate()+n);return isoDate(d)};
const dateLabel=iso=>new Date(iso+'T12:00:00').toLocaleDateString('cs-CZ');
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const format=(n,digits=1)=>new Intl.NumberFormat('cs-CZ',{maximumFractionDigits:digits}).format(n);
const duration=v=>v==null?'—':Math.floor(Math.round(v)/60)+':'+String(Math.round(v)%60).padStart(2,'0');
const yearEnd=y=>y+'-12-31';
const monthEnd=m=>dayAdd(m+'-01',new Date(Number(m.slice(0,4)),Number(m.slice(5,7)),0).getDate()-1);
const state={db:null,tab:'overview',period:'last30',year:String(now.getFullYear()),month:String(now.getMonth()+1).padStart(2,'0'),from:'',to:'',compare:false,drill:null,selectedLine:null};
const params=new URLSearchParams(location.search);
if(['distance','time'].includes(params.get('tab')))state.tab='overview';
if(params.get('tab')==='depots')state.tab='shifts';
let rollingEnd='';
let overviewMetric='km',overviewMode='bar';
const Charts=window.TramStatsStatisticsCharts;
if(new Set(tabs.map(x=>x[0])).has(params.get('tab')))state.tab=params.get('tab');
if(/^\d{4}$/.test(params.get('year')||''))state.year=params.get('year');
if(/^(0[1-9]|1[0-2])$/.test(params.get('month')||''))state.month=params.get('month');
if(['year','month','all','custom','last30'].includes(params.get('period')))state.period=params.get('period');
if(/^\d{4}-\d{2}-\d{2}$/.test(params.get('from')||''))state.from=params.get('from');
if(/^\d{4}-\d{2}-\d{2}$/.test(params.get('to')||''))state.to=params.get('to');
if(params.get('line')){state.tab='lines';state.selectedLine=params.get('line')}
const validDate=v=>/^\d{4}-\d{2}-\d{2}$/.test(v||'')&&Number.isFinite(Date.parse(v+'T12:00:00'))&&isoDate(new Date(v+'T12:00:00'))===v;
if(!validDate(state.from))state.from='';
if(!validDate(state.to))state.to='';
if(validDate(params.get('rollingEnd')))rollingEnd=params.get('rollingEnd');
if(validDate(params.get('drillFrom'))&&validDate(params.get('drillTo'))&&params.get('drillFrom')<=params.get('drillTo'))state.drill={from:params.get('drillFrom'),to:params.get('drillTo')};
const statHref=(tab,extra={})=>'statistiky/?'+new URLSearchParams({tab,...extra});
const shiftHref=date=>'smena/'+date.replaceAll('-','')+'/';
const metric=Shared.measure;
const range=(a,b)=>state.db.shifts.filter(s=>s.date>=a&&s.date<=b&&s.date<today);
function interval(){
  let from,to;
  if(state.period==='all'){from=state.db.minDate||today;to=state.db.maxDate||today}
  else if(state.period==='custom'){from=state.from||state.db.minDate||today;to=state.to||today}
  else if(state.period==='last30'){to=rollingEnd&&rollingEnd<today?rollingEnd:dayAdd(today,-1);from=dayAdd(to,-29)}
  else if(state.period==='month'){from=state.year+'-'+state.month+'-01';to=monthEnd(state.year+'-'+state.month)}
  else{from=state.year+'-01-01';to=yearEnd(state.year)}
  // Today is not a closed observation; future scheduled shifts must not affect actual statistics.
  to=to>=today?dayAdd(today,-1):to;
  if(state.drill){from=state.drill.from;to=state.drill.to>=today?dayAdd(today,-1):state.drill.to}
  return {from,to};
}
function previousInterval(from,to){
 if(state.period==='year'||state.period==='month')return {from:Stats.previousYearDate(from),to:Stats.previousYearDate(to)};
 const days=Math.round((new Date(to+'T12:00:00')-new Date(from+'T12:00:00'))/86400000)+1;
 return {from:dayAdd(from,-days),to:dayAdd(from,-1)};
}
const canCompare=()=>state.period!=='all'&&['overview','lines','vehicles'].includes(state.tab);
const comparisonLabel=(from,to)=>dateLabel(from)+' – '+dateLabel(to);
const aggregate=rows=>Stats.aggregate(rows,state.db.indexes.lineByCode);
function kpi(name,value,change=''){
 return '<div class="stats-kpi data-card panel-padded"><span class="kpi-label">'+esc(name)+'</span><strong class="kpi-value">'+value+'</strong>'+(change?'<small>'+change+'</small>':'')+'</div>';
}
function shown(m,kind='km'){return esc(Shared.metricText(m,kind))}
function deltaTime(current,prior){
 if(current==null||prior==null)return 'Srovnání není úplné';
 const diff=current-prior,sign=diff>0?'+':diff<0?'−':'';
 const pct=prior===0?'':(' · '+(diff>0?'+':'')+format(diff/prior*100,1)+' %');
 return '<span class="'+(diff>0?'stats-up':diff<0?'stats-down':'')+'">'+sign+duration(Math.abs(diff))+pct+'</span>';
}
function delta(current,prior,unit='',prec=1){
 if(current==null||prior==null)return 'Srovnání není úplné';
 const diff=current-prior,sign=diff>0?'+':'',percent=prior===0?'':(' · '+(diff>0?'+':'')+format(diff/prior*100,1)+' %');
 return '<span class="'+(diff>0?'stats-up':diff<0?'stats-down':'')+'">'+sign+format(diff,prec)+' '+esc(unit)+percent+'</span>';
}
function panel(title,inner,note='',wide=false){
 return '<section class="stats-panel data-panel panel-padded'+(wide?' wide':'')+'"><h2>'+esc(title)+'</h2>'+(note?'<p>'+esc(note)+'</p>':'')+inner+'</section>';
}
function bars(map,value,label,limit=12,drill=false,chronological=false,compact=false,unit=''){
 const rows=[...map.values()].map(x=>{const m=value(x);return {x,v:typeof m==='object'&&m!==null?m.value:m,complete:typeof m==='object'&&m!==null?m.complete:x.complete};}).filter(({v})=>v!=null&&Number.isFinite(v)).sort((a,b)=>chronological?a.x.name.localeCompare(b.x.name):b.v-a.v).slice(0,limit);
 if(!rows.length)return '<div class="empty empty--inline">Pro zvolené období nejsou dostupné hodnoty.</div>';
 const max=Math.max(1,...rows.map(r=>r.v));
 return '<div class="stats-bars'+(compact?' stats-bars--compact':'')+'">'+rows.map(({x,v,complete})=>'<div class="stats-bar">'+(drill==='vehicle'?'<a class="stats-bar-label" href="vuz/'+encodeURIComponent(x.name)+'/">'+esc(label(x))+'</a>':drill?'<button class="stats-bar-label" data-line="'+esc(x.name)+'">'+esc(label(x))+'</button>':'<span class="stats-bar-label" title="'+esc(label(x))+'">'+esc(label(x))+'</span>')+'<div class="stats-bar-track bar-track"><div class="bar-fill" style="width:'+Math.max(0,v/max*100)+'%"></div></div><span class="stats-bar-value">'+(complete===false?'≥ ':'')+(unit==='time'?duration(v):format(v,1))+(unit==='km'?' km':compact?' <small>×</small>':'')+'</span></div>').join('')+'</div>';
}
function timeline(a,field='km'){
 const daily=Boolean(state.drill);
 const items=daily?[...a.daily.values()].sort((x,y)=>x.date.localeCompare(y.date)).map(row=>({name:row.date,shifts:row.shifts,kmItems:row.kmItems,timeItems:row.timeItems})):monthly(a);
 if(!items.length)return '<div class="empty empty--inline">Žádné pracovní směny v období.</div>';
 const all=new Map(items.map(x=>[x.name,x]));
 let start=interval().from.slice(0,daily?10:7),end=interval().to.slice(0,daily?10:7);
 if(start>end)return '<div class="empty empty--inline">Neplatný rozsah.</div>';
 let months=[],d=new Date((daily?start:start+'-01')+'T12:00:00');
 while(isoDate(d).slice(0,daily?10:7)<=end&&months.length<240){
   const key=isoDate(d).slice(0,daily?10:7);months.push(all.get(key)||{name:key,shifts:0,kmItems:[],timeItems:[]});
   if(daily)d.setDate(d.getDate()+1);else d.setMonth(d.getMonth()+1);
 }
 const selected=months.map(x=>({name:x.name,metric:field==='shifts'?{value:x.shifts,complete:true}:(field==='time'?Shared.measureMetrics(x.timeItems):metric(x.kmItems))}));
 const known=selected.filter(x=>x.metric.value!=null),max=Math.max(1,...known.map(x=>x.metric.value));
 return '<div class="stats-bars">'+selected.map(x=>{
   const label=daily?dateLabel(x.name):(x.name.slice(5)+'. '+x.name.slice(0,4));
   const value=x.metric.value;
   return '<div class="stats-bar">'+(daily?((field==='shifts'?x.metric.value===0:x.metric.value==null)?'<span class="stats-bar-label">'+esc(label)+'</span>':'<a class="stats-bar-label" href="'+shiftHref(x.name)+'">'+esc(label)+'</a>'):'<button class="stats-bar-label" data-month="'+esc(x.name)+'" title="Otevřít podrobnosti za '+esc(label)+'">'+esc(label)+'</button>')+'<div class="stats-bar-track bar-track"><div class="bar-fill" style="width:'+(value==null?0:Math.max(0,value/max*100))+'%"></div></div><span class="stats-bar-value">'+(field==='shifts'?format(value??0,0):field==='time'?shown(x.metric,'time'):shown(x.metric))+'</span></div>';
 }).join('')+'</div>';
}
function record(label,s,value,formatter){return '<div class="stats-record data-card panel-padded"><span>'+esc(label)+'</span><strong>'+formatter(value)+'</strong><a href="smena/'+s.date.replaceAll('-','')+'/">'+esc(dateLabel(s.date))+'</a></div>'}
function records(a){
 const fullKm=a.w.map(s=>({s,m:kmOf(s)})).filter(x=>x.m.complete&&x.m.value!=null);
 const fullTime=a.w.map(s=>({s,m:timeOf(s)})).filter(x=>x.m.complete&&x.m.value!=null);
 const order=(arr,dir)=>arr.slice().sort((x,y)=>dir*(x.m.value-y.m.value));
 const list=[];
 if(fullKm.length){const hi=order(fullKm,-1)[0],lo=order(fullKm,1)[0];list.push(record('Nejvíce km za směnu',hi.s,hi.m.value,x=>format(x)+' km'),record('Nejméně km za směnu',lo.s,lo.m.value,x=>format(x)+' km'))}
 if(fullTime.length){const hi=order(fullTime,-1)[0],lo=order(fullTime,1)[0];list.push(record('Nejdelší směna',hi.s,hi.m.value,duration),record('Nejkratší směna',lo.s,lo.m.value,duration))}
 return list.length?'<div class="stats-records">'+list.join('')+'</div>':'<div class="empty empty--inline">Žádné úplné záznamy pro rekordy.</div>';
}
function breakdownTable(map,fields){
 const arr=[...map.values()].sort((a,b)=>((b.shifts instanceof Set?b.shifts.size:b.shifts||0)-(a.shifts instanceof Set?a.shifts.size:a.shifts||0)));
 if(!arr.length)return '<div class="empty empty--inline">V období nejsou evidované výkony.</div>';
 return '<div class="stats-table-wrap"><table class="stats-table"><thead><tr><th>Skupina</th><th>Směny</th><th>Km</th></tr></thead><tbody>'+
 arr.map(x=>'<tr><td>'+esc(x.name)+'</td><td>'+format(x.shifts instanceof Set?x.shifts.size:x.shifts||0,0)+'</td><td>'+shown(metric(x.kmItems))+'</td></tr>').join('')+'</tbody></table></div>';
}
function summary(a,b){
 const kpis=[
   ['Odjeté směny',format(a.shifts,0),state.compare?delta(a.shifts,b.shifts,'',0):''],
   ['Osobní kilometry',shown(a.km),state.compare?(a.km.complete&&b.km.complete?delta(a.km.value,b.km.value,'km'):'Srovnání není úplné'):''],
   ['Odpracovaný čas',shown(a.time,'time'),state.compare?(a.time.complete&&b.time.complete?deltaTime(a.time.value,b.time.value):'Srovnání není úplné'):''],
   ['Různé linky',format(a.lines,0),state.compare?delta(a.lines,b.lines,'',0):''],
   ['Různé vozy',format(a.vehicles,0),state.compare?delta(a.vehicles,b.vehicles,'',0):'']
 ];
 return '<div class="stats-kpis">'+kpis.map(x=>kpi(...x)).join('')+'</div>';
}
let calendarScope='',calendarDirection=0;
let calendarPopover=null;
function closeCalendarPopover(){calendarPopover?.remove();calendarPopover=null;root.querySelector('[data-cal-date][aria-pressed=true]')?.removeAttribute('aria-pressed');}
const calIcon=(kind)=>'<svg viewBox="0 0 24 24" aria-hidden="true">'+({km:'<path d="M4 17a8 8 0 1 1 16 0M12 13l4-4M7 17h10"/>',time:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',type:'<rect x="4" y="5" width="16" height="15"/><path d="M8 3v4m8-4v4M4 10h16"/>',vehicle:'<rect x="5" y="3" width="14" height="16" rx="2"/><path d="M5 11h14M8 22l2-3m6 3-2-3M8 15h1m6 0h1"/>',arrow:'<path d="M5 12h14m-5-5 5 5-5 5"/>',close:'<path d="m6 6 12 12M18 6 6 18"/>'}[kind]||'')+'</svg>';
let calendarMode='km',calendarYear=null,typeMode='count',depotMode='count';
function moveHeatYear(step){
 const min=Number((state.db.minDate||today).slice(0,4)),max=Number(today.slice(0,4)),next=Number(calendarYear)+step;
 if(next<min||next>max)return;
 calendarYear=String(next);calendarDirection=step;render();root.querySelector('[data-heat-year="'+step+'"]')?.focus({preventScroll:true});
}
function shiftStats(a,from,to){
 const q=Stats.shiftAnalysis(a),minYear=Number((state.db.minDate||from).slice(0,4)),maxYear=Number(today.slice(0,4));
 const scope=from+'|'+to;if(calendarScope!==scope||!calendarYear){calendarScope=scope;calendarYear=String(Math.max(minYear,Math.min(maxYear,Number(to.slice(0,4)))));calendarDirection=0;}
 const switches=(items,attr,selected)=>'<div class="stats-mini-switch">'+items.map(([key,label])=>'<button type="button" '+attr+'="'+key+'" aria-pressed="'+(selected===key)+'">'+(attr==='data-calendar-mode'?calIcon(key):'')+label+'</button>').join('')+'</div>';
 const cal='<div class="stats-heat-toolbar"><div class="stats-heat-year-nav"><button type="button" data-heat-year="-1" aria-label="Předchozí rok" '+(Number(calendarYear)<=minYear?'disabled':'')+'><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 6-6 6 6 6"/></svg></button><strong aria-live="polite">'+calendarYear+'</strong><button type="button" data-heat-year="1" aria-label="Následující rok" '+(Number(calendarYear)>=maxYear?'disabled':'')+'><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg></button></div>'+switches([['km','km'],['time','Čas'],['type','Typ']],'data-calendar-mode',calendarMode)+'</div><div class="stats-calendar-scroll"><div id="shift-calendar" class="stats-year-heatmap" role="group" aria-label="Kalendář směn"></div></div><div class="stats-calendar-legend" id="shift-calendar-legend"></div>';
 const types=[...q.types.values()].filter(x=>typeMode==='count'||x.category==='work').map(x=>({...x,m:typeMode==='count'?{value:x.count,complete:true}:Shared.measureMetrics(x.time)})).sort((x,y)=>(y.m.value??-1)-(x.m.value??-1));
 const typeRows=new Map(types.map(x=>[x.name,x]));
 const depotRows=new Map([...a.depotMap].map(([key,x])=>[key,{...x,m:depotMode==='count'?{value:x.shifts,complete:true}:depotMode==='km'?metric(x.kmItems):Shared.measureMetrics(x.timeItems)}]));
 const info=(label,value)=>'<div><span>'+label+'</span><strong>'+value+'</strong></div>';
 const reserve=metric(q.reserve.minutes),bp=metric(q.bp.minutes);
 const summary='<div class="stats-shift-metrics stats-shift-summary">'+info('Pracovní směny',a.shifts)+info('Pracovní čas',shown(a.time,'time'))+info('Průměrná délka',duration(q.avg))+info('Nejdelší pracovní série',q.streak+' dní')+'</div>';
 const miniRow=(label,value)=>'<div class="stats-shift-mini-row"><span>'+label+'</span><strong>'+value+'</strong></div>';
 const special='<div class="stats-shift-mini-total">'+calIcon('time')+esc(q.reserve.minutes.length?shown(reserve,'time'):'0:00')+'</div>'+miniRow('Bez výjezdu',q.reserve.only)+miniRow('S výjezdem',q.reserve.withDrive)+(q.reserve.other?miniRow('Jiný výkon',q.reserve.other):'');
 const knownBP=q.bp.minutes.filter(Number.isFinite),avgBP=knownBP.length?knownBP.reduce((n,x)=>n+x,0)/knownBP.length:null;
 const breaks='<div class="stats-shift-mini-total">'+calIcon('time')+esc(q.bp.minutes.length?shown(bp,'time'):'—')+'</div>'+miniRow('Přestávky',q.bp.count)+miniRow('Průměr',duration(avgBP))+miniRow('Směny',q.bp.days)+(!q.bp.available?'<p>Část dat BP není dostupná.</p>':'');
 const depots=panel('Vozovny',switches([['count','Směny'],['km','km'],['time','Čas']],'data-depot-mode',depotMode)+bars(depotRows,x=>x.m,x=>state.db.indexes.depotByCode?.get(x.name)?.name||x.name,25,false,false,false,depotMode));
 return panel('',summary,'',true)+panel('Kalendář směn',cal,'',true)+panel('Typy směn',switches([['count','Počet'],['time','Čas']],'data-shift-type-mode',typeMode)+bars(typeRows,x=>x.m,x=>x.name,30,false,false,false,typeMode))+depots+panel('Začátky a konce směn','<div id="shift-starts" class="stats-small-chart" role="img" aria-label="Histogram nástupů a konců"></div>',[q.missingStarts?'Neznámé nástupy: '+q.missingStarts:'',q.missingEnds?'Neznámé konce: '+q.missingEnds:''].filter(Boolean).join(' · '))+panel('Délky směn','<div id="shift-lengths" class="stats-small-chart" role="img" aria-label="Histogram délek směn"></div>',q.missingLengths?'Neúplná délka: '+q.missingLengths+' směn, mimo histogram.':'')+'<div class="stats-shift-bottom">'+panel('Dny v týdnu','<div id="shift-weekdays" class="stats-small-chart stats-weekday-chart" role="img" aria-label="Počet směn podle dnů týdne"></div>')+panel('Zálohy',special)+panel('BP',breaks)+'</div>';

}
function mountShifts(a,from,to){
 const q=Stats.shiftAnalysis(a);
 const yearFrom=calendarYear+'-01-01',yearTo=calendarYear+'-12-31',yearRows=state.db.shifts.filter(s=>s.date>=yearFrom&&s.date<=yearTo&&s.date<today);
 const days=Stats.calendarDays({rows:yearRows},yearFrom,yearTo,calendarYear,today);
 const palette=['#39444b','#426b75','#4b8c99','#60b9c9'],typeColors={R:'#60b9c9',O:'#d5b16a',CD:'#8f91b9','Š':'#b97b60',N:'#72928b'};
 const color=x=>{if(x.status==='future'||x.status==='outside')return '#25272a';if(x.status==='unknown')return '#56585d';if(x.status==='free')return '#345344';if(calendarMode==='type')return typeColors[x.code]||'#777b83';const m=x[calendarMode];if(m?.value==null)return '#56585d';if(m.value===0)return '#39444b';const n=calendarMode==='time'?m.value/60:m.value;const limits=calendarMode==='time'?[4,8,11]:[50,100,150];return palette[limits.filter(v=>n>=v).length];};
 const description=x=>{const m=x[calendarMode];return dateLabel(x.date)+' · '+(x.status==='work'?(x.type||'Pracovní směna')+(calendarMode==='type'?'':' · '+shown(m,calendarMode)) :x.status==='free'?(x.type||'Volno'):x.status==='future'?'Budoucí / neuzavřený den':x.status==='outside'?'Mimo období':'Chybějící evidence');};
 const select=(x,anchor,event)=>{
 if(!x||['outside','future'].includes(x.status))return;
 closeCalendarPopover();
 const shift=yearRows.find(s=>s.date===x.date),parts=shift?.parts||[];
 const codes=[...new Set(parts.flatMap(p=>String(p.line||'').split('+').filter(Boolean)))];
 const cars=[...new Set(parts.flatMap(p=>[p.frontVehicle,p.rearVehicle]).filter(Boolean))];
 const first=parts[0]?.start,last=parts.at(-1)?.end;
 const row=(icon,label,value)=>'<div class="stats-day-pop-row">'+calIcon(icon)+'<span>'+label+'</span><strong>'+esc(value)+'</strong></div>';
 const pop=document.createElement('div');pop.className='stats-day-pop';pop.setAttribute('role','dialog');pop.setAttribute('aria-label','Rychlý detail směny');
 pop.innerHTML='<div class="stats-day-pop-head"><div><strong>'+esc(dateLabel(x.date))+'</strong><span>'+esc(x.type||'Chybějící evidence')+'</span></div><button type="button" data-close-day aria-label="Zavřít">'+calIcon('close')+'</button></div>'+
 (x.status==='work'?row('km','Kilometry',shown(x.km))+row('time','Pracovní čas',shown(x.time,'time'))+(first&&last?row('time','Od – do',first.slice(0,5)+' – '+last.slice(0,5)):'')+(codes.length?row('type','Linky',codes.join(', ')):'')+(cars.length?row('vehicle','Vozy',cars.join(', ')):''):'')+
 (x.actual?'<a class="stats-day-pop-link" href="'+shiftHref(x.date)+'">Detail směny '+calIcon('arrow')+'</a>':'');
 document.body.append(pop);calendarPopover=pop;
 const r=anchor?.getBoundingClientRect(),native=event?.event?.event||event?.event,px=r?r.left+r.width/2:native?.clientX??window.innerWidth/2,py=r?r.bottom:native?.clientY??window.innerHeight/2;
 const width=pop.offsetWidth,height=pop.offsetHeight;
 pop.style.left=Math.max(8,Math.min(window.innerWidth-width-8,px-width/2))+'px';
 pop.style.top=Math.max(8,Math.min(window.innerHeight-height-8,py+8+height>window.innerHeight? (r?r.top:py)-height-8:py+8))+'px';
 if(anchor)anchor.setAttribute('aria-pressed','true');
 pop.querySelector('[data-close-day]').addEventListener('click',()=>{closeCalendarPopover();anchor?.focus({preventScroll:true});});
 };

 const el=root.querySelector('#shift-calendar'),legend=root.querySelector('#shift-calendar-legend');
 const entries=calendarMode==='type'?Object.entries(typeColors):calendarMode==='time'?[['0–4 h',palette[0]],['4–8 h',palette[1]],['8–11 h',palette[2]],['11+ h',palette[3]]]:[['0–50 km',palette[0]],['50–100 km',palette[1]],['100–150 km',palette[2]],['150+ km',palette[3]]];
 legend.innerHTML=[...entries,['Volno / nemoc','#345344'],['Neznámé','#56585d'],['Budoucí dny','#25272a']].map(([l,c])=>'<span><i style="background:'+c+'"></i>'+esc(l)+'</span>').join('');
 // Full-year context, selected interval is highlighted along its outer perimeter.
 const offset=(new Date(yearFrom+'T12:00:00').getDay()+6)%7,weeks=Math.ceil((offset+days.length)/7);
 const selected=x=>Boolean(x&&x.date>=from&&x.date<=to&&x.date<today);
 const closed=days.filter(x=>x.date<today),full=closed.length>0&&closed.every(selected)&&state.period==='year'&&!state.drill;
 const monthHeaders=new Map();days.forEach((x,i)=>{if(i===0||x.date.slice(0,7)!==days[i-1].date.slice(0,7))monthHeaders.set(Math.floor((offset+i)/7),new Date(x.date+'T12:00:00').toLocaleDateString('cs-CZ',{month:'short'}));});
 const at=i=>days[i-offset];
 const grid=Array.from({length:weeks*7},(_,i)=>{const x=at(i);if(!x)return '<span class="stats-heat-empty"></span>';const chosen=selected(x),m=x[calendarMode],edges=chosen&&!full?[(i%7===0||!selected(at(i-1)))?'top':'',(i%7===6||!selected(at(i+1)))?'bottom':'',!selected(at(i-7))?'left':'',!selected(at(i+7))?'right':''].filter(Boolean):[];
 return '<div class="stats-year-cell'+(!chosen&&x.status!=='future'?' is-context':'')+'"'+(edges.length?' data-edges="'+edges.join(' ')+'"':'')+'><button type="button" class="stats-heat-day'+(x.status==='work'&&calendarMode!=='type'&&m?.complete===false?' stats-heat-incomplete':'')+'" data-cal-date="'+x.date+'" style="--day-color:'+color(x)+'" title="'+esc(description(x))+'" aria-label="'+esc(description(x)+(chosen?' · Vybrané období':''))+'" '+(x.status==='future'?'disabled':'')+'></button></div>';}).join('');
 el.innerHTML='<div class="stats-heat-layout stats-heat-year-enter" style="--weeks:'+weeks+';--heat-direction:'+calendarDirection+'"><div class="stats-heat-months">'+Array.from({length:weeks},(_,i)=>'<span>'+esc(monthHeaders.get(i)||'')+'</span>').join('')+'</div><div class="stats-heat-weekdays">'+['Po','Út','St','Čt','Pá','So','Ne'].map(x=>'<span>'+x+'</span>').join('')+'</div><div class="stats-heat-grid">'+grid+'</div></div>';
 calendarDirection=0;
 legend.insertAdjacentHTML('beforeend','<span><i class="stats-heat-selected-key"></i>Vybrané období</span>');
 el.addEventListener('click',e=>{const btn=e.target.closest('[data-cal-date]');if(btn&&!btn.disabled)select(days.find(x=>x.date===btn.dataset.calDate),btn);});
 let touch=null;
 el.addEventListener('touchstart',e=>{const t=e.touches[0];touch={x:t.clientX,y:t.clientY};},{passive:true});
 el.addEventListener('touchend',e=>{if(!touch)return;const t=e.changedTouches[0],dx=t.clientX-touch.x,dy=t.clientY-touch.y;touch=null;if(Math.abs(dx)>65&&Math.abs(dx)>Math.abs(dy)*1.5){const scroll=el.closest('.stats-calendar-scroll');if(scroll&&scroll.scrollWidth>scroll.clientWidth+4)return;moveHeatYear(dx<0?1:-1);}}, {passive:true});
 const histogram=(id,labels,values,ends=null)=>{const node=root.querySelector('#'+id);try{const chart=Charts?.mount(node,{legend:ends?{data:['Začátky','Konce'],textStyle:{color:'#aaa'}}:undefined,grid:{left:8,right:10,top:ends?45:28,bottom:20,containLabel:true},tooltip:{trigger:'axis',backgroundColor:chartToken('--surface','#1a1c20'),textStyle:{color:chartToken('--text-strong','#f1f2f4')}},xAxis:{type:'category',data:labels,axisLabel:{color:'#aaa',hideOverlap:true}},yAxis:{type:'value',minInterval:1,axisLabel:{color:'#aaa'},splitLine:{lineStyle:{color:'#414348'}}},series:[{name:ends?'Začátky':'Směny',type:'bar',data:values,itemStyle:{color:chartToken('--accent-secondary','#28c7c7')},label:{show:true,position:'top',color:chartToken('--text-secondary','#cbd0d6'),formatter:p=>p.value?String(p.value):''},labelLayout:{hideOverlap:true},barMaxWidth:32},...(ends?[{name:'Konce',type:'bar',data:ends,itemStyle:{color:'#92969c'},label:{show:true,position:'top',color:chartToken('--text-secondary','#cbd0d6'),formatter:p=>p.value?String(p.value):''},labelLayout:{hideOverlap:true},barMaxWidth:32}]:[])]});if(chart)return;}catch(e){console.error(e);}node.innerHTML='<div class="stats-hist-fallback">'+labels.map((l,i)=>'<span>'+esc(l)+': '+values[i]+(ends?' / '+ends[i]:'')+'</span>').join('')+'</div>';};
 histogram('shift-weekdays',['Po','Út','St','Čt','Pá','So','Ne'],q.weekdays);
 histogram('shift-starts',Array.from({length:24},(_,i)=>String(i).padStart(2,'0')),q.starts,q.ends);
 const occupied=q.lengths.map((v,i)=>v?i:-1).filter(i=>i>=0),lo=occupied.length?Math.max(0,occupied[0]-1):0,hi=occupied.length?occupied.at(-1)+1:0;
 histogram('shift-lengths',Array.from({length:hi-lo+1},(_,i)=>(i+lo)+'–'+(i+lo+1)+' h'),Array.from({length:hi-lo+1},(_,i)=>q.lengths[i+lo]||0));
}
let lineMetric='shifts',lineExpanded=false,lineChartMetric='km';
function lineDateChips(dates){
 const years=new Map();for(const date of dates){const y=date.slice(0,4);if(!years.has(y))years.set(y,[]);years.get(y).push(date);}
 const grouped=years.size>1;
 const content=[...years].map(([year,items])=>'<div class="stats-line-date-group">'+(grouped?'<h4>'+year+'</h4>':'')+'<div class="stats-line-chips">'+items.map(date=>'<a class="stats-line-chip" href="'+shiftHref(date)+'">'+esc(grouped?Number(date.slice(8))+'. '+Number(date.slice(5,7))+'.':dateLabel(date))+'</a>').join('')+'</div></div>').join('');
 return dates.length>10?'<details class="stats-line-shift-list"><summary>Směny na lince ('+dates.length+')</summary><div class="stats-line-chip-reveal">'+content+'</div></details>':'<h3>Směny na lince ('+dates.length+')</h3>'+content;
}
const lineRankRects=()=>new Map([...root.querySelectorAll('.stats-line-rank[data-select-line]')].map(el=>[el.dataset.selectLine,{top:el.getBoundingClientRect().top,width:el.querySelector('i')?.getBoundingClientRect().width||0}]));
function animateLineRanks(before){
 if(window.matchMedia('(prefers-reduced-motion: reduce)').matches)return;
 root.querySelectorAll('.stats-line-rank[data-select-line]').forEach(el=>{const old=before.get(el.dataset.selectLine),bar=el.querySelector('i');if(old){const dy=old.top-el.getBoundingClientRect().top;if(dy)el.animate([{transform:'translateY('+dy+'px)'},{transform:'translateY(0)'}],{duration:280,easing:'ease-out'});if(bar&&bar.getBoundingClientRect().width)bar.animate([{width:old.width+'px'},{width:bar.getBoundingClientRect().width+'px'}],{duration:280,easing:'ease-out'});}else el.animate([{opacity:0,transform:'translateY(-5px)'},{opacity:1,transform:'translateY(0)'}],{duration:220,easing:'ease-out'});});
}
function lineStats(a,b,from,to){
 const ranked=[...a.lineMap.values()].map(x=>({...x,m:metric(x.kmItems)}));
 const sort=field=>[...ranked].sort((x,y)=>(field==='km'?(y.m.value??-1)-(x.m.value??-1):y.shifts.size-x.shifts.size)||x.name.localeCompare(y.name,'cs',{numeric:true}));
 const ordered=sort(lineMetric),topShifts=sort('shifts')[0],topKm=sort('km').find(x=>x.m.value!=null);
 if(!ordered.some(x=>x.name===state.selectedLine))state.selectedLine=ordered[0]?.name||null;
 const selected=ordered.find(x=>x.name===state.selectedLine);
 const visible=lineExpanded?ordered:ordered.slice(0,10);if(selected&&!visible.includes(selected))visible.push(selected);
 const value=x=>lineMetric==='km'?x.m.value:x.shifts.size,max=Math.max(1,...ordered.map(x=>value(x)??0));
 const switches='<div class="stats-mini-switch">'+[['shifts','Směny'],['km','Kilometry']].map(([key,label])=>'<button type="button" data-line-metric="'+key+'" aria-pressed="'+(lineMetric===key)+'">'+label+'</button>').join('')+'</div>';
 const ranking=switches+'<div class="stats-line-ranking">'+visible.map(x=>'<button type="button" class="stats-line-rank" data-select-line="'+esc(x.name)+'" aria-pressed="'+(x===selected)+'"><span class="stats-rank-number">'+(ordered.indexOf(x)+1)+'.</span><strong>'+esc(x.name)+'</strong><span class="stats-line-track"><i style="width:'+((value(x)??0)/max*100)+'%"></i></span><span class="stats-line-value">'+(lineMetric==='km'?shown(x.m):format(x.shifts.size,0)+' ×')+'</span><span aria-hidden="true">›</span></button>').join('')+'</div>'+(ordered.length>10?'<button type="button" class="stats-line-more" data-line-expand>'+ (lineExpanded?'Zobrazit méně':'Všechny linky ('+ordered.length+')')+'</button>':'');
 const info=(label,value)=>'<div><span>'+label+'</span><strong>'+value+'</strong></div>';
 const summary='<div class="stats-shift-metrics stats-shift-summary stats-line-summary">'+info('Různé linky',a.lines)+info('Nejčastější linka',topShifts?'<button class="stats-line-kpi" data-select-line="'+esc(topShifts.name)+'">'+esc(topShifts.name)+' <small>'+topShifts.shifts.size+' ×</small></button>':'—')+info('Nejvíce kilometrů',topKm?'<button class="stats-line-kpi" data-select-line="'+esc(topKm.name)+'">'+esc(topKm.name)+' <small>'+shown(topKm.m)+'</small></button>':'—')+'</div>';
 let detail='<div class="empty">V období nejsou doložené linky.</div>';
 if(selected){
  const q=Stats.lineAnalysis(a,selected.name),prior=Stats.lineAnalysis(b,selected.name);
  const pct=q.km.complete&&a.km.complete&&a.km.value>0?q.km.value/a.km.value*100:null;
  const fam=[...q.families.values()].sort((x,y)=>y.days.size-x.days.size),maxFamily=Math.max(1,...fam.map(x=>x.days.size));
  const familyRows=fam.map(x=>'<div class="stats-mini-row"><strong>'+esc(x.name)+'</strong><span class="stats-line-track"><i style="width:'+x.days.size/maxFamily*100+'%;background:var(--accent-secondary)"></i></span><span class="stats-line-value">'+x.days.size+' ×</span></div>').join('');
  const dates=[...q.days.keys()].sort().reverse();
  const item=(icon,label,value)=>'<div><span class="stats-line-detail-label">'+calIcon(icon)+label+'</span><strong>'+value+'</strong></div>';
  const short=(new Date(to+'T12:00:00')-new Date(from+'T12:00:00'))/86400000<=45;
  detail='<div id="stats-line-detail" class="stats-line-detail-enter"><div class="stats-line-detail-kpis">'+item('km','Kilometry',shown(q.km))+item('type','Směny',q.shifts)+item('vehicle','Různé vozy',q.vehicles.size)+item('type','Různá pořadí',q.orders.size)+'</div>'+
  (pct!=null?'<div class="stats-line-share"><div><span>Podíl celkového nájezdu</span><strong>'+format(pct,1)+' %</strong></div><span class="stats-line-track"><i style="width:'+Math.min(100,pct)+'%;background:var(--accent-secondary)"></i></span></div>':'')+
  '<div class="stats-line-occurrence">'+calIcon('type')+'<span>'+esc(dateLabel(dates.at(-1))+' – '+dateLabel(dates[0]))+'</span></div>'+
  (state.compare?'<p>'+ (q.km.complete&&prior.km.complete?delta(q.km.value,prior.km.value,'km'):'Srovnání km není úplné')+'</p>':'')+
  '<div class="stats-line-chart-head"><h3>Vývoj v čase</h3>'+(!short?'<div class="stats-mini-switch">'+[['km','km'],['shifts','Směny']].map(([k,l])=>'<button type="button" data-line-chart-metric="'+k+'" aria-pressed="'+(lineChartMetric===k)+'">'+l+'</button>').join('')+'</div>':'')+'</div><div id="line-chart" class="stats-small-chart" role="img" aria-label="Vývoj linky"></div><h3>Typy vozů</h3>'+ (familyRows||'<p>Bez doložených typů.</p>')+lineDateChips(dates)+'</div>';
 }
 return panel('',summary,'',true)+panel('Žebříček linek',ranking)+panel(selected?'Linka '+selected.name:'Detail linky',detail)+(state.period==='all'&&ordered.length?panel('Dlouhodobý vývoj nejčastějších linek','<div id="line-history-chart" class="stats-chart" role="img" aria-label="Vývoj nejčastějších linek"></div><details class="stats-chart-data"><summary>Datové hodnoty</summary><div id="line-history-table"></div></details>','Pět linek podle zvolené metriky za celé období.',true):'');
}
function mountLines(a,b,from,to,prev){
 const code=state.selectedLine,el=root.querySelector('#line-chart');if(!code||!el)return;
 const span=(new Date(to+'T12:00:00')-new Date(from+'T12:00:00'))/86400000,grain=span<=45?'day':span<=730?'month':'year';
 const chartMetric=grain==='day'?'km':lineChartMetric;
 const values=(agg,c,f,t,g,field=chartMetric)=>Stats.lineSeries(agg,Stats.lineAnalysis(agg,c),f,t,g,field);
 const current=values(a,code,from,to,grain),prior=state.compare?values(b,code,prev.from,prev.to>=today?dayAdd(today,-1):prev.to,grain):[];
 const label=x=>grain==='day'&&x.key.length===10?Number(x.key.slice(8))+'. '+Number(x.key.slice(5,7))+'.':x.key.length===7?x.key.slice(5)+'. '+x.key.slice(0,4):x.key;
 const fmt=(x,field=chartMetric)=>x?.value==null?'—':(x.complete?'':'≥ ')+format(x.value,field==='km'?1:0)+(field==='km'?' km':' ×');
 const fallback=()=>{el.innerHTML='<div class="stats-chart-fallback">'+current.map((x,i)=>'<span>'+esc(label(x))+': '+esc(fmt(x))+(state.compare?' / '+esc(fmt(prior[i])):'')+'</span>').join('')+'</div>';};
 const base={grid:{left:8,right:12,top:25,bottom:28,containLabel:true},xAxis:{type:'category',data:current.map(label),axisLabel:{color:'#aaa',hideOverlap:true}},yAxis:{type:'value',min:0,axisLabel:{color:'#aaa'},splitLine:{lineStyle:{color:'#414348'}}}};
 const make=(rows,name,color,type='bar')=>({name,type,connectNulls:false,itemStyle:{color},lineStyle:{color},data:rows.map(x=>x?.value==null?null:{value:x.value,itemStyle:{color,opacity:x.complete?1:.55}})});
 try{const c=Charts?.mount(el,{...base,yAxis:{...base.yAxis,minInterval:chartMetric==='shifts'?1:undefined},tooltip:{trigger:'axis',confine:true,backgroundColor:chartToken('--surface','#1a1c20'),textStyle:{color:chartToken('--text-strong','#eee')},formatter:p=>{const i=p[0]?.dataIndex??0;return esc(label(current[i]))+'<br>'+esc(fmt(current[i]))+(state.compare?'<br>Srovnání: '+esc(fmt(prior[i])):'');}},series:[make(current,'Linka '+code,chartToken('--accent-secondary','#28c7c7')),...(state.compare?[make(current.map((_,i)=>prior[i]),'Srovnání','#92969c')]:[])]});if(!c)fallback();}catch(e){console.error(e);fallback();}
 const history=root.querySelector('#line-history-chart');if(!history)return;
 const top=[...a.lineMap.values()].sort((x,y)=>lineMetric==='km'?(metric(y.kmItems).value??-1)-(metric(x.kmItems).value??-1):y.shifts.size-x.shifts.size).slice(0,5),colors=['#60b9c9','#d5b16a','#8f91b9','#72928b','#b97b60'];
 const datasets=top.map(x=>values(a,x.name,from,to,'year',lineMetric)),keys=datasets[0]?.map(label)||[];
 const ht=root.querySelector('#line-history-table');ht.innerHTML='<table class="stats-table"><thead><tr><th>Rok</th>'+top.map(x=>'<th>'+esc(x.name)+'</th>').join('')+'</tr></thead><tbody>'+keys.map((k,i)=>'<tr><td>'+esc(k)+'</td>'+datasets.map(ds=>'<td>'+esc(fmt(ds[i],lineMetric))+'</td>').join('')+'</tr>').join('')+'</tbody></table>';
 try{const c=Charts?.mount(history,{...base,grid:{...base.grid,top:38},legend:{textStyle:{color:'#aaa'}},xAxis:{...base.xAxis,data:keys},tooltip:{trigger:'axis',confine:true,formatter:p=>{const i=p[0]?.dataIndex??0;return esc(keys[i])+top.map((x,j)=>'<br>'+esc(x.name+': '+fmt(datasets[j][i],lineMetric))).join('');}},series:top.map((x,i)=>make(datasets[i],x.name,colors[i],'line'))});if(!c){history.hidden=true;ht.parentElement.open=true;}}catch(e){console.error(e);history.hidden=true;ht.parentElement.open=true;}
}
let familyMetric='km',vehicleMetric='shifts',selectedFamily=null,vehicleExpanded=false,vehicleFamilyOnly=false,vehicleFilter='',historyMetric='percent';
const chartToken=(name,fallback)=>getComputedStyle(document.documentElement).getPropertyValue(name).trim()||fallback;
const familyColors={'14T':'#60b9c9','15T':'#d5b16a','T3':'#8f91b9','KT':'#72928b','52T':'#b97b60'};
const familyColor=name=>familyColors[name]||'#92969c';
function vehicleStats(a,from,to){
 const fresh=Stats.firstVehicles(state.db.shifts.filter(s=>s.date<today)).filter(x=>x.date>=from&&x.date<=to);
 const families=[...a.familyMap.values()].map(x=>({...x,m:metric(x.kmItems)}));
 const fv=x=>familyMetric==='km'?x.m.value:familyMetric==='shifts'?x.shifts.size:x.vehicles.size;
 families.sort((x,y)=>(fv(y)??-1)-(fv(x)??-1)||x.name.localeCompare(y.name,'cs'));
 if(!families.some(x=>x.name===selectedFamily))selectedFamily=families[0]?.name||null;
 const selected=families.find(x=>x.name===selectedFamily),q=selected?Stats.familyAnalysis(a,selected.name):null;
 const switches=(items,attr,current)=>'<div class="stats-mini-switch">'+items.map(([key,label])=>'<button type="button" '+attr+'="'+key+'" aria-pressed="'+(current===key)+'">'+label+'</button>').join('')+'</div>';
 const info=(icon,label,value)=>'<div><span class="stats-line-detail-label">'+calIcon(icon)+label+'</span><strong>'+value+'</strong></div>';
 const summary='<div class="stats-shift-metrics stats-shift-summary stats-line-summary">'+info('vehicle','Různé vozy',a.vehicles)+info('vehicle','Nově odjeté',fresh.length)+info('type','Typy vozů',families.length)+'</div>';
 const composition=switches([['km','km'],['shifts','Směny'],['count','Vozy']],'data-family-metric',familyMetric)+'<div class="stats-line-ranking">'+families.map((x,i)=>'<button type="button" class="stats-line-rank stats-family-rank" data-select-family="'+esc(x.name)+'" aria-pressed="'+(x===selected)+'"><span class="stats-rank-number">'+(i+1)+'.</span><strong>'+esc(x.name)+'</strong><span class="stats-line-track"><i style="width:'+((fv(x)??0)/Math.max(1,...families.map(f=>fv(f)??0))*100)+'%"></i></span><span class="stats-line-value">'+(familyMetric==='km'?shown(x.m):fv(x)+' ×')+'</span><span aria-hidden="true">›</span></button>').join('')+'</div>';
 const pct=q&&q.km.complete&&a.km.complete&&a.km.value>0?q.km.value/a.km.value*100:null;
 const detail=q?'<div id="stats-family-detail" class="stats-line-detail-enter"><div class="stats-line-detail-kpis stats-family-kpis">'+info('km','Kilometry',shown(q.km))+info('type','Směny',q.shifts)+info('vehicle','Různé vozy',q.vehicles.size)+'</div>'+(pct!=null?'<div class="stats-line-share"><div><span>Podíl celkového nájezdu</span><strong>'+format(pct,1)+' %</strong></div><span class="stats-line-track"><i style="width:'+Math.min(100,pct)+'%;background:var(--accent-secondary)"></i></span></div>':'')+'<h3>Vývoj nájezdu</h3><div id="family-chart" class="stats-small-chart" role="img" aria-label="Nájezd typu vozu"></div><button type="button" class="stats-line-more" data-family-vehicles>'+calIcon('vehicle')+' Zobrazit vozy typu '+esc(selected.name)+' '+calIcon('arrow')+'</button></div>':'<div class="empty">Bez doložených typů.</div>';
 if(vehicleFilter&&!families.some(x=>x.name===vehicleFilter))vehicleFilter='';
 const filterSet=vehicleFilter?Stats.familyAnalysis(a,vehicleFilter).vehicles:null;
 const typeByVehicle=new Map();for(const x of families)for(const id of x.vehicles){if(!typeByVehicle.has(id))typeByVehicle.set(id,[]);typeByVehicle.get(id).push(x.name);}
 const list=[...a.vehicleMap.values()].filter(x=>!filterSet||filterSet.has(x.name)).map(x=>({...x,m:metric(x.kmItems)})).sort((x,y)=>(vehicleMetric==='km'?(y.m.value??-1)-(x.m.value??-1):y.days.size-x.days.size)||x.name.localeCompare(y.name,'cs',{numeric:true}));
 const max=Math.max(1,...list.map(x=>vehicleMetric==='km'?x.m.value??0:x.days.size));
 const filter='<label class="stats-vehicle-filter"><select id="stats-vehicle-type-filter" aria-label="Filtrovat typ vozu"><option value="">Všechny typy</option>'+families.map(x=>'<option value="'+esc(x.name)+'" '+(vehicleFilter===x.name?'selected':'')+'>'+esc(x.name)+'</option>').join('')+'</select></label>';
 const ranking='<div class="stats-vehicle-controls">'+switches([['shifts','Směny'],['km','Kilometry']],'data-vehicle-metric',vehicleMetric)+filter+'</div><div class="stats-line-ranking">'+list.slice(0,vehicleExpanded?list.length:10).map((x,i)=>'<a class="stats-line-rank stats-vehicle-rank" data-vehicle-rank="'+esc(x.name)+'" href="vuz/'+encodeURIComponent(x.name)+'/"><span class="stats-rank-number">'+(i+1)+'.</span><strong>'+esc(x.name)+'<small>'+esc((typeByVehicle.get(x.name)||[]).join(' / '))+'</small></strong><span class="stats-line-track"><i style="width:'+((vehicleMetric==='km'?x.m.value??0:x.days.size)/max*100)+'%"></i></span><span class="stats-line-value">'+(vehicleMetric==='km'?shown(x.m):x.days.size+' ×')+'</span><span aria-hidden="true">›</span></a>').join('')+'</div>'+(list.length>10?'<button type="button" class="stats-line-more" data-vehicle-expand>'+ (vehicleExpanded?'Zobrazit méně':'Všechny vozy ('+list.length+')')+'</button>':'');
 const recent=[...fresh].sort((x,y)=>y.date.localeCompare(x.date)||x.id.localeCompare(y.id));
 const newRows=recent.map(x=>'<div class="stats-new-vehicle-row">'+calIcon('vehicle')+'<a href="vuz/'+encodeURIComponent(x.id)+'/">'+esc(x.id)+'</a><span>'+esc(x.family||'—')+'</span><a href="'+shiftHref(x.date)+'">'+esc(dateLabel(x.date))+'</a></div>').join('');
 const newPanel='<div id="new-vehicles-chart" class="stats-small-chart" role="img" aria-label="Nově odjeté vozy"></div>'+(recent.length>10?'<details class="stats-line-shift-list"><summary>Nové vozy ('+recent.length+')</summary><div class="stats-line-chip-reveal">'+newRows+'</div></details>':'<h3>Nové vozy ('+recent.length+')</h3>'+ (newRows||'<p>Žádné nové vozy.</p>'));
 return panel('',summary,'',true)+panel('Typy vozů',composition)+panel(selected?'Typ '+selected.name:'Detail typu',detail)+panel('Nejčastější vozy','<div id="stats-vehicle-ranking">'+ranking+'</div>')+panel('Nově odjeté vozy',newPanel)+panel('Vývoj skladby vozového parku',switches([['km','km'],['percent','%']],'data-history-metric',historyMetric)+'<div id="family-history-chart" class="stats-chart" role="img" aria-label="Vývoj skladby vozového parku"></div>','',true);
}
function mountVehicles(a,b,from,to,prev){
 const span=(new Date(to+'T12:00:00')-new Date(from+'T12:00:00'))/86400000,grain=span<=45?'day':span<=730?'month':'year';
 const base={grid:{left:8,right:12,top:25,bottom:28,containLabel:true},xAxis:{type:'category',axisLabel:{color:'#aaa',hideOverlap:true}},yAxis:{type:'value',min:0,axisLabel:{color:'#aaa'},splitLine:{lineStyle:{color:'#414348'}}}};
 const label=key=>key.length===10?Number(key.slice(8))+'. '+Number(key.slice(5,7))+'.':key.length===7?key.slice(5)+'. '+key.slice(0,4):key;
 const mount=(id,keys,datasets,extra={})=>{
  const el=root.querySelector('#'+id);if(!el)return;
  const fmt=x=>x?.value==null?'—':(x.complete===false?'≥ ':'')+format(x.value,extra.integer?0:1)+(extra.unit||'');
  try{const c=Charts?.mount(el,{...base,grid:{...base.grid,top:datasets.length>1?45:30},legend:datasets.length>1?{textStyle:{color:'#aaa'}}:undefined,xAxis:{...base.xAxis,data:keys.map(label)},yAxis:{...base.yAxis,...(extra.integer?{minInterval:1}:{}),...(extra.percent?{max:100,axisLabel:{color:'#aaa',formatter:'{value} %'}}:{})},tooltip:{trigger:'axis',confine:true,backgroundColor:chartToken('--surface','#1a1c20'),textStyle:{color:chartToken('--text-strong','#eee')},formatter:p=>{const i=p[0]?.dataIndex??0;return esc(label(keys[i]))+datasets.map(x=>'<br>'+esc(x.name+': '+fmt(x.rows[i]))).join('');}},series:datasets.map(x=>({name:x.name,type:'bar',stack:extra.stacked?'families':undefined,barMaxWidth:extra.stacked?64:32,itemStyle:{color:x.color},label:!extra.stacked?{show:keys.length<=45&&datasets.length===1,position:'top',color:'#b8bcc2',formatter:p=>p.value?format(p.value,0):''}:undefined,labelLayout:{hideOverlap:true},data:x.rows.map(v=>v?.value==null?null:{value:v.value,itemStyle:{opacity:v.complete===false?.55:1}})}))});if(c)return;}catch(e){console.error(e);}el.innerHTML='<div class="stats-chart-fallback">'+keys.map((k,i)=>'<span>'+esc(label(k))+': '+datasets.map(x=>esc(x.name+': '+fmt(x.rows[i]))).join(' · ')+'</span>').join('')+'</div>';
 };
 const accent=chartToken('--accent-secondary','#28c7c7');
 if(selectedFamily){const q=Stats.familyAnalysis(a,selectedFamily),rows=Stats.lineSeries(a,q,from,to,grain,'km'),datasets=[{name:selectedFamily,color:accent,rows}];if(state.compare){const prior=Stats.lineSeries(b,Stats.familyAnalysis(b,selectedFamily),prev.from,prev.to>=today?dayAdd(today,-1):prev.to,grain,'km');datasets.push({name:'Srovnání',color:'#92969c',rows:rows.map((_,i)=>prior[i])});}mount('family-chart',rows.map(x=>x.key),datasets,{unit:' km'});}
 const fresh=Stats.firstVehicles(state.db.shifts.filter(s=>s.date<today)),buckets=Stats.series(a,from,to,grain,'shifts');
 const newRows=buckets.map(x=>({value:fresh.filter(v=>v.date>=x.from&&v.date<=x.to).length,complete:!x.missing}));mount('new-vehicles-chart',buckets.map(x=>x.key),[{name:'Nové vozy',color:accent,rows:newRows}],{integer:true});
 const hist=Stats.familyHistory(a,from,to,span<=62?'week':span<=366?'month':'year'),names=[...new Set(hist.flatMap(x=>[...x.groups.keys()]))].filter(name=>hist.some(x=>(x.groups.get(name)?.value??0)>0||x.groups.get(name)?.complete===false)).sort((x,y)=>x==='__unknown'?1:y==='__unknown'?-1:x.localeCompare(y,'cs'));
 const percent=historyMetric==='percent';
 const datasets=names.map(name=>({name:name==='__unknown'?'Nepřiřazené / smíšené':name,color:name==='__unknown'?'#55585d':familyColor(name),rows:hist.map(x=>{const total=[...x.groups.values()].reduce((n,m)=>n+(m.value??0),0),m=x.groups.get(name),complete=x.complete&&[...x.groups.values()].every(m=>m.complete);return {value:percent?(total>0&&complete?(m?.value??0)/total*100:null):(m?m.value:complete?0:null),complete};})}));
 mount('family-history-chart',hist.map(x=>x.key),datasets,{unit:percent?' %':' km',percent,stacked:true});
}
function distanceStats(a){
 const complete=a.w.map(s=>({s,m:kmOf(s)})).filter(x=>x.m.complete&&x.m.value!=null);
 const avg=complete.length?complete.reduce((v,x)=>v+x.m.value,0)/complete.length:null;
 const cumulative=Stats.cumulativeMonths(a);
 return panel('Kilometry po měsících',timeline(a,'km'),'Přiblížení kliknutím na konkrétní měsíc.',true)+
 panel('Průměr a úplnost','<div class="stats-records"><div class="stats-record data-card panel-padded"><span>Průměr na úplnou směnu</span><strong>'+(avg==null?'—':format(avg)+' km')+'</strong></div><div class="stats-record data-card panel-padded"><span>Směny s úplnými km</span><strong>'+complete.length+' / '+a.shifts+'</strong></div></div>')+
 panel('Doložená kumulativní kilometráž',bars(new Map(cumulative.map(x=>[x.name,x])),x=>x.value,x=>x.name,240,false,true),'Kumulativní součet zahrnuje jen známé hodnoty, proto může být pouze dolní hranicí.',true);
}
function timeStats(a){
 const starts=new Map(),hours=new Map(),weekday=new Map(['Ne','Po','Út','St','Čt','Pá','So'].map((x,i)=>[i,{name:x,count:0}]));
 for(const s of a.w){
  const first=s.parts.find(p=>p.start);
  if(first){const h=Number(first.start.split(':')[0]);const bucket=String(h).padStart(2,'0')+':00';const item=starts.get(bucket)||{name:bucket,count:0};item.count++;starts.set(bucket,item)}
  const day=new Date(s.date+'T12:00:00').getDay();weekday.get(day).count++;
 }
 return panel('Začátky směn podle hodiny',bars(starts,x=>x.count,x=>x.name,24),'Vychází z prvního doloženého času směny.')+
 panel('Pracovní dny týdne',bars(weekday,x=>x.count,x=>x.name,7))+
 panel('Odpracovaný čas po měsících',timeline(a,'time'),'Délka směny včetně BP, u šejdrů bez mezery mezi bloky.',true);
}
function depotStats(a){
 return panel('Počet směn podle vozoven',bars(a.depotMap,x=>x.shifts,x=>x.name,25))+
 panel('Kilometráž podle vozoven',bars(a.depotMap,x=>metric(x.kmItems),x=>x.name,25),'Při neúplných km jde pouze o součet známých hodnot.')+
 panel('Souhrn vozoven',breakdownTable(a.depotMap),'Vozovna je převzata z doloženého přiřazení směny.',true);
}
function overview(a,b,from,to,prev){
 const metrics=[['km','Kilometry',a.km,b.km],['time','Pracovní čas',a.time,b.time],['shifts','Směny',{value:a.shifts,complete:true},{value:b.shifts,complete:true}]];
 const buttons=metrics.map(([key,label,m,p])=>'<button type="button" class="stats-metric-select" data-metric="'+key+'" aria-pressed="'+(overviewMetric===key)+'"><span>'+esc(m.complete?label:key==='km'?'Doložené km':key==='time'?'Doložený čas':label)+'</span><strong>'+esc(m.value==null?'—':key==='time'?duration(m.value):format(m.value,key==='km'?1:0))+(key==='km'&&m.value!=null?' <small>km</small>':'')+'</strong>'+(!m.complete?'<span class="stats-info" title="Neúplný součet doložených hodnot">ⓘ Neúplné údaje</span>':'')+(state.compare?'<small>'+((m.complete&&p.complete)?(key==='time'?deltaTime(m.value,p.value):delta(m.value,p.value,key==='km'?'km':'',key==='shifts'?0:1)):'Srovnání není úplné')+'</small>':'')+'</button>').join('');
 const modes=[['bar','Sloupce','<path d="M5 19V11M12 19V5M19 19V8"/>'],['line','Spojnice','<path d="m3 17 6-7 5 4 7-9"/>'],['cumulative','Kumulativně','<path d="m3 19 6-5 5-2 7-8"/>']];
 const controls=modes.map(([key,label,icon])=>'<button type="button" data-chart-mode="'+key+'" aria-pressed="'+(overviewMode===key)+'" aria-label="'+label+'" title="'+label+'"><svg viewBox="0 0 24 24" width="22" height="22" stroke="currentColor" stroke-width="2" fill="none">'+icon+'</svg></button>').join('');
 const complete=a.w.map(kmOf).filter(x=>x.complete&&x.value!=null),avg=complete.length?complete.reduce((n,x)=>n+x.value,0)/complete.length:null;
 const families=[...a.familyMap.values()].map(x=>({name:x.name,m:metric(x.kmItems)})).sort((x,y)=>(y.m.value??-1)-(x.m.value??-1));
 const mini=(rows,unit,kind)=>{const max=Math.max(1,...rows.map(x=>x.value??0));return rows.length?'<div class="stats-mini-ranking">'+rows.map(x=>'<button type="button" class="stats-mini-row" data-overview-kind="'+kind+'" data-overview-code="'+esc(x.name)+'"><strong>'+esc(x.name)+'</strong><span class="stats-line-track"><i style="width:'+((x.value??0)/max*100)+'%;background:'+ (kind==='vehicles'?familyColor(x.name):'#92969c')+'"></i></span><span class="stats-line-value">'+(x.value==null?'—':(x.complete===false?'≥ ':'')+format(x.value,unit==='km'?1:0)+' '+unit)+'</span></button>').join('')+'</div>':'<p>Bez doložených údajů.</p>';};
 const lines=[...a.lineMap.values()].sort((x,y)=>y.shifts.size-x.shifts.size||x.name.localeCompare(y.name,'cs',{numeric:true})).slice(0,5).map(x=>({name:x.name,value:x.shifts.size}));
 const depots=[...a.depotMap.values()].sort((x,y)=>y.shifts-x.shifts).map(x=>({name:x.name,value:x.shifts}));
 return panel('', '<div class="stats-metric-picker">'+buttons+'</div><div class="stats-chart-toolbar"><strong id="overview-chart-label">Vývoj v čase</strong><div class="stats-chart-modes">'+controls+'</div></div><div id="overview-chart" class="stats-chart" role="img" aria-labelledby="overview-chart-label"></div><div class="stats-secondary">'+[['Různé linky',a.lines],['Různé vozy',a.vehicles],['km / úplnou směnu',avg==null?'—':format(avg)]].map(([l,v])=>'<div><span>'+l+'</span><strong>'+v+'</strong></div>').join('')+'</div>','',true)+ '<div class="stats-overview-bottom">'+panel('Nejčastější linky',mini(lines,'×','lines'))+panel('Typy vozů',mini(families.map(x=>({name:x.name,...x.m})),'km','vehicles'))+panel('Vozovny',mini(depots,'×','shifts'))+'</div>';
}
function mountOverview(a,b,from,to,prev){
 const el=root.querySelector('#overview-chart');if(!el)return;
 const days=Math.round((new Date(to+'T12:00:00')-new Date(from+'T12:00:00'))/86400000)+1;
 const grain=days<=45?'day':days<=730?'month':'year',cum=overviewMode==='cumulative';
 const current=Stats.series(a,from,to,grain,overviewMetric,cum),prior=state.compare?Stats.series(b,prev.from,prev.to>=today?dayAdd(today,-1):prev.to,grain,overviewMetric,cum):[];
 const label=x=>grain==='year'?x.key:grain==='month'?x.key.slice(5)+'. '+x.key.slice(0,4):x.key.slice(8)+'. '+x.key.slice(5,7)+'.';
 const val=x=>x?.value==null?'—':(x.complete?'':'≥ ')+(overviewMetric==='time'?duration(x.value):format(x.value,overviewMetric==='km'?1:0)+(overviewMetric==='km'?' km':''));
 const drill=x=>{if(!x)return;if(grain==='day'){if(a.rows.some(s=>s.date===x.key&&s.actualShift))location.href=shiftHref(x.key);return;}state.drill={from:x.from,to:x.to};render();root.querySelector('#stats-back')?.focus();};
 const type=overviewMode==='bar'?'bar':'line';
 const make=(rows,name,color)=>({name,type,connectNulls:false,showSymbol:rows.length<45,symbolSize:5,itemStyle:{color},lineStyle:{color,width:2},label:{show:current.length<=15&&!state.compare,position:'top',color:'#b8bcc2',fontSize:11,formatter:p=>{const x=rows[p.dataIndex];return x?.value==null?'':(x.complete?'':'≥ ')+(overviewMetric==='time'?duration(x.value):format(x.value,0));}},labelLayout:{hideOverlap:true},data:current.map((_,i)=>{const x=rows[i];return x?.value==null?null:{value:x.value,itemStyle:!x.complete?{color,opacity:.65,decal:{symbol:'rect',dashArrayX:[1,0],dashArrayY:[2,4],rotation:Math.PI/4}}:{color}};})});
 const series=[make(current,'Vybrané období',chartToken('--accent-secondary','#28c7c7'))];if(state.compare)series.push(make(prior,comparisonLabel(prev.from,prev.to),'#888'));
 let chart;try{chart=Charts?.mount(el,{textStyle:{fontFamily:'Barlow, sans-serif',color:'#aaa'},legend:state.compare?{textStyle:{color:'#aaa'},data:series.map(x=>x.name)}:undefined,grid:{left:12,right:14,top:state.compare?48:35,bottom:24,containLabel:true},tooltip:{trigger:'axis',confine:true,backgroundColor:chartToken('--surface','#1a1c20'),borderColor:chartToken('--line','#393c43'),textStyle:{color:chartToken('--text-strong','#f1f2f4')},formatter:params=>{const i=params[0]?.dataIndex??0;return esc(label(current[i]))+'<br>'+esc(val(current[i]))+(state.compare?'<br>'+esc(prior[i]?label(prior[i]):comparisonLabel(prev.from,prev.to))+': '+esc(val(prior[i])):'');}},xAxis:{type:'category',data:current.map(label),axisLabel:{color:'#aaa',hideOverlap:true},axisLine:{lineStyle:{color:'#555'}}},yAxis:{type:'value',min:0,axisLabel:{color:'#aaa',formatter:v=>overviewMetric==='time'?duration(v):format(v,0)},splitLine:{lineStyle:{color:'#414348'}}},series},p=>drill(current[p.dataIndex]));}catch(error){console.error('Graf statistik se nepodařilo vykreslit.',error);Charts?.dispose();}
 if(!chart){el.innerHTML='<div class="stats-chart-fallback">'+current.map(x=>'<button type="button" data-fallback-date="'+esc(x.key)+'">'+esc(label(x))+': '+esc(val(x))+'</button>').join('')+'</div>';el.addEventListener('click',e=>{const btn=e.target.closest('[data-fallback-date]');if(btn)drill(current.find(x=>x.key===btn.dataset.fallbackDate));});}
}
let milestoneFilter='all',milestoneExpanded=false;
const milestoneLabels={km:'osobních km',time:'hodin',shifts:'pracovních směn',vehicles:'různých vozů',lines:'různých linek'};
const milestoneNames={km:'Kilometry',time:'Pracovní čas',shifts:'Směny',vehicles:'Vozy',lines:'Linky',family:'Nové rodiny'};
function milestoneValue(kind,value){return kind==='family'?'První doložený výskyt '+value:format(kind==='time'?value/60:value,kind==='km'?1:0)+' '+milestoneLabels[kind];}
function recordStats(a,from,to){
 const all=cachedAggregate(state.db.minDate||today,dayAdd(today,-1));
 const scoped=Stats.recordAnalysis(a,from,to,state.db.indexes.lineByCode),career=Stats.recordAnalysis(all,state.db.minDate||today,dayAdd(today,-1),state.db.indexes.lineByCode).career;
 const milestones=Stats.milestones(all.rows).reverse(),progress=Stats.careerProgress(all);
 const km=progress[0],fmtRecord=(value,unit)=>unit==='km'?format(value,1)+' km':unit==='time'?duration(value)+' h':unit==='days'?format(value,0)+' dní':format(value,0)+' ×';
 const link=(x,scope,key)=>{
  if(x.code)return key==='line'?'<a href="'+statHref('lines',{line:x.code,period:'all'})+'">'+esc(x.code)+'</a>':'<a href="vuz/'+encodeURIComponent(x.code)+'/">'+esc(x.code)+'</a>';
  if(scope==='day')return '<a href="'+shiftHref(x.date)+'">'+esc(dateLabel(x.date))+'</a>';
  const label=scope==='month'?new Date(x.from+'T12:00:00').toLocaleDateString('cs-CZ',{month:'long',year:'numeric'}):scope==='year'?x.from.slice(0,4):dateLabel(x.from)+' – '+dateLabel(x.to);
  return '<a href="'+statHref('overview',{period:'custom',from:x.from,to:x.to})+'">'+esc(label)+'</a>';
 };
 const recordsList=(items,scope)=>items.length?'<div class="stats-record-list">'+items.map(x=>'<div class="stats-record-row"><div><span>'+esc(x.label)+'</span><div class="stats-record-links">'+x.entries.map(e=>link(e,scope,x.key)).join(' · ')+'</div></div><strong>'+ (x.entries.some(e=>e.complete===false)?'≥ ':'')+esc(fmtRecord(x.value,x.unit))+'</strong></div>').join('')+'</div>':'<div class="empty empty--inline">Žádné doložené rekordy.</div>';
 const progressHtml=p=>p.value==null?'<div class="stats-progress-row"><span>'+milestoneNames[p.kind]+'</span><strong>—</strong></div>':'<div class="stats-progress-row"><div><span>'+milestoneNames[p.kind]+'</span><strong>'+esc(milestoneValue(p.kind,p.value))+'</strong></div><span class="stats-progress-target">'+esc(milestoneValue(p.kind,p.next))+'</span><div class="stats-line-track"><i style="width:'+Math.min(100,p.progress*100)+'%"></i></div><small>'+esc(milestoneValue(p.kind,p.remaining))+' do dalšího doloženého milníku</small></div>';
 const hero='<div class="stats-career-hero"><div><span>Celková doložená kilometráž</span><strong>'+ (km.value==null?'—':format(km.value,1)+' <small>km</small>')+'</strong></div>'+ (km.value==null?'':progressHtml(km))+'</div>';
 const filtered=milestones.filter(x=>milestoneFilter==='all'||x.kind===milestoneFilter),visible=filtered.slice(0,milestoneExpanded?filtered.length:8);
 const filters='<div class="stats-mini-switch">'+[['all','Vše'],...Object.entries(milestoneNames)].map(([key,label])=>'<button type="button" data-milestone-filter="'+key+'" aria-pressed="'+(milestoneFilter===key)+'">'+label+'</button>').join('')+'</div>';
 const history=filters+'<div class="stats-milestone-history">'+visible.map(x=>'<div class="stats-milestone-event"><i aria-hidden="true"></i><div><strong>'+esc(milestoneValue(x.kind,x.value))+'</strong><span>'+esc(milestoneNames[x.kind])+'</span></div><a href="'+shiftHref(x.date)+'">'+esc(dateLabel(x.date))+' →</a></div>').join('')+'</div>'+(!visible.length?'<p>Žádné doložené milníky.</p>':'')+(filtered.length>8?'<button type="button" class="stats-line-more" data-milestone-expand>'+(milestoneExpanded?'Zobrazit méně':'Celá historie ('+filtered.length+')')+'</button>':'');
 return panel('',hero,'Kariérní součet nezávisí na zvoleném období.',true)+panel('Rekordy za směnu',recordsList(scoped.day,'day'))+panel('Rekordy za měsíc',recordsList(scoped.month,'month'))+panel('Rekordy za rok',recordsList(scoped.year,'year'))+panel('Za celou kariéru',recordsList(career,'career'))+panel('Další kariérní milníky',progress.slice(1).map(progressHtml).join(''),'Dosažení podle doložené evidence.',true)+panel('Historie milníků',history,'Datum znamená první doložené dosažení v evidenci, nikoliv nutně skutečné historické prvenství.',true);
}
const aggregationCache=new Map();
function cachedAggregate(from,to){const key=from+'|'+to;if(!aggregationCache.has(key)){if(aggregationCache.size>=12)aggregationCache.delete(aggregationCache.keys().next().value);aggregationCache.set(key,aggregate(from&&to?range(from,to):[]));}return aggregationCache.get(key);}
// Statistics range picker: one calendar, two dates, explicit apply.
let rangeDraft=null,periodMenu=null;
const closedDate=()=>dayAdd(today,-1);
const monthLabel=date=>new Date(date+'T12:00:00').toLocaleDateString('cs-CZ',{month:'long',year:'numeric'});
function rangeButton(kind,from,to){
 return '<button type="button" class="stats-picker-button" id="stats-range-'+kind+'" data-range-kind="'+kind+'" aria-haspopup="dialog" aria-expanded="false"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="16"/><path d="M7 3v4m10-4v4M3 11h18"/></svg><span>'+esc(dateLabel(from)+' – '+dateLabel(to))+'</span><span class="stats-picker-chevron" aria-hidden="true">⌄</span></button>';
}
function closePeriodPopup(restore=true){
 const popup=root.querySelector('.stats-picker-popup');if(!popup)return;
 const trigger=document.getElementById(popup.dataset.trigger);
 popup.remove();trigger?.setAttribute('aria-expanded','false');rangeDraft=null;periodMenu=null;
 if(restore)trigger?.focus({preventScroll:true});
}
function placePopup(button,html){
 closePeriodPopup(false);
 button.insertAdjacentHTML('afterend',html);
 button.setAttribute('aria-expanded','true');
 const popup=root.querySelector('.stats-picker-popup');
 popup.dataset.trigger=button.id;
 return popup;
}
function rangeHTML(){
 const {view,from,to}=rangeDraft,y=Number(view.slice(0,4)),m=Number(view.slice(5,7))-1;
 const first=new Date(y,m,1),offset=(first.getDay()+6)%7,last=new Date(y,m+1,0).getDate();
 const min=state.db.minDate||closedDate(),max=closedDate(),months=Array.from({length:12},(_,i)=>String(i+1).padStart(2,'0'));
 const years=Array.from({length:Math.max(1,Number(max.slice(0,4))-Number(min.slice(0,4))+1)},(_,i)=>String(Number(min.slice(0,4))+i));
 const options=(values,current,labels)=>values.map((v,i)=>'<option value="'+v+'" '+(v===current?'selected':'')+'>'+esc(labels?labels[i]:v)+'</option>').join('');
 const cells=Array.from({length:offset},()=>'<span></span>').join('')+Array.from({length:last},(_,i)=>{
 const date=isoDate(new Date(y,m,i+1)),inside=from&&date>=from&&date<=(to||from),edge=date===from||date===to;
 return '<button type="button" data-range-date="'+date+'" class="stats-picker-day'+(inside?' in-range':'')+(edge?' range-edge':'')+'" aria-label="'+esc(dateLabel(date))+'" aria-pressed="'+Boolean(inside)+'" '+(date<min||date>max?'disabled':'')+'>'+(i+1)+'</button>';
 }).join('');
 const prev=isoDate(new Date(y,m-1,1)),next=isoDate(new Date(y,m+1,1));
 return '<div class="stats-picker-popup stats-range-popup" role="dialog" aria-label="Výběr období"><div class="stats-picker-head"><button type="button" data-range-nav="-1" aria-label="Předchozí měsíc" '+(prev.slice(0,7)<min.slice(0,7)?'disabled':'')+'>‹</button><select id="stats-range-month" aria-label="Měsíc kalendáře">'+options(months,view.slice(5,7),months.map((_,i)=>new Date(2000,i,1).toLocaleDateString('cs-CZ',{month:'long'})))+'</select><select id="stats-range-year" aria-label="Rok kalendáře">'+options(years,String(y))+'</select><button type="button" data-range-nav="1" aria-label="Další měsíc" '+(next.slice(0,7)>max.slice(0,7)?'disabled':'')+'>›</button></div><div class="stats-picker-week">'+['Po','Út','St','Čt','Pá','So','Ne'].map(x=>'<span>'+x+'</span>').join('')+'</div><div class="stats-picker-grid">'+cells+'</div><div class="stats-picker-summary" aria-live="polite">'+(from?esc(dateLabel(from)+(to?' – '+dateLabel(to):' · vyber konec')):'Vyber začátek období')+'</div><div class="stats-picker-actions"><button type="button" data-range-reset>Vymazat</button><button type="button" data-range-cancel>Zrušit</button><button type="button" data-range-apply '+(!from||!to?'disabled':'')+'>Použít</button></div></div>';
}
function refreshRange(focus){
 const popup=root.querySelector('.stats-range-popup');if(!popup||!rangeDraft)return;
 const trigger=popup.dataset.trigger;popup.outerHTML=rangeHTML();
 const next=root.querySelector('.stats-range-popup');next.dataset.trigger=trigger;
 if(focus)next.querySelector(focus)?.focus({preventScroll:true});
}
function openRange(button){
 if(button.getAttribute('aria-expanded')==='true'){closePeriodPopup();return;}
 const kind='main',p=interval(),from=p.from,to=p.to;
 const min=state.db.minDate||closedDate(),max=closedDate(),anchor=validDate(to)&&to>=min&&to<=max?to:validDate(from)&&from>=min&&from<=max?from:max;
 const draft={kind,from:validDate(from)&&from>=min&&from<=max?from:'',to:validDate(to)&&to>=min&&to<=max?to:'',view:anchor.slice(0,7)+'-01'};
 rangeDraft=draft;const html=rangeHTML();const popup=placePopup(button,html);rangeDraft=draft;popup.querySelector('.range-edge:not(:disabled), .stats-picker-day:not(:disabled)')?.focus({preventScroll:true});
}
function pickerSelect(id,label,options,value){
 const display=options.find(x=>x[0]===value)?.[1]||value;
 return '<div class="stats-picker-wrap"><button type="button" id="'+id+'" class="stats-picker-button" data-period-picker="'+id+'" aria-label="'+esc(label+': '+display)+'" aria-haspopup="dialog" aria-expanded="false"><span>'+esc(display)+'</span><span class="stats-picker-chevron" aria-hidden="true">⌄</span></button><template data-picker-options="'+id+'">'+options.map(([k,v])=>'<button type="button" data-period-option="'+esc(k)+'" aria-pressed="'+(k===value)+'">'+esc(v)+'</button>').join('')+'</template></div>';
}
function choosePeriod(id,value){
 const keys={'stats-period':'period','stats-year':'year','stats-month':'month'};
 state[keys[id]]=value;state.drill=null;
 if(id==='stats-period'&&value==='last30')rollingEnd='';
 if(state.period==='all')state.compare=false;
 closePeriodPopup(false);render();
 const trigger=document.getElementById(id);
 if(id==='stats-period'&&value==='custom'){const range=document.getElementById('stats-range-main');if(range)openRange(range);}
 else trigger?.focus({preventScroll:true});
}
function periodControls(years,from,to,prev){
 const movable=['year','month','last30'].includes(state.period),closed=dayAdd(today,-1);
 const latest=state.period==='last30'?to>=closed:state.period==='year'?Number(state.year)>=now.getFullYear():state.period==='month'?state.year+'-'+state.month>=today.slice(0,7):true;
 const opts=[['year','Rok'],['month','Měsíc'],['last30','Posledních 30 dní'],['all','Celá historie'],['custom','Vlastní rozsah']];
 const select=pickerSelect;
 return '<div class="stats-period-bar"><button type="button" class="stats-nav-button" id="stats-prev" aria-label="Předchozí období" '+(!movable?'disabled':'')+'>‹</button><div class="stats-period-inline">'+select('stats-period','Druh období',opts,state.period)+(['year','month'].includes(state.period)?select('stats-year','Rok',years.map(y=>[y,y]),state.year):'')+(state.period==='month'?select('stats-month','Měsíc',Array.from({length:12},(_,i)=>[String(i+1).padStart(2,'0'),new Date(2000,i,1).toLocaleDateString('cs-CZ',{month:'long'})]),state.month):'')+(state.period==='custom'?'<div class="stats-picker-wrap">'+rangeButton('main',from,to)+'</div>':'')+(state.period==='last30'||state.period==='all'?'<span class="stats-inline-range">'+esc(dateLabel(from)+' – '+dateLabel(to))+'</span>':'')+'</div><button type="button" class="stats-nav-button" id="stats-next" aria-label="Následující období" '+(!movable||latest?'disabled':'')+'>›</button>'+(canCompare()?'<button type="button" class="stats-nav-button stats-compare-icon" id="stats-compare" aria-label="'+(state.compare?'Vypnout':'Zapnout')+' automatické srovnání" title="'+(state.compare?'Vypnout':'Zapnout')+' automatické srovnání" aria-pressed="'+state.compare+'"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="M3 19V5M3 19h18M6 15l4-5 4 3 6-7M15 6h5v5"/></svg></button>':'')+'</div>'+(state.drill?'<div class="stats-selected"><span>'+esc(dateLabel(from)+' – '+dateLabel(to))+'</span><button type="button" id="stats-back" class="ui-control">Zpět na období</button></div>':'');
}
function render(){
 closePeriodPopup(false);closeCalendarPopover();
 const {from,to}=interval(),valid=from<=to;
 if(!canCompare())state.compare=false;
 const a=cachedAggregate(valid?from:null,valid?to:null);
 const prev=previousInterval(from,to),b=cachedAggregate(state.compare&&valid&&prev.from<=prev.to?prev.from:null,state.compare&&valid&&prev.from<=prev.to?prev.to:null);
 const years=[...new Set(state.db.shifts.map(s=>s.date.slice(0,4)))].sort().reverse();
 if(!years.includes(state.year))years.unshift(state.year);
 const focusedId=root.contains(document.activeElement)?document.activeElement.id:'';
 let tablist=root.querySelector('.stats-tabs');
 if(!tablist){
   root.innerHTML='<div class="stats-tabs" role="tablist" aria-label="Oblasti statistik">'+tabs.map(([id,label])=>'<button class="ui-control" type="button" role="tab" id="stats-tab-'+id+'" aria-controls="stats-panel" data-tab="'+id+'">'+label+'</button>').join('')+'</div><div id="stats-content"></div>';
   tablist=root.querySelector('.stats-tabs');
 }
 for(const tab of tablist.children){
   const active=tab.dataset.tab===state.tab;
   tab.setAttribute('aria-selected',String(active));
   tab.tabIndex=active?0:-1;
 }
 const content=root.querySelector('#stats-content');
 Charts?.dispose();
 content.innerHTML=
 periodControls(years,from,to,prev)+
  '<div class="stats-grid" role="tabpanel" tabindex="0" id="stats-panel" aria-labelledby="stats-tab-'+state.tab+'">'+(
 state.tab==='overview'
 ? overview(a,b,from,to,prev)
 :state.tab==='shifts'?shiftStats(a,from,to)
 :state.tab==='lines'?lineStats(a,b,from,to)
 :state.tab==='vehicles'?vehicleStats(a,from,to)
 :recordStats(a,from,to)
 )+'</div>';;
 if(state.tab==='overview'&&valid)mountOverview(a,b,from,to,prev);
 if(state.tab==='shifts'&&valid)mountShifts(a,from,to);
 if(state.tab==='lines'&&valid)mountLines(a,b,from,to,prev);
 if(state.tab==='vehicles'&&valid)mountVehicles(a,b,from,to,prev);
 if(focusedId)document.getElementById(focusedId)?.focus({preventScroll:true});
 const query=new URLSearchParams({tab:state.tab,period:state.period,year:state.year,month:state.month});if(state.from)query.set('from',state.from);if(state.to)query.set('to',state.to);if(state.selectedLine&&state.tab==='lines')query.set('line',state.selectedLine);if(state.period==='last30'&&rollingEnd)query.set('rollingEnd',rollingEnd);if(state.drill){query.set('drillFrom',state.drill.from);query.set('drillTo',state.drill.to);}history.replaceState(null,'',location.pathname+'?'+query);
}
function selectTab(tab){
 if(state.tab!==tab.dataset.tab){
   state.tab=tab.dataset.tab;
   state.selectedLine=null;
   render();
 }
 tab.focus({preventScroll:true});
 tab.scrollIntoView({block:'nearest',inline:'nearest'});
}
root.addEventListener('keydown',e=>{
 const tab=e.target.closest('[role=tab]');
 if(!tab)return;
 const buttons=[...tab.parentElement.children];
 const index=buttons.indexOf(tab);
 const next={ArrowLeft:(index+buttons.length-1)%buttons.length,ArrowRight:(index+1)%buttons.length,Home:0,End:buttons.length-1}[e.key];
 if(next===undefined)return;
 e.preventDefault();
 selectTab(buttons[next]);
});
root.addEventListener('change',e=>{
 const id=e.target.id,value=e.target.value;
 if(id==='stats-vehicle-type-filter'){vehicleFilter=value;vehicleExpanded=false;render();root.querySelector('#stats-vehicle-type-filter')?.focus({preventScroll:true});return;}
 if(rangeDraft&&['stats-range-month','stats-range-year'].includes(id)){const y=id==='stats-range-year'?value:rangeDraft.view.slice(0,4),m=id==='stats-range-month'?value:rangeDraft.view.slice(5,7);rangeDraft.view=y+'-'+m+'-01';refreshRange('#'+id);return;}
 if(id==='stats-calendar-year'){calendarYear=value;render();return;}
 const changes={'stats-period':'period','stats-year':'year','stats-month':'month'};
 if(changes[id]){state[changes[id]]=value;state.drill=null;if(id==='stats-period'&&value==='last30')rollingEnd='';if(state.period==='all')state.compare=false;render()}
});
root.addEventListener('click',e=>{
 const heatYear=e.target.closest('[data-heat-year]');if(heatYear){moveHeatYear(Number(heatYear.dataset.heatYear));return;}
 const rp=e.target.closest('[data-range-kind]'),pp=e.target.closest('[data-period-picker]'),option=e.target.closest('[data-period-option]');
 if(rp){openRange(rp);return;}
 if(pp){if(pp.getAttribute('aria-expanded')==='true'){closePeriodPopup();return;}const tpl=pp.parentElement.querySelector('template');const id=pp.dataset.periodPicker;const popup=placePopup(pp,'<div class="stats-picker-popup stats-option-popup" role="dialog" aria-label="'+esc(pp.getAttribute('aria-label'))+'">'+tpl.innerHTML+'</div>');periodMenu=id;popup.querySelector('[aria-pressed=true]')?.focus({preventScroll:true});return;}
 if(option&&periodMenu){choosePeriod(periodMenu,option.dataset.periodOption);return;}
 if(rangeDraft){
  const nav=e.target.closest('[data-range-nav]'),day=e.target.closest('[data-range-date]');
  if(nav){const d=new Date(rangeDraft.view+'T12:00:00');d.setMonth(d.getMonth()+Number(nav.dataset.rangeNav));rangeDraft.view=isoDate(d);refreshRange('[data-range-nav="'+nav.dataset.rangeNav+'"]');return;}
  if(day){const date=day.dataset.rangeDate;if(!rangeDraft.from||rangeDraft.to){rangeDraft.from=date;rangeDraft.to='';}else{rangeDraft.to=date;if(rangeDraft.to<rangeDraft.from)[rangeDraft.from,rangeDraft.to]=[rangeDraft.to,rangeDraft.from];}refreshRange('[data-range-date="'+date+'"]');return;}
  if(e.target.closest('[data-range-reset]')){rangeDraft.from='';rangeDraft.to='';refreshRange('[data-range-reset]');return;}
  if(e.target.closest('[data-range-cancel]')){closePeriodPopup();return;}
  if(e.target.closest('[data-range-apply]')&&rangeDraft.from&&rangeDraft.to){const {kind,from,to}=rangeDraft;state.period='custom';state.from=from;state.to=to;state.drill=null;closePeriodPopup(false);render();document.getElementById('stats-range-'+kind)?.focus({preventScroll:true});return;}
 }
 if(!e.target.closest('.stats-picker-popup'))closePeriodPopup(false);

 const mini=e.target.closest('[data-overview-kind]');if(mini){const kind=mini.dataset.overviewKind,code=mini.dataset.overviewCode;state.tab=kind;state.selectedLine=kind==='lines'?code:null;if(kind==='vehicles')selectedFamily=code;render();if(kind==='shifts')root.querySelector('[data-depot-mode]')?.scrollIntoView({block:'center'});return;}
 const mf=e.target.closest('[data-milestone-filter]');if(mf){milestoneFilter=mf.dataset.milestoneFilter;milestoneExpanded=false;render();return;}if(e.target.closest('[data-milestone-expand]')){milestoneExpanded=!milestoneExpanded;render();return;}
 const fm=e.target.closest('[data-family-metric]'),sf=e.target.closest('[data-select-family]'),vm=e.target.closest('[data-vehicle-metric]'),hm=e.target.closest('[data-history-metric]');
 if(hm){historyMetric=hm.dataset.historyMetric;render();return;}
 if(fm||vm||e.target.closest('[data-vehicle-expand]')){const before=new Map([...root.querySelectorAll('[data-select-family],[data-vehicle-rank]')].map(el=>[el.dataset.selectFamily||el.dataset.vehicleRank,el.getBoundingClientRect().top]));if(fm)familyMetric=fm.dataset.familyMetric;else if(vm)vehicleMetric=vm.dataset.vehicleMetric;else vehicleExpanded=!vehicleExpanded;render();if(!window.matchMedia('(prefers-reduced-motion: reduce)').matches)root.querySelectorAll('[data-select-family],[data-vehicle-rank]').forEach(el=>{const old=before.get(el.dataset.selectFamily||el.dataset.vehicleRank);if(old!=null)el.animate([{transform:'translateY('+(old-el.getBoundingClientRect().top)+'px)'},{transform:'translateY(0)'}],{duration:280,easing:'ease-out'});else el.animate([{opacity:0},{opacity:1}],{duration:220});});return;}
 if(sf){selectedFamily=sf.dataset.selectFamily;render();root.querySelector('[data-select-family][aria-pressed=true]')?.focus({preventScroll:true});if(window.matchMedia('(max-width:767px)').matches)root.querySelector('#stats-family-detail')?.scrollIntoView({block:'start',behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});return;}
 if(e.target.closest('[data-family-vehicles]')){vehicleFilter=selectedFamily||'';vehicleExpanded=false;render();root.querySelector('#stats-vehicle-ranking')?.scrollIntoView({block:'nearest',behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});return;}
 const lm=e.target.closest('[data-line-metric]'),ls=e.target.closest('[data-select-line]'),lc=e.target.closest('[data-line-chart-metric]');if(lc){lineChartMetric=lc.dataset.lineChartMetric;render();return;}if(lm){const before=lineRankRects();lineMetric=lm.dataset.lineMetric;render();animateLineRanks(before);return;}if(ls){state.selectedLine=ls.dataset.selectLine;render();root.querySelector('.stats-line-rank[data-select-line][aria-pressed=true]')?.focus({preventScroll:true});if(window.matchMedia('(max-width: 767px)').matches)root.querySelector('#stats-line-detail')?.scrollIntoView({block:'start',behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});return;}if(e.target.closest('[data-line-expand]')){const before=lineRankRects();lineExpanded=!lineExpanded;render();animateLineRanks(before);return;}
 const calendar=e.target.closest('[data-calendar-mode]'),typ=e.target.closest('[data-shift-type-mode]'),depot=e.target.closest('[data-depot-mode]');if(calendar){calendarMode=calendar.dataset.calendarMode;render();return;}if(typ){typeMode=typ.dataset.shiftTypeMode;render();return;}if(depot){depotMode=depot.dataset.depotMode;render();return;}
 if(e.target.closest('[data-open-records]')){const tab=root.querySelector('[data-tab="records"]');if(tab)selectTab(tab);return;}
 const m=e.target.closest('[data-metric]'),mode=e.target.closest('[data-chart-mode]');if(m){overviewMetric=m.dataset.metric;render();return;}if(mode){overviewMode=mode.dataset.chartMode;render();return;}
 const tab=e.target.closest('[data-tab]'),month=e.target.closest('[data-month]'),line=e.target.closest('[data-line]');
 if(tab){selectTab(tab);return}
 if(month){const m=month.dataset.month;const bounds=interval();state.drill={from:m+'-01'>bounds.from?m+'-01':bounds.from,to:monthEnd(m)<bounds.to?monthEnd(m):bounds.to};render();root.querySelector('#stats-back')?.focus();return}
 if(line){state.tab='lines';state.selectedLine=line.dataset.line;render();root.querySelector('#stats-panel')?.focus();return}
 if(e.target.closest('#stats-back')){const month=state.drill?.from.slice(0,7);state.drill=null;render();const dateButton=[...root.querySelectorAll('[data-month]')].find(button=>button.dataset.month===month);if(dateButton)dateButton.focus();else root.querySelector('#stats-panel')?.focus();return}
 if(e.target.closest('#stats-prev,#stats-next')){const step=e.target.closest('#stats-prev')?-1:1;if(state.period==='year')state.year=String(Number(state.year)+step);else if(state.period==='month'){const d=new Date(Number(state.year),Number(state.month)-1+step,1);state.year=String(d.getFullYear());state.month=String(d.getMonth()+1).padStart(2,'0');}else if(state.period==='last30'){const end=dayAdd(interval().to,step*30);rollingEnd=end<today?end:dayAdd(today,-1);}state.drill=null;render();return}
 if(e.target.closest('#stats-compare')&&canCompare()){state.compare=!state.compare;render();return}
});
// The original click target can be detached by refreshRange/render before bubbling reaches document.
// composedPath preserves the original event route, unlike root.contains(e.target).
document.addEventListener('click',e=>{if(!e.composedPath().includes(root))closePeriodPopup(false);});
document.addEventListener('pointerdown',e=>{if(calendarPopover&&!calendarPopover.contains(e.target)&&!e.target.closest('#shift-calendar'))closeCalendarPopover();});
window.addEventListener('resize',closeCalendarPopover);window.addEventListener('scroll',closeCalendarPopover,{passive:true});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&calendarPopover){e.preventDefault();closeCalendarPopover();return;}if(e.key==='Escape'&&root.querySelector('.stats-picker-popup')){e.preventDefault();closePeriodPopup();}});
window.TramStatsData.load().then(db=>{state.db=db;status.textContent='';render()}).catch(error=>Shared.reportError(status,'Statistiky se nepodařilo načíst.',error));
})();
