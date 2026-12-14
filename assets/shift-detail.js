(()=>{
'use strict';
const Domain=window.TramStatsShiftDomain,Shared=window.TramStatsShared,Photos=window.TramStatsPhotos;
const root=document.querySelector('#shift-detail'),status=document.querySelector('#status');
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const hm=n=>n==null?'—':Math.floor(n/60)+':'+String(n%60).padStart(2,'0');
const clock=n=>String(Math.floor(n/60)%24).padStart(2,'0')+':'+String(n%60).padStart(2,'0');
const time=t=>t?String(t).slice(0,5):'—';
const interval=(a,b)=>time(a)+'–'+time(b);
const rangeText=r=>r?clock(r.start)+'–'+clock(r.end):'—';
const icon=k=>'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+({camera:'<path d="M4 8h3l1.5-2h7L17 8h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>',vehicle:'<rect x="6" y="3" width="12" height="16" rx="2"/><path d="M6 11h12M9 19l-2 3M15 19l2 3M9 15h.01M15 15h.01"/>',coffee:'<path d="M4 8h13v6a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5zM17 9h2a3 3 0 0 1 0 6h-2M7 3v2m5-2v2"/>',image:'<rect x="3" y="3" width="18" height="18" rx="2"/><path d="m3 17 6-6 4 4 3-3 5 5M3 3l18 18"/>',edit:'<path d="m4 16 12-12 4 4L8 20H4Z"/>'}[k]||'')+'</svg>';
const km=ps=>Shared.metricHTML(Shared.measure(ps.map(p=>p.km)));
const special={Z:'Záloha',MJ:'MJ',JP:'Jiné práce','73':'Cvičná jízda','Š':'Školení',PLP:'Lékařská prohlídka',So:'Výstrojní sklad'};
const nonVehicle=p=>['Z','JP','Š','PLP','So'].includes(p.line);
const isNumeric=x=>/^\d+$/.test(x);
function lineLabel(p){const line=String(p.line||'');if(special[line])return esc(special[line]);if(!line)return 'Neznámý výkon';return line.split('+').map(l=>isNumeric(l)?'<a href="statistiky/?tab=lines&period=all&line='+encodeURIComponent(l)+'">'+esc(l)+'</a>':esc(l)).join('+');}
function vehicle(p){const ids=[p.frontVehicle,p.rearVehicle].filter(Boolean);if(!ids.length)return nonVehicle(p)?'':'<span class="shift-detail-missing">Neuveden</span>';return ids.map(id=>'<a href="vuz/'+encodeURIComponent(id)+'/">'+esc(id)+'</a>').join(' + ');}
function partRow(p){
 const r=Domain.blockRange([p]),id='shift-extra-'+String(p.partNo).replace(/[^a-zA-Z0-9_-]/g,'_');
 const photo=p.photos?.length?'<button class="detail-photo-mark ui-control" type="button" data-part-photo="'+esc(p.partNo)+'" aria-label="Fotografie části '+esc(p.partNo)+'">'+icon('camera')+'</button>':'';
 const more=p.note?'<button type="button" class="shift-more ui-control" aria-expanded="false" aria-controls="'+id+'" aria-label="Provozní poznámka"><svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="12" cy="5" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="12" cy="19" r="1.8"/></svg></button>':'';
 const distance=(!nonVehicle(p)||p.km!=null)?km([p]):'';
 return '<li class="shift-part'+(nonVehicle(p)?' is-nonvehicle':'')+'"><div class="shift-performance-cell"><strong class="shift-line">'+lineLabel(p)+(p.order?'<span class="shift-order">/'+esc(p.order)+'</span>':'')+'</strong>'+(p.course?'<small class="shift-course">'+esc(p.course)+'</small>':'')+'</div><div class="shift-vehicle-cell"><span class="shift-type">'+esc(p.vehicleType||'')+'</span><span class="shift-vehicles">'+vehicle(p).replaceAll(' + ','+')+'</span></div><div class="shift-interval">'+interval(p.start,p.end)+'</div><div class="shift-duration">'+hm(r?.duration)+'</div><div class="shift-km">'+distance+'</div><div class="shift-photo-action">'+photo+more+'</div>'+(p.note?'<p class="shift-note">'+esc(p.note)+'</p><div class="shift-extra" id="'+id+'" inert><div class="shift-extra-inner"><p class="shift-extra-content">'+esc(p.note)+'</p></div></div>':'')+'</li>';
}
function bpRow(b){const r=Domain.blockRange([b]);const places=[...new Set([b.from,b.to].filter(Boolean))].join(' → '),full=[places,b.note].filter(Boolean).join(' · ');return '<li class="shift-bp"><span class="shift-bp-main">'+icon('coffee')+'<span aria-label="Bezpečnostní přestávka">'+interval(b.start,b.end)+'</span></span><span class="shift-bp-duration">'+hm(r?.duration)+'</span>'+(full?'<button type="button" class="shift-bp-place" data-bp-place="'+esc(full)+'" title="'+esc(full)+'" aria-label="'+esc(full)+'">'+esc(full)+'</button>':'<span class="shift-bp-place"></span>')+'</li>';}
function splitDivider(a,b){const x=Domain.blockRange(a.parts),y=Domain.blockRange(b.parts);const gap=x&&y&&y.start>=x.end?y.start-x.end:null;return '<li class="shift-block-divider"><span>Šejdrpauza'+(gap!==null?' · '+hm(gap):'')+'</span></li>';}
function timeline(shift,blocks){const remaining=[...(shift.breaks||[])].sort((a,b)=>(Domain.blockRange([a])?.start??Infinity)-(Domain.blockRange([b])?.start??Infinity));let html='';
 for(let i=0;i<blocks.length;i++){const block=blocks[i];if(i)html+=splitDivider(blocks[i-1],block);for(const p of block.parts){const pr=Domain.blockRange([p]);if(pr){while(remaining.length&&(Domain.blockRange([remaining[0]])?.start??Infinity)<pr.start)html+=bpRow(remaining.shift());}html+=partRow(p);if(pr){while(remaining.length&&(Domain.blockRange([remaining[0]])?.start??Infinity)<pr.end)html+=bpRow(remaining.shift());}}}
 if(remaining.length)html+=remaining.map(bpRow).join('');
 return html?'<section class="shift-detail-section"><h2>Průběh směny</h2><ol class="shift-part-list">'+html+'</ol>'+(!shift.breaksAvailable?'<p class="shift-photo-note">Údaje o BP nejsou dostupné.</p>':'')+'</section>':'';
}
function summaryPerformance(parts){
 const records=parts.map(p=>({line:String(p.line??'').trim(),course:String(p.course??'').trim(),order:String(p.order??'').trim()}));
 const groups=new Map(),normal=p=>p.line.split('+').every(l=>/^\d+$/.test(l)&&!special[l]);
 for(const p of records){
  if(!p.line||!normal(p)||!p.course||!p.order)continue;
  if(!groups.has(p.course))groups.set(p.course,new Set());
  groups.get(p.course).add(p.order);
 }
 const entries=new Map();
 for(const p of records){
  if(!p.line||!normal(p)||!p.order)continue;
  const byCourse=p.course&&groups.get(p.course)?.size>1;
  const key=byCourse?'course:'+p.course:'order:'+p.order+':'+p.course;
  if(!entries.has(key))entries.set(key,{lines:new Set(),suffix:byCourse?p.course:p.order});
  for(const l of p.line.split('+'))entries.get(key).lines.add(l);
 }
 const labels=new Set(),night=l=>/^9[1-9]$/.test(l);
 for(const p of records){
  if(!p.line)continue;
  if(p.line==='MJ'){
   // An ancillary manipulation on the same recorded order is not a separate summary assignment.
   if(p.order&&records.some(q=>q.line&&normal(q)&&q.order===p.order&&q.course===p.course))continue;
  }
  if(normal(p)&&p.order){
   const key=p.course&&groups.get(p.course)?.size>1?'course:'+p.course:'order:'+p.order+':'+p.course;
   const g=entries.get(key);
   const lines=[...g.lines].sort((a,b)=>Number(night(b))-Number(night(a)));
   labels.add(lines.join('+')+'/'+g.suffix);
  }else labels.add(special[p.line]||[p.line,p.order].filter(Boolean).join('/'));
 }
 return [...labels];
}
function summary(shift,blocks){const ps=shift.parts||[],r=Domain.blockRange(ps),split=blocks.length>1;
 const type=esc(shift.shiftType?.name||shift.actualShift||'—'),depot=esc(shift.depotMeta?.name||shift.depot||'—');
 const performance=parts=>summaryPerformance(parts).map(v=>'<span class="shift-summary-performance">'+esc(v)+'</span>').join(' · ')||'—';
 const start=r=>r?clock(r.start):'—',end=r=>r?clock(r.end):'—';
 const distance=parts=>parts.some(p=>p.km!=null||!nonVehicle(p))?km(parts):'';
 const duration=parts=>Shared.metricHTML(Domain.durationMetric({...shift,actualShift:'R',parts}),'time');
 const rows=[['Vozovna',depot],['Typ',type]];
 if(shift.plannedShift&&shift.plannedShift!==shift.actualShift)rows.push(['Plánovaná směna',esc(shift.plannedShiftName||shift.plannedShift)]);
 const cells=(label,total,fn)=>[label,total,...(split?blocks.map(b=>fn(b.parts)):[])];
 rows.push(cells('Směna',split?'':performance(ps),performance),cells('Začátek',start(r),p=>start(Domain.blockRange(p))),cells('Konec',end(r),p=>end(Domain.blockRange(p))),cells('Délka',Shared.metricHTML(Domain.durationMetric(shift),'time'),duration),cells('Kilometry',distance(ps),distance));
 return '<section class="shift-summary data-panel" aria-label="Souhrn směny"><table class="shift-summary-table'+(split?' is-split':'')+'">'+(split?'<colgroup><col><col><col><col></colgroup>':'<colgroup><col class="summary-label-col"><col></colgroup>')+'<tbody>'+rows.map(row=>'<tr'+(['Délka','Kilometry'].includes(row[0])?' class="shift-summary-total"':'')+'><th scope="row">'+row[0]+'</th>'+row.slice(1).map((v,i)=>'<td'+(split&&row.length===2?' colspan="3"':split?' aria-label="'+['Celkem','Ranní','Odpolední'][i]+'"':'')+'>'+v+'</td>').join('')+'</tr>').join('')+'</tbody></table></section>';
}
function gallery(shift){return '<div class="entity-detail-gallery shift-hero-gallery">'+(Photos?.markup(shift.photos,{label:'Fotografie směny',scope:'shift-photo',hero:true})||'<div class="shift-photo-placeholder">'+icon('image')+'<span>Bez fotografie</span></div>')+'</div>';}
function back(e){try{const u=new URL(document.referrer);if(u.origin===location.origin&&u.pathname.startsWith('/tramstats/')&&u.pathname!==location.pathname&&history.length>1){e.preventDefault();history.back();}}catch{}}
function render(shift){const blocks=Domain.blocks(shift);const date=new Date(shift.date+'T12:00:00');const weekday=date.toLocaleDateString('cs-CZ',{weekday:'long'});const label=date.toLocaleDateString('cs-CZ');root.innerHTML='<div class="detail-heading shift-title-group"><div><p class="shift-weekday">'+esc(weekday.charAt(0).toUpperCase()+weekday.slice(1))+'</p><h1 class="detail-title"><time datetime="'+esc(shift.date)+'">'+esc(label)+'</time></h1></div><div class="shift-detail-actions"><a class="ui-control" id="shift-back" href="smeny/">← Zpět</a></div></div><div class="entity-detail-top has-gallery shift-hero">'+summary(shift,blocks)+gallery(shift)+'</div>'+(window.TramStatsData?.status?.photoErrors?.length?'<p class="shift-photo-note">Fotografická evidence může být neúplná.</p>':'')+timeline(shift,blocks)+(shift.note&&!shift.parts.some(p=>p.note===shift.note)?'<section class="shift-detail-section"><h2>Poznámka</h2><p class="shift-note">'+esc(shift.note)+'</p></section>':'');root.querySelector('#shift-back').addEventListener('click',back);}
root.addEventListener('click',e=>{const bp=e.target.closest('[data-bp-place]');if(bp){const dialog=document.createElement('dialog');dialog.className='shift-bp-dialog';const heading=document.createElement('h2');heading.textContent='Bezpečnostní přestávka';const body=document.createElement('p');body.textContent=bp.dataset.bpPlace;const close=document.createElement('button');close.type='button';close.className='ui-control';close.textContent='Zavřít';close.onclick=()=>dialog.close();dialog.append(heading,body,close);document.body.append(dialog);dialog.addEventListener('close',()=>{dialog.remove();bp.focus();});dialog.addEventListener('click',ev=>{if(ev.target===dialog)dialog.close();});dialog.showModal();return;}const more=e.target.closest('.shift-more');if(more){const panel=document.getElementById(more.getAttribute('aria-controls'));if(panel){const open=more.getAttribute('aria-expanded')!=='true';more.setAttribute('aria-expanded',String(open));panel.inert=!open;panel.classList.toggle('is-open',open);}return;}const b=e.target.closest('[data-part-photo]');if(!b)return;const p=root._shift?.parts.find(p=>String(p.partNo)===b.dataset.partPhoto);if(p?.photos?.length)Photos?.lightbox(p.photos,0);});
async function boot(){const m=location.pathname.match(/\/smena\/(\d{4})(\d{2})(\d{2})(?:\/|$)/);if(!m){status.textContent='Neplatná adresa směny.';return;}const wanted=m.slice(1).join('-');try{const db=await window.TramStatsData.load();const shift=db.shifts.find(s=>s.date===wanted);if(!shift){status.textContent='Směna pro toto datum nebyla nalezena.';return;}root._shift=shift;status.textContent='';document.title=new Date(wanted+'T12:00:00').toLocaleDateString('cs-CZ')+' — TramStats';render(shift);try{const me=await fetch('api/?action=me',{cache:'no-store'}).then(r=>r.json());if(me.user?.role==='admin'){const a=document.createElement('a');a.className='ui-control shift-edit-link';a.href='smena/'+wanted.replaceAll('-','')+'/upravit/';a.innerHTML=icon('edit');a.title='Upravit směnu';a.setAttribute('aria-label','Upravit směnu');root.querySelector('.shift-detail-actions').prepend(a);}}catch{}}catch(error){Shared.reportError(status,'Data směny se nepodařilo načíst.',error);}}
boot();
})();
