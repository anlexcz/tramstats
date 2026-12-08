(()=>{
'use strict';

const Domain=window.TramStatsShiftDomain;
const ABSENCES={
  V:{label:'Volno',tone:'positive'},
  VVS:{label:'Volno vzniklé svátkem',tone:'positive'},
  D:{label:'Dovolená',tone:'positive'},
  PN:{label:'Nemocenská',tone:'negative'},
  SD:{label:'Sick day',tone:'negative'},
  MD:{label:'Mateřská dovolená',tone:'positive'}
};
const DAY_NAMES=['Neděle','Pondělí','Úterý','Středa','Čtvrtek','Pátek','Sobota'];
const iconDepot='<svg class="shift-list-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 11l8-7 8 7"/><path d="M6 10v10h12V10M10 20v-6h4v6"/></svg>';
const iconKm='<svg class="shift-list-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 5c-2 0-3 1.3-3 3s1 3 3 3h12c2 0 3 1.3 3 3s-1 3-3 3H8"/><path d="M8 14l-3 3 3 3"/></svg>';
const iconClock='<svg class="shift-list-icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8"/><path d="M12 7v5l3 2"/></svg>';
const SEARCH_CACHE=new WeakMap();
let mobileDraft=null;
let searchOpen=false;

state.query=state.query||'';
state.type=state.type||'';
state.depot=state.depot||'';
state.dateFrom=state.dateFrom||'';
state.dateTo=state.dateTo||'';
state.workOnly=!!state.workOnly;
state.pageSize=25;
state.visibleCount=Number(state.visibleCount)||state.pageSize;

const norm=value=>String(value??'').toLocaleLowerCase('cs').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim();
const fullDay=iso=>DAY_NAMES[new Date(iso+'T12:00:00').getDay()]||'';
const typeLabel=s=>s.shiftType?.name||s.actualShift||'';
const depotLabel=s=>s.depotMeta?.name||s.depot||'';
const durationLabel=s=>window.TramStatsShared.metricText(Domain.durationMetric(s),'time');
const performanceRows=s=>Domain.compactRows(s);
const isAdmin=()=>!!document.querySelector('.add-shift');
const needsReview=s=>s.completionStatus==='incomplete'||s.completionStatus==='unreviewed';
const shortDate=s=>new Date(s.date+'T12:00:00').toLocaleDateString('cs-CZ',{day:'numeric',month:'numeric'});
const shortDay=s=>s.day||fullDay(s.date).slice(0,2);
const expandedDates=new Set();
const expandedNotes=new Set();
state.reviewOnly=!!state.reviewOnly;
if(state.reviewOnly)state.workOnly=false;

function workMetrics(s){
  const ps=s.parts||[];
  return {
    type:typeLabel(s),
    depot:depotLabel(s),
    km:window.TramStatsShared.metricText(window.TramStatsShared.measure(ps.map(p=>p.km))),
    duration:durationLabel(s),
    performances:performanceRows(s)
  };
}

const LINE_DISPLAY={Z:{alias:'Z',name:'Záloha'},Š:{alias:'Š',name:'Školení'},MJ:{alias:'MJ',name:'Manipulační jízda'},73:{alias:'L',name:'Cvičná jízda'},45:{metro:'a'},46:{metro:'b'},47:{metro:'c'}};
function lineHTML(code,suffix=''){
 const meta=state.db?.indexes?.lineByCode?.get(String(code))||{},cfg=LINE_DISPLAY[code]||{};
 return '<span class="shift-line-token'+(cfg.metro?' metro-replacement-'+cfg.metro:'')+'"><strong class="shift-line-number" title="'+esc(cfg.name||meta.name||code)+'">'+esc(cfg.alias||meta.alias||code)+'</strong>'+(suffix?'<span class="shift-line-order">/'+esc(suffix)+'</span>':'')+'</span>';
}
function vehicleHTML(v){return v.split('+').map(id=>'<a class="shift-vehicle" href="vuz/'+encodeURIComponent(id)+'/">'+esc(id)+'</a>').join('+');}
function performancesHTML(rows,s){
  if(!rows.length)return '<div class="shift-list-performance"><span class="shift-list-empty">Bez výkonu</span><span></span><span></span></div>';
  const expanded=expandedDates.has(s.date);
  const toggle=(label,title,cls='')=>'<button type="button" class="shift-expand '+cls+'" data-expand-date="'+esc(s.date)+'" aria-expanded="'+expanded+'" aria-label="'+esc(title)+'">'+esc(label)+'</button>';
  const separator='<span class="shift-perf-separator"> · </span>';
  const label=g=>{
    if(g.special){const code=g.lines?.[0]||(g.key==='Z'?'Z':'');return code?lineHTML(code):'<span class="shift-line-token"><strong class="shift-line-number">'+esc(g.label)+'</strong></span>';}
    const slash=g.label.lastIndexOf('/'),suffix=slash>=0?g.label.slice(slash+1):'';
    return (g.lines?.length?g.lines:[g.label]).map(l=>lineHTML(l,suffix)).join('<span class="shift-perf-separator"> + </span>');
  };
  return rows.map((row,i)=>{
    const groups=row.groups;
    const vehicleList=g=>{
      const sep=g.snack||g.special?', ':' → ';
      return g.vehicles.map((v,j)=>'<span class="shift-vehicle-entry'+(!expanded&&j>=2?' shift-vehicle-overflow':'')+'">'+vehicleHTML(v)+(j<g.vehicles.length-1?'<span class="shift-vehicle-separator">'+sep.trim()+'</span>':'')+'</span>').join('')+(!expanded&&g.vehicles.length>2?' <span class="shift-overflow-toggle">'+toggle('+'+(g.vehicles.length-2),'Zobrazit všechny vozy')+'</span>':'');
    };
    const labels=(row.reserve?lineHTML('Z')+separator:'')+groups.map(label).join(separator);
    const vehicles=groups.filter(g=>g.vehicles.length).map(g=>'<span class="shift-vehicle-group">'+(groups.length>1?'<span class="shift-vehicle-context">'+label(g)+': </span>':'')+vehicleList(g)+'</span>').join(separator);
    return '<div class="shift-list-performance"><span class="shift-perf-items">'+labels+'</span><span class="shift-list-range">'+esc(row.interval)+'</span><span class="shift-perf-vehicles">'+vehicles+(expanded&&i===rows.length-1?' '+toggle('Sbalit','Sbalit vozy','shift-overflow-toggle'):'')+'</span></div>';
  }).join('');
}
function metaItem(icon,label,cls=''){return label?'<span class="shift-list-meta '+cls+'">'+icon+'<span>'+esc(label)+'</span></span>':'';}
function shiftCard(s){
  const absence=ABSENCES[s.actualShift],m=workMetrics(s);
  const dateCell='<span class="shift-list-date"><strong>'+esc(shortDate(s))+'</strong><small>'+esc(shortDay(s))+'</small></span>';
  if(absence)return '<div class="shift-list-card shift-list-absence" data-tone="'+esc(absence.tone)+'" data-shift-date="'+esc(s.date)+'">'+dateCell+'<span class="shift-list-absence-badge">'+esc(absence.label)+'</span></div>';
  const notes=[...new Set([s.note,...(s.parts||[]).filter(p=>p.line!=='JP').map(p=>p.note)].map(n=>String(n||'').trim()).filter(n=>n&&!/^jiné práce\s*$/i.test(n)))],photos=!!s.photos?.length||(s.parts||[]).some(p=>p.photos?.length);
  const flagIcon=(title,path,cls='')=>'<span class="'+cls+'" title="'+title+'" aria-label="'+title+'"><svg class="shift-list-icon" viewBox="0 0 24 24" aria-hidden="true">'+path+'</svg></span>';
  const flags=(notes.length?'<button type="button" class="shift-note-toggle" data-note-date="'+esc(s.date)+'" aria-label="Provozní poznámka" aria-controls="shift-note-'+esc(s.date)+'" aria-expanded="'+expandedNotes.has(s.date)+'">'+flagIcon('Provozní poznámka','<path d="M5 4h14v16H5zM8 8h8M8 12h8M8 16h5"/>')+'</button>':'')+(photos?flagIcon('Fotografie','<path d="M3 7h5l2-3h4l2 3h5v13H3z"/><circle cx="12" cy="13" r="3"/>'):'')+(isAdmin()&&s.completionStatus==='incomplete'?flagIcon('Potvrzená neúplnost','<path d="M12 3 2 21h20L12 3zM12 9v5M12 17v.1"/>','shift-review'):'');
  const aliases={Ranní:'R',Odpolední:'O',Celodenní:'C',Šejdr:'Š',Noční:'N'};
  const type='<span class="shift-list-type" title="'+esc(m.type)+'"><span class="shift-type-full">'+esc(m.type)+'</span><span class="shift-type-short">'+esc(aliases[m.type]||m.type)+'</span></span>';
  const depot='<span class="shift-depot-full" title="'+esc(m.depot)+'">'+iconDepot+'<span>'+esc(m.depot)+'</span></span><span class="shift-depot-short" title="'+esc(m.depot)+'">'+iconDepot+'<span>'+esc(s.depot||'')+'</span></span>';
  const metrics=metaItem(iconClock,m.duration,'shift-duration')+metaItem(iconKm,m.km,'shift-km');
  return '<div class="shift-list-card shift-list-work row-link" data-shift-date="'+esc(s.date)+'"><div class="shift-identity">'+dateCell+type+'<span class="shift-flags">'+flags+'</span></div><div class="shift-metrics">'+depot+metrics+'</div><div class="shift-list-performances">'+performancesHTML(m.performances,s)+'</div>'+(notes.length?'<div class="shift-inline-note" id="shift-note-'+esc(s.date)+'"'+(expandedNotes.has(s.date)?'':' hidden')+'>'+notes.map(n=>'<p>'+esc(n)+'</p>').join('')+'</div>':'')+'</div>';
}
function monthGroups(list,shown){
  const groups=new Map();
  for(const s of list){const key=s.date.slice(0,7);if(!groups.has(key))groups.set(key,[]);groups.get(key).push(s);}
  let remaining=shown,html='';
  for(const [key,all] of groups){
    if(remaining<=0)break;
    const work=all.filter(worked),shared=window.TramStatsShared;
    const km=shared.measure(work.flatMap(s=>(s.parts||[]).map(p=>p.km)));
    const duration=shared.measure(work.map(s=>Domain.durationMetric(s).value));duration.complete=duration.complete&&work.every(s=>Domain.durationMetric(s).complete);
    const label=new Date(key+'-01T12:00:00').toLocaleDateString('cs-CZ',{month:'long',year:'numeric'});
    const filtered=!!(state.query||state.type||state.depot||state.dateFrom||state.dateTo||state.workOnly||state.reviewOnly);
    html+='<section class="shift-month"><div class="shift-month-head"><h2>'+esc(label)+'</h2><span class="shift-month-totals" title="'+(filtered?'Součet filtrovaných pracovních směn':'Součet všech evidovaných pracovních směn v měsíci')+'">'+(filtered?'Výběr · ':'')+'<span>'+work.length+' směn</span><span>'+iconKm+(work.length?shared.metricHTML(km):'0 km')+'</span><span>'+iconClock+(work.length?shared.metricHTML(duration,'time'):'0:00')+'</span>'+'</span></div>'+all.slice(0,remaining).map(shiftCard).join('')+'</section>';
    remaining-=all.length;
  }
  return html;
}

function addSearchValue(index,value,{exact=false}={}){
  if(value==null||value==='')return;
  const normalized=norm(value);
  if(!normalized)return;
  index.text.push(normalized);
  if(exact)index.exact.add(normalized);
}
function addDateValues(index,iso){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(String(iso||'')))return;
  const [y,m,d]=iso.split('-');
  const shortDay=String(Number(d)),shortMonth=String(Number(m));
  for(const value of [iso,`${d}.${m}.${y}`,`${d}.${m}.`,`${d}/${m}/${y}`,`${d}/${m}`,`${shortDay}.${shortMonth}.${y}`,`${shortDay}.${shortMonth}.`,`${shortDay}/${shortMonth}/${y}`,`${shortDay}/${shortMonth}`])addSearchValue(index,value,{exact:true});
}
function searchIndex(s){
  const cached=SEARCH_CACHE.get(s);
  if(cached)return cached;
  const index={text:[],exact:new Set()};
  addDateValues(index,s.date);
  addSearchValue(index,s.actualShift,{exact:true});
  addSearchValue(index,typeLabel(s));
  addSearchValue(index,s.depot,{exact:true});
  addSearchValue(index,depotLabel(s));
  addSearchValue(index,s.note);
  const absence=ABSENCES[s.actualShift];
  if(absence)addSearchValue(index,absence.label);
  for(const p of s.parts||[]){
    addSearchValue(index,p.line);
    addSearchValue(index,p.course,{exact:true});
    addSearchValue(index,p.order,{exact:true});
    addSearchValue(index,p.vehicleType);
    addSearchValue(index,p.frontVehicle,{exact:true});
    addSearchValue(index,p.rearVehicle,{exact:true});
    addSearchValue(index,p.frontVehicleMeta?.type);
    addSearchValue(index,p.frontVehicleMeta?.family);
    addSearchValue(index,p.rearVehicleMeta?.type);
    addSearchValue(index,p.rearVehicleMeta?.family);
    addSearchValue(index,p.note);
    for(const lp of p.lineParts||[]){
      const code=String(lp.line??'').trim();
      if(!code)continue;
      addSearchValue(index,code,{exact:true});
      addSearchValue(index,lp.lineMeta?.alias,{exact:true});
      addSearchValue(index,lp.lineMeta?.name);
      if(code==='Z')addSearchValue(index,'Záloha');
      if(code==='73'){
        addSearchValue(index,'L',{exact:true});
        addSearchValue(index,'Cvičná jízda');
      }
      if(p.course!=null&&p.course!=='')addSearchValue(index,`${code}/${p.course}`,{exact:true});
      if(p.order!=null&&p.order!=='')addSearchValue(index,`${code}/${p.order}`,{exact:true});
    }
  }
  index.blob=` ${index.text.join(' ')} `;
  SEARCH_CACHE.set(s,index);
  return index;
}
function matchesSearch(s,query){
  const tokens=norm(query).split(/\s+/).filter(Boolean);
  if(!tokens.length)return true;
  const index=searchIndex(s);
  return tokens.every(token=>/^\d+$/.test(token)?index.exact.has(token):index.exact.has(token)||index.blob.includes(token));
}
function filterRowsWith(ss,values){
  return ss.filter(s=>{
    if(values.type&&s.actualShift!==values.type)return false;
    if(values.depot&&s.depot!==values.depot)return false;
    if(values.dateFrom&&s.date<values.dateFrom)return false;
    if(values.dateTo&&s.date>values.dateTo)return false;
    if(values.workOnly&&!worked(s))return false;
    if(values.reviewOnly&&isAdmin()&&(!worked(s)||!needsReview(s)))return false;
    if(values.query&&!matchesSearch(s,values.query))return false;
    return true;
  }).sort((a,b)=>b.date.localeCompare(a.date));
}
function filterRows(ss){return filterRowsWith(ss,state);}

function optionRows(items,selected,labelFn=x=>x){
  return items.map(x=>`<option value="${esc(x)}" ${selected===x?'selected':''}>${esc(labelFn(x))}</option>`).join('');
}
function controls(ss,prefix='',values=state){
  const id=x=>prefix+x;
  const types=[...new Set(ss.map(s=>s.actualShift).filter(Boolean))].sort();
  const depots=[...new Set(ss.map(s=>s.depot).filter(Boolean))].sort();
  const typeNames=new Map(ss.map(s=>[s.actualShift,typeLabel(s)]));
  const depotNames=new Map(ss.map(s=>[s.depot,depotLabel(s)]));
  const dateField=window.TramStatsDateRange?.field(prefix,values)||'';
  return `<label>TYP SMĚNY<select class="ui-control" id="${id('shift-type-filter')}"><option value="">Všechny typy směn</option>${optionRows(types,values.type,x=>typeNames.get(x)||x)}</select></label>
    <label>VOZOVNA<select class="ui-control" id="${id('depot-filter')}"><option value="">Všechny vozovny</option>${optionRows(depots,values.depot,x=>depotNames.get(x)||x)}</select></label>
    ${dateField}
    `;
}
function shiftPage(ss){
  const list=filterRows(ss);
  const shown=Math.min(Math.max(state.visibleCount,state.pageSize),list.length);
  const active=[state.type,state.depot,state.dateFrom||state.dateTo].filter(Boolean).length;
  const mobileBody=controls(ss,'mobile-',state);
  const activeFilters=[state.query&&['query',state.query],state.type&&['type',ss.find(s=>s.actualShift===state.type)?.shiftType?.name||state.type],state.depot&&['depot',ss.find(s=>s.depot===state.depot)?.depotMeta?.name||state.depot],(state.dateFrom||state.dateTo)&&['period',window.TramStatsDateRange.label(state)],state.workOnly&&['workOnly','Pracovní'],state.reviewOnly&&isAdmin()&&['reviewOnly','K doplnění']].filter(Boolean);
  const chips=activeFilters.length?'<div class="shift-active-filters">'+activeFilters.map(([k,v])=>'<button type="button" class="ui-control" data-remove-filter="'+esc(k)+'">'+esc(v)+' ×</button>').join('')+'<button type="button" class="shift-clear-filters">Zrušit vše</button></div>':'';
  return `<div class="shift-filters">
      <div class="shift-toolbar"><div class="shift-search${searchOpen||state.query?' is-open':''}"><button type="button" class="shift-icon-control" id="shift-search-toggle" aria-label="Hledat ve směnách" title="Hledat" aria-expanded="${!!(searchOpen||state.query)}" aria-controls="shift-search-field"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/></svg></button><div class="shift-search-field" id="shift-search-field"><input class="ui-control" id="shift-search" type="search" placeholder="Linka, vůz, datum…" value="${esc(state.query)}" aria-label="Hledat ve směnách" ${searchOpen||state.query?'':'tabindex="-1"'}><button type="button" class="shift-icon-control" id="shift-search-close" aria-label="Vymazat a zavřít hledání" ${searchOpen||state.query?'':'tabindex="-1"'}>×</button></div></div><button class="shift-icon-control shift-filter-trigger" type="button" id="mobile-filter-open" aria-label="Filtry${active?' ('+active+')':''}" title="Filtry" aria-expanded="false" aria-controls="mobile-filter-sheet" data-active="${active>0}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h5m4 0h7M4 12h10m4 0h2M4 18h3m4 0h9"/><circle cx="11" cy="6" r="2"/><circle cx="16" cy="12" r="2"/><circle cx="9" cy="18" r="2"/></svg>${active?`<b>${active}</b>`:''}</button><div class="shift-view-modes"><button type="button" class="ui-control shift-quick" data-quick="all" aria-pressed="${!state.workOnly&&!state.reviewOnly}">Vše</button><button type="button" class="ui-control shift-quick" data-quick="work" aria-pressed="${state.workOnly}">Pracovní</button>${isAdmin()?`<button type="button" class="ui-control shift-quick" data-quick="review" aria-pressed="${state.reviewOnly}">K doplnění</button>`:''}</div></div>
      
      ${chips}${activeFilters.length?`<div class="shift-count">${list.length.toLocaleString('cs-CZ')} evidovaných dnů</div>`:''}
      <div class="shift-mobile-sheet" id="mobile-filter-sheet" aria-hidden="true"><button class="shift-sheet-backdrop" type="button" aria-label="Zavřít filtry"></button><div class="shift-sheet-panel" role="dialog" aria-modal="true" aria-labelledby="mobile-filter-title"><div class="shift-sheet-head"><strong id="mobile-filter-title">FILTRY</strong><button class="shift-sheet-close" type="button" aria-label="Zavřít filtry">×</button></div>${mobileBody}<button type="button" class="shift-clear-filters">ZRUŠIT FILTRY</button><button type="button" class="shift-sheet-done">ZOBRAZIT ${list.length} SMĚN</button></div></div>
    </div>
    <div id="shift-results">${monthGroups(list,shown)||'<div class="empty">Žádný odpovídající záznam.</div>'}</div>
    ${shown<list.length?`<div class="shift-load-more"><button class="ui-control" type="button" id="shift-load-more">NAČÍST DALŠÍCH ${Math.min(state.pageSize,list.length-shown)}</button><span>${shown} / ${list.length}</span></div>`:''}`;
}
shiftList=shiftPage;

function rerender(reset=true){if(reset)state.visibleCount=state.pageSize;render();}
function setFilter(target){
  const id=target.id;
  if(id==='shift-search'){
    searchOpen=true;state.query=target.value;rerender(true);
    requestAnimationFrame(()=>{const x=document.querySelector('#shift-search');if(x){x.focus();try{x.setSelectionRange(x.value.length,x.value.length);}catch{}}});
    return true;
  }
  if(id==='shift-type-filter'){state.type=target.value;rerender(true);return true;}
  if(id==='depot-filter'){state.depot=target.value;rerender(true);return true;}
  if(id==='work-only-filter'){state.workOnly=target.checked;rerender(true);return true;}
  return false;
}
function makeMobileDraft(){return {query:state.query||'',type:state.type||'',depot:state.depot||'',dateFrom:state.dateFrom||'',dateTo:state.dateTo||'',workOnly:!!state.workOnly,reviewOnly:!!state.reviewOnly,pageSize:25};}
function mobileResultCount(){return mobileDraft?filterRowsWith(state.shifts||[],mobileDraft).length:filterRows(state.shifts||[]).length;}
function refreshMobileDraftUI(){
  if(!mobileDraft)return;
  const type=document.querySelector('#mobile-shift-type-filter'),depot=document.querySelector('#mobile-depot-filter'),work=document.querySelector('#mobile-work-only-filter');
  if(type)type.value=mobileDraft.type||'';
  if(depot)depot.value=mobileDraft.depot||'';
  if(work)work.checked=!!mobileDraft.workOnly;
  const range=document.querySelector('.shift-sheet-panel .range-field>span');
  if(range&&window.TramStatsDateRange?.label)range.textContent=window.TramStatsDateRange.label(mobileDraft);
  const done=document.querySelector('.shift-sheet-done');
  if(done)done.textContent=`ZOBRAZIT ${mobileResultCount()} SMĚN`;
}
window.TramStatsMobileFilterDraft={
  get:()=>mobileDraft||makeMobileDraft(),
  setDates:(dateFrom,dateTo)=>{if(!mobileDraft)mobileDraft=makeMobileDraft();mobileDraft.dateFrom=dateFrom||'';mobileDraft.dateTo=dateTo||'';refreshMobileDraftUI();}
};
function openMobileFilters(){
  mobileDraft=makeMobileDraft();
  const sheet=document.querySelector('.shift-mobile-sheet'),opener=document.querySelector('#mobile-filter-open');
  document.body.classList.add('shift-filters-open');
  sheet?.setAttribute('aria-hidden','false');
  opener?.setAttribute('aria-expanded','true');
  refreshMobileDraftUI();
  requestAnimationFrame(()=>document.querySelector('#mobile-shift-type-filter')?.focus());
}
function closeMobileFilters({restoreFocus=true}={}){
  window.TramStatsDateRange?.close({restoreFocus:false});
  if(restoreFocus)document.querySelector('#mobile-filter-open')?.focus({preventScroll:true});
  document.body.classList.remove('shift-filters-open');
  document.querySelector('.shift-mobile-sheet')?.setAttribute('aria-hidden','true');
  document.querySelector('#mobile-filter-open')?.setAttribute('aria-expanded','false');
  mobileDraft=null;
}
function applyMobileFilters(){
  if(!mobileDraft){closeMobileFilters();return;}
  state.type=mobileDraft.type||'';
  state.depot=mobileDraft.depot||'';
  state.dateFrom=mobileDraft.dateFrom||'';
  state.dateTo=mobileDraft.dateTo||'';
  state.workOnly=!!mobileDraft.workOnly;
  state.reviewOnly=!!mobileDraft.reviewOnly;
  state.pageSize=25;
  state.visibleCount=state.pageSize;
  closeMobileFilters({restoreFocus:false});
  render();
  requestAnimationFrame(()=>document.querySelector('#mobile-filter-open')?.focus());
}
function clearMobileDraft(){mobileDraft={...makeMobileDraft(),type:'',depot:'',dateFrom:'',dateTo:''};refreshMobileDraftUI();}

document.addEventListener('input',e=>{if(e.target.id==='shift-search')setFilter(e.target);});
document.addEventListener('change',e=>{
  if(e.target.id==='mobile-shift-type-filter'){if(mobileDraft){mobileDraft.type=e.target.value;refreshMobileDraftUI();}return;}
  if(e.target.id==='mobile-depot-filter'){if(mobileDraft){mobileDraft.depot=e.target.value;refreshMobileDraftUI();}return;}
  if(e.target.id==='mobile-work-only-filter'){if(mobileDraft){mobileDraft.workOnly=e.target.checked;if(mobileDraft.workOnly)mobileDraft.reviewOnly=false;refreshMobileDraftUI();}return;}
  setFilter(e.target);
});
document.addEventListener('click',e=>{
  if(e.target.closest('#shift-search-toggle')){
    const root=document.querySelector('.shift-search'),input=document.querySelector('#shift-search');
    searchOpen=!root.classList.contains('is-open')||!!state.query;
    root.classList.toggle('is-open',searchOpen);
    document.querySelector('#shift-search-toggle').setAttribute('aria-expanded',String(searchOpen));
    for(const el of root.querySelectorAll('input,#shift-search-close'))el.tabIndex=searchOpen?0:-1;
    if(searchOpen)input.focus();return;
  }
  if(e.target.closest('#shift-search-close')){searchOpen=false;state.query='';rerender(true);document.querySelector('#shift-search-toggle')?.focus();return;}
  const note=e.target.closest('[data-note-date]');
  if(note){e.preventDefault();e.stopPropagation();const d=note.dataset.noteDate,open=!expandedNotes.has(d);if(open)expandedNotes.add(d);else expandedNotes.delete(d);note.setAttribute('aria-expanded',String(open));const panel=document.getElementById('shift-note-'+d);if(panel)panel.hidden=!open;return;}
  const remove=e.target.closest('[data-remove-filter]');
  if(remove){const k=remove.dataset.removeFilter;if(k==='period'){state.dateFrom='';state.dateTo='';}else if(['workOnly','reviewOnly'].includes(k))state[k]=false;else if(['query','type','depot'].includes(k))state[k]='';rerender(true);return;}
  const expand=e.target.closest('[data-expand-date]');
  if(expand){const d=expand.dataset.expandDate;expandedDates.has(d)?expandedDates.delete(d):expandedDates.add(d);const card=expand.closest('.shift-list-work');const s=state.shifts.find(s=>s.date===d);if(card&&s)card.querySelector('.shift-list-performances').innerHTML=performancesHTML(performanceRows(s),s);return;}
  const quick=e.target.closest('[data-quick]');
  if(quick){state.workOnly=quick.dataset.quick==='work';state.reviewOnly=quick.dataset.quick==='review'&&isAdmin();rerender(true);return;}
  if(e.target.closest('#mobile-filter-open')){openMobileFilters();return;}
  if(e.target.closest('.shift-sheet-close,.shift-sheet-backdrop')){closeMobileFilters();return;}
  if(e.target.closest('.shift-sheet-done')){applyMobileFilters();return;}
  const clear=e.target.closest('.shift-clear-filters');
  if(clear){
    if(clear.closest('.shift-sheet-panel')){clearMobileDraft();return;}
    state.query='';state.type='';state.depot='';state.dateFrom='';state.dateTo='';state.workOnly=false;state.reviewOnly=false;rerender(true);return;
  }
  const more=e.target.closest('#shift-load-more');
  if(more){state.visibleCount+=state.pageSize;render();}
});
document.addEventListener('keydown',e=>{
  if(!document.body.classList.contains('shift-filters-open')){if(e.key==='Escape'&&e.target.closest('.shift-search')&&!state.query){e.preventDefault();document.querySelector('#shift-search-toggle')?.click();document.querySelector('#shift-search-toggle')?.focus();}return;}
  if(e.key==='Escape'){e.preventDefault();closeMobileFilters();return;}
  if(e.key!=='Tab')return;
  const panel=document.querySelector('.shift-sheet-panel');
  if(!panel)return;
  const focusables=[...panel.querySelectorAll('button:not([disabled]),select:not([disabled]),input:not([disabled]),[href],[tabindex]:not([tabindex="-1"])')].filter(el=>el.offsetParent!==null);
  if(!focusables.length)return;
  const first=focusables[0],last=focusables.at(-1);
  if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus();}
  else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus();}
});

let loadObserver=null;
window.shiftsMounted=()=>{
  loadObserver?.disconnect();
  const more=document.querySelector('#shift-load-more');
  if(!more||typeof IntersectionObserver!=='function')return;
  loadObserver=new IntersectionObserver(entries=>{
    if(entries.some(e=>e.isIntersecting)&&more.isConnected&&!document.body.classList.contains('shift-filters-open')){
      loadObserver.disconnect();state.visibleCount+=state.pageSize;render();
    }
  },{rootMargin:'0px 0px 120px 0px'});
  loadObserver.observe(more);
};
if(state.shifts?.length)render();
})();
