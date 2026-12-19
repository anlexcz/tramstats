(()=>{
'use strict';
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=value=>new Intl.NumberFormat('cs-CZ',{maximumFractionDigits:1}).format(value);
const hm=value=>`${Math.floor(Math.round(value)/60)}:${String(Math.round(value)%60).padStart(2,'0')}`;
function measure(values){
  const known=values.filter(value=>typeof value==='number'&&Number.isFinite(value));
  return {value:known.length?known.reduce((a,b)=>a+b,0):null,complete:values.length>0&&known.length===values.length,known:known.length,total:values.length};
}
function metricText(metric,kind='km'){
  if(metric.value==null)return '—';
  return `${metric.complete?'':'≥ '}${kind==='time'?hm(metric.value):fmt(metric.value)+' km'}`;
}
function metricHTML(metric,kind='km'){
  const title=metric.value==null?'Údaj není známý':metric.complete?'':'Neúplné údaje: zobrazený součet je nejméně tato hodnota';
  return `<output role="presentation" class="metric-value"${title?` title="${title}"`:''}>${metricText(metric,kind)}</output>`;
}
function route(){
  const path=location.pathname;
  return /\/smeny\/?$|\/smena\/\d{8}\/?$/.test(path)?'shifts':/\/vozy\/?$|\/vuz\/[^/]+\/?$/.test(path)?'vehicles':/\/statistiky\/?$/.test(path)?'statistics':'overview';
}
const icons={overview:'<rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/>',shifts:'<rect x="3" y="5" width="18" height="16"/><path d="M16 3v4M8 3v4M3 11h18M8 15h2M14 15h2"/>',vehicles:'<rect x="6" y="3" width="12" height="16" rx="2"/><path d="M6 11h12M9 19l-2 3M15 19l2 3M9 15h.01M15 15h.01"/>',statistics:'<path d="M4 20V11M10 20V4M16 20v-8M22 20V7"/>'};
const pages=[['shifts','Směny','smeny/'],['vehicles','Vozy','vozy/'],['statistics','Statistiky','statistiky/']];
function mountScrollTop(){
  if(!document.body.matches('.page-shifts,.page-vehicles,.page-photo-library')||document.getElementById('ts-scroll-top'))return;
  const b=document.createElement('button');b.type='button';b.id='ts-scroll-top';b.className='ts-scroll-top';b.disabled=true;b.tabIndex=-1;b.setAttribute('aria-hidden','true');b.title='Zpět nahoru';b.setAttribute('aria-label','Zpět nahoru');
  b.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 19V5m-6 6 6-6 6 6"/></svg>';
  document.body.append(b);
  let frame=0;
  const update=()=>{frame=0;const hide=window.scrollY<Math.max(300,window.innerHeight*.65);if(hide&&document.activeElement===b){const target=document.querySelector('main h1');if(target){if(!target.hasAttribute('tabindex'))target.setAttribute('tabindex','-1');target.focus({preventScroll:true});}}b.classList.toggle('is-visible',!hide);b.disabled=hide;b.tabIndex=hide?-1:0;if(hide)b.setAttribute('aria-hidden','true');else b.removeAttribute('aria-hidden');};
  const schedule=()=>{if(!frame)frame=requestAnimationFrame(update);};
  addEventListener('scroll',schedule,{passive:true});addEventListener('resize',schedule);addEventListener('pageshow',schedule);b.addEventListener('click',()=>window.scrollTo({top:0,behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'}));update();
}
function mount(){
  const header=document.querySelector('header');
  if(header)header.innerHTML='<a class="brand" href="smeny/">TRAMSTATS</a><nav id="desktop-nav" aria-label="Hlavní navigace"></nav>';
  for(const id of ['desktop-nav','mobile-nav']){
    const node=document.querySelector('#'+id);if(!node)continue;
    node.innerHTML=pages.map(([key,label,url])=>`<a href="${url}" aria-label="${label}" title="${label}" ${route()===key?'class="active" aria-current="page"':''}><svg viewBox="0 0 24 24" aria-hidden="true">${icons[key]}</svg><span>${label}</span></a>`).join('');
  }
  footer();
  mountScrollTop();
}
function footer(db){
  const node=document.querySelector('#footer');if(!node)return;
  node.innerHTML='';
}
function reportError(node,message,error){
  console.error(message,error);
  if(!node)return;
  node.textContent=message;
  node.classList.add('status-error');
}
// Presentation only: preserve the database's official names and codes.
const shiftTypeRules=[
 ['R','Ranní','work'],['O','Odpolední','work'],['CD','Celodenní','work'],['Š','Šejdr','work'],['N','Noční','work'],
 ['V','Volno','free'],['VVS','Volno za svátek','free'],['D','Dovolená','free'],
 [null,'Neplacené volno','free',/^neplacené volno/iu],
 [null,'Osobní překážka','free',/^náhrada osobní překážky/iu],
 [null,'Překážka zaměstnavatele','free',/^náhrada překážky na straně zaměstnavatele(?!.*covid)/iu],
 [null,'Překážka – Covid-19','free',/^náhrada překážky na straně zaměstnavatele.*covid/iu],
 [null,'Sick day','sick',/^placené volno.*nemoc/iu],['PN','Nemocenská','sick',/^dočasná pracovní neschopnost/iu]
];
function shiftType(code,name='',planned=false){
 code=String(code??'');
 if(name&&typeof name==='object'){const t=name;if(t.category)return {code,label:t.display_name||t.name||code,category:t.category,rank:Number(t.sort_order??99),official:t.name||''};name=t.name;}
 name=String(name??'').trim();
 if(planned&&code==='MD')return {code,label:'Manipulační den',category:'work',rank:5,official:name};
 const index=shiftTypeRules.findIndex(([c,l,g,re])=>(c!==null&&c===code)||(re&&re.test(name))||name===l);
 if(index>=0){const [,label,category]=shiftTypeRules[index];return {code,label,category,rank:index,official:name};}
 if(code==='SD')return {code,label:'Sick day',category:'sick',rank:12,official:name};
 const category=/nemoc|neschopnost/iu.test(name)?'sick':/volno|dovolen|překážk/iu.test(name)?'free':'other';
 return {code,label:name||code,category,rank:99,official:name};
}
function shiftTypeGroups(choices,planned=false){
 const rows=choices.map(t=>shiftType(t.code,t,planned)).sort((a,b)=>a.rank-b.rank||a.label.localeCompare(b.label,'cs'));
 return [['Pracovní','work'],['Volno','free'],['Nemoc','sick'],['Ostatní','other']].map(([label,category])=>({label,rows:rows.filter(t=>t.category===category)})).filter(g=>g.rows.length);
}
function isNonworkingShift(code,name){return ['free','sick'].includes(shiftType(code,name).category);}
// Actual work, never a planned-only code. Legacy data without dictionary metadata retains its documented codes.
function isWorkingShift(s){
  if(!s?.actualShift)return false;
  const meta=s.shiftType;
  if(meta?.category)return meta.category==='work'&&!([false,0,'0','false'].includes(meta.allow_ss));
  return shiftType(s.actualShift,meta).category==='work'&&!['MD','ON','RŠ','OŠ'].includes(s.actualShift);
}
function measureMetrics(items){
  const m=measure(items.map(x=>x.value));
  return {...m,complete:m.complete&&items.every(x=>x.complete)};
}
window.TramStatsShared={shiftType,shiftTypeGroups,isNonworkingShift,isWorkingShift,measureMetrics,reportError,measure,metricText,metricHTML,mount,footer};
window.addEventListener('tramstats:data',event=>footer(event.detail));
mount();
})();
