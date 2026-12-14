(()=>{
'use strict';

const Domain=window.TramStatsVehicleDomain;
state.vehicleQuery=state.vehicleQuery||'';
state.vehicleFamily=state.vehicleFamily||'';
state.vehiclePeriod=state.vehiclePeriod||'all';

state.vehicleSort=state.vehicleSort||'id'; state.vehicleDirection=state.vehicleDirection||'asc';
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
  if(!state.vehiclePeriod||(!years.includes(state.vehiclePeriod)&&state.vehiclePeriod!=='all'))state.vehiclePeriod='all';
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
  return `<select class="ui-control" id="vehicle-period" aria-label="Období">${['all',...years].map(y=>`<option value="${y}" ${state.vehiclePeriod===y?'selected':''}>${y==='all'?'Celkem':y}</option>`).join('')}</select>`;
}
const columns=[['id','Vůz'],['count',icon('rides'),'Počet částí výkonu'],['km','Kilometry'],['duration','Čas','Doba výkonu'],['first','První výkon'],['last','Poslední výkon']];
function sortHead(){
 return columns.map(([key,label,title])=>{
   const active=state.vehicleSort===key,dir=state.vehicleDirection;
   return `<button type="button" class="table-sort${['first','last'].includes(key)?' vehicle-desktop-date':''}" data-vehicle-sort="${key}" aria-label="Řadit: ${title||label}" title="${title||label}" data-sorted="${active?dir:''}">${label}${active?'<span class="table-sort-arrow" aria-hidden="true">'+(dir==='asc'?'↑':'↓')+'</span>':''}</button>`;
 }).join('');
}
const typeLabel=vehicle=>vehicle.type||vehicle.family||'Vůz';
function familySelect(map){
 const families=[...new Set([...map.values()].map(r=>r.vehicle.family).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'cs',{numeric:true}));
 return `<select class="ui-control vehicles-family-select" id="vehicle-family" aria-label="Typ vozu"><option value="">Všechny typy</option>${families.map(f=>`<option value="${esc(f)}" ${state.vehicleFamily===f?'selected':''}>${esc(f)}</option>`).join('')}</select>`;
}
const dateLabel=iso=>iso?new Date(iso+'T12:00:00').toLocaleDateString('cs-CZ'):'—';
function vehicleRow(record,metrics){
  const vehicle=record.vehicle, occurrences=state.vehiclePeriod==='all'?record.rows:metrics.rows||[];
  return `<a class="vehicles-row data-row row-link" href="vuz/${encodeURIComponent(vehicle.id)}/">
    <span class="vehicles-id"><small>${esc(typeLabel(vehicle))}</small><strong>${esc(vehicle.id)}</strong></span>
    <span class="vehicles-metric data-metric"><b>${metrics.count}</b></span>
    <span class="vehicles-metric data-metric"><b>${window.TramStatsShared.metricHTML(metrics.kmMetric)}</b></span>
    <span class="vehicles-metric data-metric"><b>${window.TramStatsShared.metricHTML(metrics.durationMetric,'time')}</b></span>
    <span class="vehicle-desktop-date">${dateLabel(occurrences.at(-1)?.date)}</span><span class="vehicle-desktop-date">${dateLabel(occurrences[0]?.date)}</span>
  </a>`;
}
function renderVehicles(db){
  if(!db)return'<div class="empty">Načítám vozy…</div>';
  const {map,years,rows}=vehicleRows(db);
  return `<section class="vehicles-controls">
      <div class="vehicles-toolbar">${familyChips(map)}${familySelect(map)}<div class="vehicles-query"><input class="ui-control" id="vehicle-search" type="search" placeholder="Hledat EČ…" value="${esc(state.vehicleQuery)}" aria-label="Hledat vůz">${periodChips(years)}</div></div>
    </section>
    <section class="vehicles-table data-panel" aria-label="Seznam vozů">
      <div class="vehicles-head">${sortHead()}</div>
      ${rows.map(({record,metrics})=>vehicleRow(record,metrics)).join('')||'<div class="empty">Žádný odpovídající vůz.</div>'}
    </section>`;
}
vehicleList=renderVehicles;
window.vehiclesMounted=()=>{
 const table=document.querySelector('.vehicles-table');if(!table||!state.db)return;
 const measure=()=>{
   const sample=table.querySelector('.vehicles-id small');if(!sample)return;
   const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');if(!ctx)return;
   const style=getComputedStyle(sample);ctx.font=[style.fontWeight,style.fontSize,style.fontFamily].join(' ');
   const names=(state.db.tables?.vehicles||[]).map(typeLabel);
   const width=Math.ceil(Math.max(0,...names.map(n=>ctx.measureText(n).width)))+2;
   table.style.setProperty('--vehicle-type-width',width+'px');
 };
 measure();document.fonts?.ready.then(()=>{if(table.isConnected)measure();});
};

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
  const sort=event.target.closest('[data-vehicle-sort]');
  if(sort){const key=sort.dataset.vehicleSort;state.vehicleDirection=state.vehicleSort===key?(state.vehicleDirection==='asc'?'desc':'asc'):(['id','first'].includes(key)?'asc':'desc');state.vehicleSort=key;render();document.querySelector('[data-vehicle-sort="'+key+'"]')?.focus({preventScroll:true});}

});

document.addEventListener('change',event=>{
  const field=event.target.id==='vehicle-period'?'vehiclePeriod':event.target.id==='vehicle-family'?'vehicleFamily':null;
  if(field){state[field]=event.target.value;render();document.getElementById(event.target.id)?.focus();}
});
if(state.db&&state.view==='vehicles')render();
})();
