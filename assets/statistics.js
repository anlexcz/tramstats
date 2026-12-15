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
const state={db:null,tab:'overview',period:'year',year:String(now.getFullYear()),month:String(now.getMonth()+1).padStart(2,'0'),from:'',to:'',compare:false,manual:false,compareFrom:'',compareTo:'',drill:null,selectedLine:null};
const params=new URLSearchParams(location.search);
if(['distance','time'].includes(params.get('tab')))state.tab='overview';
if(params.get('tab')==='depots')state.tab='shifts';
let periodOpen=false;
let overviewMetric='km',overviewMode='bar';
const Charts=window.TramStatsStatisticsCharts;
if(new Set(tabs.map(x=>x[0])).has(params.get('tab')))state.tab=params.get('tab');
if(/^\d{4}$/.test(params.get('year')||''))state.year=params.get('year');
if(/^\d{2}$/.test(params.get('month')||''))state.month=params.get('month');
if(['year','month','all','custom'].includes(params.get('period')))state.period=params.get('period');
if(/^\d{4}-\d{2}-\d{2}$/.test(params.get('from')||''))state.from=params.get('from');
if(/^\d{4}-\d{2}-\d{2}$/.test(params.get('to')||''))state.to=params.get('to');
if(params.get('line')){state.tab='lines';state.selectedLine=params.get('line')}
const statHref=(tab,extra={})=>'statistiky/?'+new URLSearchParams({tab,...extra});
const shiftHref=date=>'smena/'+date.replaceAll('-','')+'/';
const metric=Shared.measure;
const range=(a,b)=>state.db.shifts.filter(s=>s.date>=a&&s.date<=b&&s.date<today);
function interval(){
  let from,to;
  if(state.period==='all'){from=state.db.minDate||today;to=state.db.maxDate||today}
  else if(state.period==='custom'){from=state.from||state.db.minDate||today;to=state.to||today}
  else if(state.period==='month'){from=state.year+'-'+state.month+'-01';to=monthEnd(state.year+'-'+state.month)}
  else{from=state.year+'-01-01';to=yearEnd(state.year)}
  // Today is not a closed observation; future scheduled shifts must not affect actual statistics.
  to=to>=today?dayAdd(today,-1):to;
  if(state.drill){from=state.drill.from;to=state.drill.to>=today?dayAdd(today,-1):state.drill.to}
  return {from,to};
}
function previousInterval(from,to){
  if(state.manual)return {from:state.compareFrom||from,to:state.compareTo||to};
  const year=Number(from.slice(0,4)),start=from.slice(5),end=to.slice(5);
  // Calendar periods compare to the same calendar days one year earlier.
  if(state.period==='all')return {from:dayAdd(from,-(Math.round((new Date(to+'T12:00:00')-new Date(from+'T12:00:00'))/86400000)+1)),to:dayAdd(from,-1)};
  if(state.period==='year'||state.period==='month'||state.drill)return {from:Stats.previousYearDate(from),to:Stats.previousYearDate(to)};
  const days=Math.round((new Date(to+'T12:00:00')-new Date(from+'T12:00:00'))/86400000)+1;
  return {from:dayAdd(from,-days),to:dayAdd(from,-1)};
}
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
function bars(map,value,label,limit=12,drill=false,chronological=false){
 const rows=[...map.values()].map(x=>{const m=value(x);return {x,v:typeof m==='object'&&m!==null?m.value:m,complete:typeof m==='object'&&m!==null?m.complete:x.complete};}).filter(({v})=>v!=null&&Number.isFinite(v)).sort((a,b)=>chronological?a.x.name.localeCompare(b.x.name):b.v-a.v).slice(0,limit);
 if(!rows.length)return '<div class="empty empty--inline">Pro zvolené období nejsou dostupné hodnoty.</div>';
 const max=Math.max(1,...rows.map(r=>r.v));
 return '<div class="stats-bars">'+rows.map(({x,v,complete})=>'<div class="stats-bar">'+(drill==='vehicle'?'<a class="stats-bar-label" href="vuz/'+encodeURIComponent(x.name)+'/">'+esc(label(x))+'</a>':drill?'<button class="stats-bar-label" data-line="'+esc(x.name)+'">'+esc(label(x))+'</button>':'<span class="stats-bar-label" title="'+esc(label(x))+'">'+esc(label(x))+'</span>')+'<div class="stats-bar-track bar-track"><div class="bar-fill" style="width:'+Math.max(0,v/max*100)+'%"></div></div><span class="stats-bar-value">'+(complete===false?'≥ ':'')+format(v,1)+'</span></div>').join('')+'</div>';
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
function shiftStats(a){
 const lengths=a.w.map(s=>timeOf(s)).filter(x=>x.complete).map(x=>x.value);
 const avg=lengths.length?lengths.reduce((x,y)=>x+y,0)/lengths.length:null;
 const weekday=new Map(['Ne','Po','Út','St','Čt','Pá','So'].map((name,i)=>[i,{name,count:0}]));
 a.w.forEach(s=>{const i=new Date(s.date+'T12:00:00').getDay();weekday.get(i).count++});
 const sorted=a.w.map(x=>x.date).sort(),set=new Set(sorted);let best=0;
 for(const day of set){if(set.has(dayAdd(day,-1)))continue;let n=0,c=day;while(set.has(c)){n++;c=dayAdd(c,1)}best=Math.max(best,n)}
 return panel('Typy směn',breakdownTable(a.typeMap))+
 panel('Počet směn podle dnů v týdnu',bars(weekday,x=>x.count,x=>x.name,7))+
 panel('Délky a série','<div class="stats-records"><div class="stats-record data-card panel-padded"><span>Průměrná délka úplných směn</span><strong>'+duration(avg)+'</strong></div><div class="stats-record data-card panel-padded"><span>Nejdelší doložená série pracovních dnů</span><strong>'+best+' dnů</strong></div></div>','Série se počítají pouze z evidovaných pracovních dat; neúplná evidence nemusí dokládat nepřerušenou řadu.',true)+
 panel('Vývoj počtu směn',timeline(a,'shifts'),'Kliknutím na měsíc zobrazíš podrobnější období.',true);
}
function lineStats(a){
 const lines=[...a.lineMap.values()].sort((x,y)=>y.shifts.size-x.shifts.size);
 const selection=state.selectedLine&&a.lineMap.get(state.selectedLine);
 const list=panel('Nejčastější linky',bars(a.lineMap,x=>x.shifts.size,x=>x.name,30,true),'Počet směn, ve kterých se linka vyskytuje. Klikni na linku pro detail.')+
 panel('Kilometry podle linek',bars(a.lineMap,x=>metric(x.kmItems),x=>x.name,30,true),'Nedoložený rozpad kilometrů není odhadován.');
 let details='';
 if(selection){
   const m=metric(selection.kmItems);
   const days=[...selection.shifts].sort().reverse().slice(0,25);
   details=panel('Linka '+selection.name,
    '<div class="stats-actions"><a class="context-link" href="'+statHref('lines',{line:selection.name})+'">Odkaz na detail</a><a class="context-link" href="smeny/">Všechny směny</a></div><div class="stats-records">'+
    '<div class="stats-record data-card panel-padded"><span>Směny</span><strong>'+selection.shifts.size+'</strong></div>'+
    '<div class="stats-record data-card panel-padded"><span>Části výkonu</span><strong>'+selection.parts.size+'</strong></div>'+
    '<div class="stats-record data-card panel-padded"><span>Kilometry</span><strong>'+shown(m)+'</strong></div>'+
    '<div class="stats-record data-card panel-padded"><span>Různé vozy</span><strong>'+selection.vehicles.size+'</strong></div>'+
    '<div class="stats-record data-card panel-padded"><span>Vozovny</span><strong>'+esc([...selection.depots].sort().join(', ')||'—')+'</strong></div>'+
    '<div class="stats-record data-card panel-padded"><span>První / poslední výskyt</span><strong>'+dateLabel(selection.first)+' / '+dateLabel(selection.last)+'</strong></div></div>',
   'Kilometry jsou osobní, pouze podle doloženého rozdělení po linkách.',true)+panel('Poslední směny na lince '+selection.name,
    '<div class="stats-history link-group">'+days.map(d=>'<a class="context-link" href="'+shiftHref(d)+'">'+esc(dateLabel(d))+'</a>').join('')+'</div>',
    'Maximálně 25 posledních doložených směn.',true);
 }
 return details+list;
}
function vehicleStats(a){
 const vehicleList=new Map([...a.vehicleMap].map(([k,v])=>[k,{...v,name:k}]));
 return panel('Typy tramvají',bars(a.familyMap,x=>x.shifts.size,x=>x.name,30),'Počet směn s výskytem typu, nikoliv součet vozokilometrů.')+
 panel('Nejčastější jednotlivé vozy',bars(vehicleList,x=>x.days.size,x=>x.name,20,'vehicle'),'Počet různých pracovních dnů s vozem.')+
 panel('Souhrn podle typů', '<div class="stats-table-wrap"><table class="stats-table"><thead><tr><th>Typ</th><th>Vozů</th><th>Směn</th></tr></thead><tbody>'+
 [...a.familyMap.values()].sort((x,y)=>y.shifts.size-x.shifts.size).map(x=>'<tr><td>'+esc(x.name)+'</td><td>'+x.vehicles.size+'</td><td>'+x.shifts.size+'</td></tr>').join('')+'</tbody></table></div>',
 'U souprav nesčítáme stejné osobní kilometry dvakrát do celkového nájezdu.',true);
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
 const families=[...a.familyMap.values()].map(x=>({name:x.name,m:metric(x.kmItems)})).filter(x=>x.m.value!=null).sort((x,y)=>y.m.value-x.m.value);
 const familyTotal=families.reduce((n,x)=>n+x.m.value,0),colors=['#60b9c9','#d5b16a','#8f91b9','#72928b','#b97b60'];
 const familyBar=familyTotal>0?'<div class="stats-family-strip">'+families.map((x,i)=>'<span style="flex:'+x.m.value+';background:'+colors[i%colors.length]+'" title="'+esc(x.name)+'"></span>').join('')+'</div>'+families.map((x,i)=>'<div class="stats-family-row"><i style="background:'+colors[i%colors.length]+'"></i><span>'+esc(x.name)+'</span><strong>'+shown(x.m)+'</strong></div>').join(''):'<p>Žádné doložené kilometry podle rodin.</p>';
 const latest=Stats.milestones(state.db.shifts.filter(s=>s.date<today)).at(-1),labels={km:'osobních km',time:'hodin',shifts:'pracovních směn',vehicles:'různých vozů',lines:'různých linek'};
 const milestone=latest?'<a class="stats-milestone" href="'+shiftHref(latest.date)+'"><strong>'+esc(latest.kind==='family'?'První doložený výskyt '+latest.value:format(latest.kind==='time'?latest.value/60:latest.value,0)+' '+labels[latest.kind])+'</strong><span>'+esc(dateLabel(latest.date))+' →</span></a>':'<p>Zatím žádný doložený milník.</p>';
 return panel('', '<div class="stats-metric-picker">'+buttons+'</div><div class="stats-chart-toolbar"><strong id="overview-chart-label">Vývoj v čase</strong><div class="stats-chart-modes">'+controls+'</div></div><div id="overview-chart" class="stats-chart" role="img" aria-labelledby="overview-chart-label"></div><details class="stats-chart-data"><summary>Datové hodnoty a podrobnosti</summary><div id="overview-chart-table"></div></details><div class="stats-secondary">'+[['Různé linky',a.lines],['Různé vozy',a.vehicles],['km / úplnou směnu',avg==null?'—':format(avg)]].map(([l,v])=>'<div><span>'+l+'</span><strong>'+v+'</strong></div>').join('')+'</div>','',true)+panel('Nejčastější linky',bars(a.lineMap,x=>x.shifts.size,x=>x.name,5,true)) +panel('Skladba vozového parku',familyBar,'Podíl z doložených kilometrů přiřazených rodinám.')+panel('Poslední kariérní milník',milestone,'Doložené dosažení podle celé evidence.',true);
}
function mountOverview(a,b,from,to,prev){
 const el=root.querySelector('#overview-chart');if(!el)return;
 const days=Math.round((new Date(to+'T12:00:00')-new Date(from+'T12:00:00'))/86400000)+1;
 const grain=days<=45?'day':days<=730?'month':'year',cum=overviewMode==='cumulative';
 const current=Stats.series(a,from,to,grain,overviewMetric,cum),prior=state.compare?Stats.series(b,prev.from,prev.to>=today?dayAdd(today,-1):prev.to,grain,overviewMetric,cum):[];
 const label=x=>grain==='year'?x.key:grain==='month'?x.key.slice(5)+'. '+x.key.slice(0,4):x.key.slice(8)+'. '+x.key.slice(5,7)+'.';
 const val=x=>x?.value==null?'—':(x.complete?'':'≥ ')+(overviewMetric==='time'?duration(x.value):format(x.value,overviewMetric==='km'?1:0)+(overviewMetric==='km'?' km':''));
 const drill=x=>{if(!x)return;if(grain==='day'){if(a.rows.some(s=>s.date===x.key&&s.actualShift))location.href=shiftHref(x.key);return;}state.drill={from:x.from,to:x.to};render();root.querySelector('#stats-back')?.focus();};
 const table=root.querySelector('#overview-chart-table');table.innerHTML='<table class="stats-table"><thead><tr><th>Období</th><th>Hodnota</th>'+(state.compare?'<th>Srovnání</th>':'')+'</tr></thead><tbody>'+current.map((x,i)=>'<tr><td><button class="stats-bar-label" data-point="'+i+'">'+esc(label(x))+'</button></td><td>'+esc(val(x))+'</td>'+(state.compare?'<td>'+esc(val(prior[i]))+'</td>':'')+'</tr>').join('')+'</tbody></table>';
 table.addEventListener('click',e=>{const btn=e.target.closest('[data-point]');if(btn)drill(current[Number(btn.dataset.point)]);});
 const type=overviewMode==='bar'?'bar':'line';
 const make=(rows,name,color)=>({name,type,connectNulls:false,showSymbol:rows.length<45,symbolSize:5,itemStyle:{color},lineStyle:{color,width:2},data:current.map((_,i)=>{const x=rows[i];return x?.value==null?null:{value:x.value,itemStyle:!x.complete?{color,opacity:.65,decal:{symbol:'rect',dashArrayX:[1,0],dashArrayY:[2,4],rotation:Math.PI/4}}:{color}};})});
 const series=[make(current,'Vybrané období','#60b9c9')];if(state.compare)series.push(make(prior,'Srovnání','#888'));
 const chart=Charts?.mount(el,{textStyle:{fontFamily:'Barlow, sans-serif',color:'#aaa'},grid:{left:12,right:14,top:25,bottom:36,containLabel:true},tooltip:{trigger:'axis',confine:true,formatter:params=>{const i=params[0]?.dataIndex??0;return esc(label(current[i]))+'<br>'+esc(val(current[i]))+(state.compare?'<br>Srovnání: '+esc(val(prior[i])):'');}},xAxis:{type:'category',data:current.map(label),axisLabel:{color:'#aaa',hideOverlap:true},axisLine:{lineStyle:{color:'#555'}}},yAxis:{type:'value',min:0,axisLabel:{color:'#aaa',formatter:v=>overviewMetric==='time'?duration(v):format(v,0)},splitLine:{lineStyle:{color:'#414348'}}},series},p=>drill(current[p.dataIndex]));
 if(!chart){el.hidden=true;table.parentElement.open=true;}
}
function recordStats(a){return panel('Rekordní směny',records(a),'Do extrémů vstupují pouze směny s úplnými odpovídajícími hodnotami.',true)}
const aggregationCache=new Map();
function cachedAggregate(from,to){const key=from+'|'+to;if(!aggregationCache.has(key)){if(aggregationCache.size>=12)aggregationCache.delete(aggregationCache.keys().next().value);aggregationCache.set(key,aggregate(from&&to?range(from,to):[]));}return aggregationCache.get(key);}
function render(){
 const {from,to}=interval(),valid=from<=to;
 const a=cachedAggregate(valid?from:null,valid?to:null);
 const prev=previousInterval(from,to),b=cachedAggregate(state.compare&&valid&&prev.from<=prev.to?prev.from:null,state.compare&&valid&&prev.from<=prev.to?prev.to:null);
 const periodLabel=state.period==='all'?'Celá historie':state.period==='custom'?(valid?dateLabel(from)+' – '+dateLabel(to):'Vlastní období'):state.period==='month'?new Date(Number(state.year),Number(state.month)-1,1).toLocaleDateString('cs-CZ',{month:'long',year:'numeric'}):state.year;
 const movable=['year','month'].includes(state.period);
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
 '<div class="stats-period-nav"><button type="button" class="stats-nav-button" id="stats-prev" aria-label="Předchozí období" '+(!movable?'disabled':'')+'>‹</button><button type="button" class="stats-period-title" id="stats-period-toggle" aria-expanded="'+periodOpen+'" aria-controls="stats-period-options">'+esc(periodLabel)+' <span aria-hidden="true">⌄</span></button><button type="button" class="stats-nav-button" id="stats-next" aria-label="Následující období" '+(!movable||state.year>String(now.getFullYear())||(state.year===String(now.getFullYear())&&(state.period==='year'||Number(state.month)>=now.getMonth()+1))?'disabled':'')+'>›</button><button type="button" class="stats-nav-button stats-compare-icon" id="stats-compare" aria-label="Porovnat období" title="Porovnat období" aria-pressed="'+state.compare+'"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M3 19V5M3 19h18M6 15l4-5 4 3 6-7M15 6h5v5"/></svg></button></div><div id="stats-period-options" class="stats-toolbar data-panel panel-padded" '+(!periodOpen?'hidden':'')+'><label class="stats-field">Období<select class="ui-control" id="stats-period"><option value="year">Rok</option><option value="month">Měsíc</option><option value="all">Celá historie</option><option value="custom">Vlastní období</option></select></label>'+
 ((state.period==='year'||state.period==='month')?'<label class="stats-field">Rok<select class="ui-control" id="stats-year">'+years.map(y=>'<option value="'+y+'">'+y+'</option>').join('')+'</select></label>':'')+
 (state.period==='month'?'<label class="stats-field">Měsíc<select class="ui-control" id="stats-month">'+Array.from({length:12},(_,i)=>{const n=String(i+1).padStart(2,'0');return '<option value="'+n+'">'+n+'</option>'}).join('')+'</select></label>':'')+
 (state.period==='custom'?'<label class="stats-field">Od<input class="ui-control" type="date" id="stats-from" value="'+esc(state.from)+'"></label><label class="stats-field">Do<input class="ui-control" type="date" id="stats-to" value="'+esc(state.to)+'"></label>':'')+
 '<div class="stats-actions">'+(state.compare?'<button class="ui-control" id="stats-manual" aria-pressed="'+state.manual+'">Vlastní srovnání</button>':'')+'</div>'+
 (state.compare&&state.manual?'<label class="stats-field">Srovnat od<input class="ui-control" type="date" id="stats-compare-from" value="'+esc(state.compareFrom)+'"></label><label class="stats-field">Srovnat do<input class="ui-control" type="date" id="stats-compare-to" value="'+esc(state.compareTo)+'"></label>':'')+'</div>'+
 (state.drill?'<div class="stats-selected"><span>Detail: '+esc(dateLabel(state.drill.from))+' – '+esc(dateLabel(state.drill.to))+'</span><button class="ui-control" id="stats-back">Zpět na období</button></div>':'')+
 '<p class="stats-caption">Období: '+esc(valid?dateLabel(from)+' – '+dateLabel(to):'Neplatný rozsah')+(state.compare?' · Srovnání: '+esc(dateLabel(prev.from)+' – '+dateLabel(prev.to)):'')+' · Dnešní neuzavřený den a budoucí směny nejsou započteny.</p>'+
 (state.tab==='overview'?'':summary(a,b))+
 '<div class="stats-grid" role="tabpanel" tabindex="0" id="stats-panel" aria-labelledby="stats-tab-'+state.tab+'">'+(
 state.tab==='overview'
 ? overview(a,b,from,to,prev)
 :state.tab==='shifts'?shiftStats(a)+timeStats(a)+depotStats(a)
 :state.tab==='lines'?lineStats(a)
 :state.tab==='vehicles'?vehicleStats(a)
 :recordStats(a)
 )+'</div><nav class="stats-crossnav link-group" aria-label="Související přehledy"><a class="context-link" href="smeny/">Evidence směn</a><a class="context-link" href="vozy/">Katalog vozů</a><a class="context-link" href="'+statHref('lines')+'">Statistiky linek</a><a class="context-link" href="'+statHref('shifts')+'">Statistiky vozoven</a></nav><p class="stats-note">Zdroj: evidence TramStats. „≥“ znamená neúplný součet, „—“ chybějící údaj. Statistiky evidují osobní kilometry; při soupravách nedochází k jejich násobení počtem vozů. Zobrazené období vždy končí nejpozději včerejškem.</p>';
 if(state.tab==='overview'&&valid)mountOverview(a,b,from,to,prev);
 root.querySelector('#stats-period').value=state.period;
 if(root.querySelector('#stats-year'))root.querySelector('#stats-year').value=state.year;
 if(root.querySelector('#stats-month'))root.querySelector('#stats-month').value=state.month;
 if(focusedId)document.getElementById(focusedId)?.focus({preventScroll:true});
 const query=new URLSearchParams({tab:state.tab,period:state.period,year:state.year,month:state.month});if(state.from)query.set('from',state.from);if(state.to)query.set('to',state.to);if(state.selectedLine)query.set('line',state.selectedLine);history.replaceState(null,'',location.pathname+'?'+query);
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
 const changes={'stats-period':'period','stats-year':'year','stats-month':'month','stats-from':'from','stats-to':'to','stats-compare-from':'compareFrom','stats-compare-to':'compareTo'};
 if(changes[id]){state[changes[id]]=value;state.drill=null;if(state.period==='all'&&!state.manual)state.compare=false;render()}
});
root.addEventListener('click',e=>{
 const m=e.target.closest('[data-metric]'),mode=e.target.closest('[data-chart-mode]');if(m){overviewMetric=m.dataset.metric;render();return;}if(mode){overviewMode=mode.dataset.chartMode;render();return;}
 const tab=e.target.closest('[data-tab]'),month=e.target.closest('[data-month]'),line=e.target.closest('[data-line]');
 if(tab){selectTab(tab);return}
 if(month){const m=month.dataset.month;const bounds=interval();state.drill={from:m+'-01'>bounds.from?m+'-01':bounds.from,to:monthEnd(m)<bounds.to?monthEnd(m):bounds.to};render();root.querySelector('#stats-back')?.focus();return}
 if(line){state.tab='lines';state.selectedLine=line.dataset.line;render();root.querySelector('#stats-panel')?.focus();return}
 if(e.target.closest('#stats-back')){const month=state.drill?.from.slice(0,7);state.drill=null;render();const dateButton=[...root.querySelectorAll('[data-month]')].find(button=>button.dataset.month===month);if(dateButton)dateButton.focus();else root.querySelector('#stats-panel')?.focus();return}
 if(e.target.closest('#stats-period-toggle')){periodOpen=!periodOpen;render();return}
 if(e.target.closest('#stats-prev,#stats-next')){const step=e.target.closest('#stats-prev')?-1:1;if(state.period==='year')state.year=String(Number(state.year)+step);else if(state.period==='month'){const d=new Date(Number(state.year),Number(state.month)-1+step,1);state.year=String(d.getFullYear());state.month=String(d.getMonth()+1).padStart(2,'0');}state.drill=null;render();return}
 if(e.target.closest('#stats-compare')){state.compare=!state.compare;if(state.period==='all'&&state.compare){state.manual=true;periodOpen=true;}render();return}
 if(e.target.closest('#stats-manual')){state.manual=!state.manual;render()}
});
window.TramStatsData.load().then(db=>{state.db=db;status.textContent='';render()}).catch(error=>Shared.reportError(status,'Statistiky se nepodařilo načíst.',error));
})();
