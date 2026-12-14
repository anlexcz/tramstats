(()=>{
'use strict';

const Domain=window.TramStatsVehicleDomain;
state.vehicleQuery=state.vehicleQuery||'';
state.vehicleFamily=state.vehicleFamily||'';
state.vehiclePeriod=state.vehiclePeriod||'';

state.vehicleSort=state.vehicleSort||'id'; state.vehicleDirection=state.vehicleDirection||'asc';
let searchOpen=false, filtersOpen=false;
const norm=value=>String(value??'').toLocaleLowerCase('cs').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim();
const icon=kind=>({
  rides:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 6h13M7 12h13M7 18h13"/><path d="M3 6h.01M3 12h.01M3 18h.01"/></svg>',
  km:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 17c4-8 8-8 16-10M16 5l4 2-2 4"/></svg>',
  time:'<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8"/><path d="M12 7v5l3 2"/></svg>'
}[kind]||'');

function metricsFor(record,period){
  if(!period||period==='all')return record.summary;
  return record.years.find(item=>item.year===period)||{count:0,km:null,duration:0};
}
function vehicleRows(db){
  const map=Domain.byVehicle(db);
  const years=[...new Set([...map.values()].flatMap(record=>record.years.map(item=>item.year)))].sort((a,b)=>b.localeCompare(a));
  if(!state.vehiclePeriod)state.vehiclePeriod=years[0]||'all';
  const query=norm(state.vehicleQuery),family=state.vehicleFamily;
  const rows=[...map.values()].map(record=>({record,metrics:metricsFor(record,state.vehiclePeriod)})).filter(({record,metrics})=>{
    if(metrics.count<=0)return false;
    if(family&&record.vehicle.family!==family)return false;
    if(query&&!norm(`${record.vehicle.id} ${record.vehicle.family||''} ${record.vehicle.type||''}`).includes(query))return false;
    return true;
  }).sort((a,b)=>{
    const key=state.vehicleSort, dir=state.vehicleDirection==='desc'?-1:1;
    const value=x=>key==='id'?Number(x.record.vehicle.id):key==='first'?x.record.rows.filter(r=>state.vehiclePeriod==='all'||r.year===state.vehiclePeriod).at(-1)?.date:key==='last'?x.record.rows.find(r=>state.vehiclePeriod==='all'||r.year===state.vehiclePeriod)?.date:x.metrics[key];
    const av=value(a),bv=value(b);
    if(av==null||bv==null)return av==null&&bv==null?Number(a.record.vehicle.id)-Number(b.record.vehicle.id):av==null?1:-1;
    return dir*(typeof av==='string'?av.localeCompare(bv):av-bv)||Number(a.record.vehicle.id)-Number(b.record.vehicle.id);
  });
  return {map,years,rows};
}
function familyChips(map){
  const families=[...new Set([...map.values()].map(record=>record.vehicle.family).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'cs',{numeric:true}));
  return `<div class="vehicles-families"><button type="button" data-family="" class="ui-control" aria-pressed="${!state.vehicleFamily}">Vše</button>${families.map(f=>`<button type="button" data-family="${esc(f)}" class="ui-control" aria-pressed="${state.vehicleFamily===f}">${esc(f)}</button>`).join('')}</div>`;
}
function periodChips(years){
  return `<select class="ui-control" id="vehicle-period" aria-label="Období">${[...years,'all'].map(y=>`<option value="${y}" ${state.vehiclePeriod===y?'selected':''}>${y==='all'?'Celkem':y}</option>`).join('')}</select>`;
}
const sortChoices=[['id','Evidenční číslo'],['count','Počet výkonů'],['km','Kilometry'],['duration','Doba výkonu'],['first','První výkon'],['last','Poslední výkon']];
function toolbar(){
  const open=searchOpen||!!state.vehicleQuery;
  return `<div class="shift-toolbar"><div class="shift-search${open?' is-open':''}"><button type="button" class="shift-icon-control" id="vehicle-search-toggle" aria-label="Hledat vůz" aria-expanded="${open}" aria-controls="vehicle-search-field"><svg viewBox="0 0 24 24"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/></svg></button><div class="shift-search-field" id="vehicle-search-field"><input class="ui-control" id="vehicle-search" type="search" placeholder="EČ nebo typ…" value="${esc(state.vehicleQuery)}" aria-label="Hledat vůz" ${open?'':'tabindex="-1"'}><button type="button" class="shift-icon-control" id="vehicle-search-close" aria-label="Vymazat hledání" ${open?'':'tabindex="-1"'}>×</button></div></div><button type="button" class="shift-icon-control" id="vehicle-filter-toggle" aria-label="Řazení a filtry" aria-expanded="${filtersOpen}" aria-controls="vehicle-filter-panel" data-active="${state.vehicleSort!=='id'||state.vehicleDirection!=='asc'}"><svg viewBox="0 0 24 24"><path d="M4 6h5m4 0h7M4 12h10m4 0h2M4 18h3m4 0h9"/><circle cx="11" cy="6" r="2"/><circle cx="16" cy="12" r="2"/><circle cx="9" cy="18" r="2"/></svg></button></div>`;
}
function filterPanel(){
 return `<div id="vehicle-filter-panel" class="vehicle-filter-panel${filtersOpen?' is-open':''}" ${filtersOpen?'':'inert'}><div><label>Řazení <select id="vehicle-sort" class="ui-control">${sortChoices.map(([k,l])=>`<option value="${k}" ${state.vehicleSort===k?'selected':''}>${l}</option>`).join('')}</select></label><label>Směr <select id="vehicle-direction" class="ui-control"><option value="asc" ${state.vehicleDirection==='asc'?'selected':''}>Vzestupně</option><option value="desc" ${state.vehicleDirection==='desc'?'selected':''}>Sestupně</option></select></label></div></div>`;
}
function vehicleRow(record,metrics){
  const vehicle=record.vehicle;
  return `<a class="vehicles-row data-row row-link" href="vuz/${encodeURIComponent(vehicle.id)}/">
    <span class="vehicles-id"><small>${esc(vehicle.family||vehicle.type||'Vůz')}</small><strong>${esc(vehicle.id)}</strong></span>
    <span class="vehicles-metric data-metric"><b>${metrics.count}</b></span>
    <span class="vehicles-metric data-metric"><b>${window.TramStatsShared.metricHTML(metrics.kmMetric)}</b></span>
    <span class="vehicles-metric data-metric"><b>${window.TramStatsShared.metricHTML(metrics.durationMetric,'time')}</b></span>
  </a>`;
}
function renderVehicles(db){
  if(!db)return'<div class="empty">Načítám vozy…</div>';
  const {map,years,rows}=vehicleRows(db);
  return `<section class="vehicles-controls">
      ${filterPanel()}
      ${familyChips(map)}
      <div class="vehicles-period-row">${periodChips(years)}<div class="vehicles-count">${rows.length} vozů</div></div>
    </section>
    <section class="vehicles-table data-panel" aria-label="Seznam vozů">
      <div class="vehicles-head"><span>Vůz</span><span title="Počet částí výkonu" aria-label="Počet částí výkonu">${icon('rides')}</span><span>Kilometry</span><span>Čas</span></div>
      ${rows.map(({record,metrics})=>vehicleRow(record,metrics)).join('')||'<div class="empty">Žádný odpovídající vůz.</div>'}
    </section>`;
}
vehicleList=renderVehicles;
window.vehiclesMounted=()=>{const head=document.querySelector('.page-vehicles .page-head');if(head){head.querySelector('.shift-toolbar')?.remove();head.insertAdjacentHTML('beforeend',toolbar());}};

document.addEventListener('input',event=>{
  if(event.target.id!=='vehicle-search')return;
  state.vehicleQuery=event.target.value;
  render();
  requestAnimationFrame(()=>{const input=document.querySelector('#vehicle-search');if(input){input.focus();try{input.setSelectionRange(input.value.length,input.value.length);}catch{}}});
});
document.addEventListener('click',event=>{
  const family=event.target.closest('[data-family]');
  if(family){state.vehicleFamily=family.dataset.family||'';
    render();
    document.querySelector('[data-family][aria-pressed="true"]')?.focus({preventScroll:true});
    return;}
  if(event.target.closest('#vehicle-search-toggle')){
    searchOpen=!document.querySelector('.shift-search')?.classList.contains('is-open');
    const node=document.querySelector('.shift-search');node?.classList.toggle('is-open',searchOpen);
    document.querySelector('#vehicle-search-toggle')?.setAttribute('aria-expanded',String(searchOpen));
    node?.querySelectorAll('input,#vehicle-search-close').forEach(el=>el.tabIndex=searchOpen?0:-1);
    if(searchOpen)document.querySelector('#vehicle-search')?.focus();return;
  }
  if(event.target.closest('#vehicle-search-close')){searchOpen=false;state.vehicleQuery='';render();document.querySelector('#vehicle-search-toggle')?.focus();return;}
  if(event.target.closest('#vehicle-filter-toggle')){
    filtersOpen=!filtersOpen;const panel=document.querySelector('#vehicle-filter-panel');
    panel?.classList.toggle('is-open',filtersOpen);if(panel)panel.inert=!filtersOpen;
    document.querySelector('#vehicle-filter-toggle')?.setAttribute('aria-expanded',String(filtersOpen));return;
  }
});

document.addEventListener('change',event=>{
  const field={'vehicle-period':'vehiclePeriod','vehicle-sort':'vehicleSort','vehicle-direction':'vehicleDirection'}[event.target.id];
  if(field){state[field]=event.target.value;render();document.getElementById(event.target.id)?.focus();}
});
if(state.db&&state.view==='vehicles')render();
})();
