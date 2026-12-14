(()=>{
'use strict';

const Domain=window.TramStatsVehicleDomain;
const Shared=window.TramStatsShared;
const root=document.querySelector('#vehicle-detail');
const status=document.querySelector('#status');
const esc=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const fmt=(value,digits=1)=>new Intl.NumberFormat('cs-CZ',{maximumFractionDigits:digits}).format(value);
const hm=minutes=>`${Math.floor((minutes||0)/60)}:${String(Math.round((minutes||0)%60)).padStart(2,'0')}`;
const date=iso=>new Date(`${iso}T12:00:00`).toLocaleDateString('cs-CZ',{day:'numeric',month:'numeric',year:'numeric'});
const icon=kind=>({
  rides:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 6h13M7 12h13M7 18h13"/><path d="M3 6h.01M3 12h.01M3 18h.01"/></svg>',
  km:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 17c4-8 8-8 16-10M16 5l4 2-2 4"/></svg>',
  time:'<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8"/><path d="M12 7v5l3 2"/></svg>',
  camera:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8h3l1.5-2h7L17 8h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg>'
}[kind]||'');

function routeVehicle(){
  const match=location.pathname.match(/\/vuz\/([^/]+)(?:\/|$)/);
  return match?decodeURIComponent(match[1]):null;
}
function dayText(days){
  if(days==null)return'';
  if(days===0)return'dnes';
  if(days===1)return'před 1 dnem';
  return `před ${days} dny`;
}
function shiftHref(iso){return `smena/${String(iso).replaceAll('-','')}/`;}
let activeTab='years';
const sorts={years:{key:'name',dir:'desc'},lines:{key:'name',dir:'asc'},pairs:{key:'count',dir:'desc'}};
function galleryHTML(photos){
 return '<div class="entity-detail-gallery shift-hero-gallery">'+(window.TramStatsPhotos?.markup(photos,{label:'Fotografie vozu',scope:'vehicle-photo',hero:true})||'<div class="shift-photo-placeholder"><svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor"><rect x="3" y="3" width="18" height="18"/><circle cx="8" cy="8" r="1.5"/><path d="m3 17 6-6 4 4 3-3 5 5"/></svg><span>Bez fotografie</span></div>')+'</div>';
}
function summaryTable(vehicle,rows){
 const total=Domain.summary(rows), oldest=rows.at(-1), newest=rows[0];
 const known=rows.filter(r=>typeof r.km==='number'&&Number.isFinite(r.km));
 const longest=known.reduce((best,row)=>!best||row.km>best.km?row:best,null);
 const recordValue=longest?`<a class="inline-link" href="${shiftHref(longest.date)}" title="${known.length===rows.length?'Otevřít směnu':'Nejdelší doložený výkon; evidence kilometrů je neúplná'}">${known.length===rows.length?'':'≥ '}${fmt(longest.km)} km</a>`:'—';
 const dateValue=r=>`<a class="inline-link" href="${shiftHref(r.date)}">${date(r.date)}</a> <small class="vehicle-age">(${esc(Domain.calendarAge(r.date))})</small>`;
 return `<div class="shift-summary"><table class="shift-summary-table vehicle-overview"><tbody>${[
 ['Typ vozu',esc(vehicle.type||vehicle.family||'—')],['Počet výkonů',total.count],['Kilometry',Shared.metricHTML(total.kmMetric)],['Doba výkonu',Shared.metricHTML(total.durationMetric,'time')],['Nejdelší výkon',recordValue],['První výkon',dateValue(oldest)],['Poslední výkon',dateValue(newest)]
 ].map(([label,value])=>`<tr><th scope="row">${label}</th><td>${value}</td></tr>`).join('')}</tbody></table></div>`;
}
function statsHTML(vehicle,rows){
 const pairs=Domain.pairStats(rows,vehicle.id);
 const tabs=[['years','Podle let'],['lines','Podle linek'],...(pairs.length?[['pairs','Soupravy']]:[])];
 const items=activeTab==='lines'?Domain.lineStats(rows):activeTab==='pairs'?pairs:Domain.yearly(rows).map(x=>({...x,name:x.year}));
 const sort=sorts[activeTab];
 const val=x=>sort.key==='km'?x.kmMetric.value:sort.key==='duration'?x.durationMetric.value:x[sort.key];
 items.sort((a,b)=>{const av=val(a),bv=val(b);if(av==null||bv==null)return av==null&&bv==null?0:av==null?1:-1;return (typeof av==='string'?av.localeCompare(bv,'cs',{numeric:true}):av-bv)*(sort.dir==='asc'?1:-1)||a.name.localeCompare(b.name,'cs',{numeric:true});});
 const cols=[['name',activeTab==='years'?'Rok':activeTab==='lines'?'Linka':'Druhý vůz'],['count',icon('rides'),'Počet částí výkonu'],['km',icon('km'),'Kilometry'],['duration',icon('time'),'Doba výkonu']];
 const headings=cols.map(([key,label,title])=>`<button type="button" class="table-sort" data-stat-sort="${key}" data-sorted="${sort.key===key?sort.dir:''}" title="${title||label}" aria-label="Řadit: ${title||label}">${label}${sort.key===key?'<span class="table-sort-arrow" aria-hidden="true">'+(sort.dir==='asc'?'↑':'↓')+'</span>':''}</button>`).join('');
 return `<section class="vehicle-stats shift-detail-section"><h2>Statistiky vozu</h2><div class="vehicle-tabs" role="group" aria-label="Druh statistiky">${tabs.map(([key,label])=>`<button class="ui-control" type="button" data-vehicle-tab="${key}" aria-pressed="${activeTab===key}">${label}</button>`).join('')}</div>
 <div class="vehicle-summary data-panel"><div class="vehicle-summary-head">${headings}</div>
 ${items.map(x=>`<div class="vehicle-summary-row data-row"><strong>${activeTab==='pairs'?'<a class="inline-link" href="vuz/'+encodeURIComponent(x.name)+'/">'+esc(x.name)+'</a>':esc(x.name)}</strong><span>${x.count}</span><span>${Shared.metricHTML(x.kmMetric)}</span><span>${Shared.metricHTML(x.durationMetric,'time')}</span></div>`).join('')}</div>
 ${activeTab==='lines'?'<p class="vehicle-stats-note">Vícelinkové výkony se počítají u každé příslušné linky; kilometry a čas pouze v doloženém rozsahu.</p>':''}</section>`;
}
function historyRow(row,{yearStart=false,year=null}={}){
  const hasPhoto=(row.photos||[]).length>0;
  const code=row.shift.actualShift||'', type=Shared.shiftType(code,row.shift.shiftType?.name).label||code;
  return `<article class="vehicle-history-row entity-history-row data-row row-link${yearStart?' vehicle-history-year-start':''}" role="link" tabindex="0" data-href="${shiftHref(row.date)}" aria-label="Otevřít směnu ${date(row.date)}">
    
    <strong class="vehicle-history-date">${date(row.date).replace(/\s*\d{4}$/,"")}</strong>
    <span class="vehicle-history-shift" title="${esc(type)}"><span class="vehicle-shift-full">${esc(type)}</span><span class="vehicle-shift-short">${esc(code)}</span></span>
    <span class="vehicle-history-performance"><strong>${esc(row.performance)}</strong>${row.part.course?'<small class="vehicle-course">'+esc(row.part.course)+'</small>':''}</span>
    <span class="vehicle-history-metric data-metric">${icon('time')}<b>${row.duration!=null?hm(row.duration):'—'}</b></span>
    <span class="vehicle-history-metric data-metric">${icon('km')}<b>${row.km!=null?`${fmt(row.km)} km`:'—'}</b></span>
    ${hasPhoto?`<button class="vehicle-history-photo" type="button" data-photo-id="${esc(row.photos[0].id)}" aria-label="Zobrazit fotografii z ${date(row.date)}">${icon('camera')}</button>`:'<span class="vehicle-history-photo-space"></span>'}
  </article>`;
}
function history(rows){
 return `<section class="vehicle-history shift-detail-section" aria-label="Historie výkonů"><h2>Historie výkonů</h2>${historyGroups(rows)}</section>`;
}
function historyGroups(rows){
 return Domain.yearly(rows).map(g=>`<section class="vehicle-history-group"><div class="vehicle-year-head"><h3>${g.year}</h3><span>${g.count} výkonů</span><span class="data-metric">${icon('km')}${Shared.metricHTML(g.kmMetric)}</span><span class="data-metric">${icon('time')}${Shared.metricHTML(g.durationMetric,'time')}</span></div><div class="data-panel">${g.rows.map(r=>historyRow(r)).join('')}</div></section>`).join('')||'<div class="empty">Žádný odpovídající výkon.</div>';
}
function render(vehicle,rows,photos){
 const photoErrors=window.TramStatsData?.status?.photoErrors||[];
 root.innerHTML=`
 <div class="detail-heading shift-title-group"><h1 class="detail-title"><strong>${esc(vehicle.id)}</strong></h1><a class="ui-control" href="vozy/">← Zpět</a></div>
 <div class="entity-detail-top has-gallery shift-hero">${summaryTable(vehicle,rows)}${galleryHTML(photos)}</div>
 ${photoErrors.length?'<p class="status-message status-warning">Fotografická evidence může být neúplná.</p>':''}
 <div id="vehicle-stats">${statsHTML(vehicle,rows)}</div>${history(rows)}`;
 root.addEventListener('click',e=>{
   const tab=e.target.closest('[data-vehicle-tab]'),head=e.target.closest('[data-stat-sort]');if(!tab&&!head)return;
   if(tab)activeTab=tab.dataset.vehicleTab;
   else{const key=head.dataset.statSort,sort=sorts[activeTab];sort.dir=sort.key===key?(sort.dir==='asc'?'desc':'asc'):(key==='name'&&activeTab!=='years'?'asc':'desc');sort.key=key;}
   root.querySelector('#vehicle-stats').innerHTML=statsHTML(vehicle,rows);
   root.querySelector(tab?'[data-vehicle-tab="'+activeTab+'"]':'[data-stat-sort="'+sorts[activeTab].key+'"]')?.focus({preventScroll:true});
 });
 root._rows=rows;
}
function openRow(row){const href=row?.dataset?.href;if(href)location.href=href;}
document.addEventListener('click',event=>{
  const photoButton=event.target.closest('[data-photo-id]');
  if(photoButton){
    const id=photoButton.dataset.photoId;
    const photos=root._rows?.find(r=>r.photos.some(p=>String(p.id)===id))?.photos||[];
    if(photos.length)window.TramStatsPhotos?.lightbox(photos,Math.max(0,photos.findIndex(p=>String(p.id)===id)));
    return;
  }
  if(event.target.closest('button,a'))return;
  const row=event.target.closest('.vehicle-history-row');
  if(row)openRow(row);
});
document.addEventListener('keydown',event=>{
  if(event.key!=='Enter'&&event.key!==' ')return;
  if(event.target.closest('a,button'))return;
  const row=event.target.closest?.('.vehicle-history-row');
  if(!row)return;
  event.preventDefault();openRow(row);
});
async function boot(){
  const id=routeVehicle();
  if(!id){status.textContent='Neplatná adresa vozu.';return;}
  try{
    const db=await window.TramStatsData.load();
    const vehicle=db.indexes.vehicleById.get(String(id));
    if(!vehicle){status.textContent='Vůz nebyl v databázi nalezen.';return;}
    const rows=Domain.occurrences(db,id);
    if(!rows.length){status.textContent='Pro tento vůz nejsou evidované žádné jízdy.';return;}
    status.textContent='';
    document.title=`${vehicle.id} — TramStats`;
    render(vehicle,rows,db.photosForVehicle?.(id)||[]);
  }catch(error){Shared.reportError(status,'Data vozu se nepodařilo načíst.',error);}
}
boot();
})();
