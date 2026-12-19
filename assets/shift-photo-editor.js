(()=>{'use strict';
const e=(tag,t)=>{const n=document.createElement(tag);if(t!=null)n.textContent=t;return n;};
const button=(t,fn)=>{const b=e('button',t);b.type='button';b.className='ui-control';b.onclick=fn;return b;};
async function api(action,params={},body){const r=await fetch('api/?'+new URLSearchParams({action,...params}),body===undefined?{cache:'no-store'}:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});const d=await r.json();if(!r.ok||!d.ok)throw Error(d.error??'HTTP '+r.status);return d;}
function thumb(p){const img=e('img');img.alt=p.description||p.original_name||'Fotografie';img.loading='lazy';if(p.thumb&&p.thumb.startsWith('/tramstats/media/photos/'))img.src=p.thumb;return img;}
function fmtTime(s){if(!s)return 'Čas neznámý';const m=String(s).match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}:\d{2})/);return m?Number(m[3])+'. '+Number(m[2])+'. '+m[1]+' · '+m[4]:s;}
function assignment(p){const a=(p.parts||[]).map(x=>[x.lines?(x.lines+(x.order_no?'/'+x.order_no:'')):'Část '+x.part_no,[x.front_vehicle,x.rear_vehicle].filter(Boolean).join(' + ')].filter(Boolean).join(' · '));return a.length?a.join('; '):Number(p.linked)?'Vazba na směnu':p.vehicles?.length?'Pouze vůz '+p.vehicles.join(' + '):'Bez vazby na směnu';}
function field(label,input){const n=e('label',label);n.append(input);return n;}
const paths={warning:'<path d="M12 3 2 21h20L12 3Z"/><path d="M12 9v5m0 3v.1"/>',search:'<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/>',filter:'<path d="M4 7h16M4 17h16"/><circle cx="9" cy="7" r="2"/><circle cx="15" cy="17" r="2"/>',select:'<rect x="4" y="4" width="16" height="16"/><path d="m8 12 3 3 6-7"/>',sort:'<path d="M5 4v16m-3-3 3 3 3-3M11 5h10M11 10h7M11 15h4"/>',left:'<path d="m15 6-6 6 6 6"/>',right:'<path d="m9 6 6 6-6 6"/>',close:'<path d="m6 6 12 12M18 6 6 18"/>',info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v6m0-10v1"/>',external:'<path d="M13 4h7v7m0-7-10 10M10 4H4v16h16v-6"/>',auto:'<path d="m4 20 12-12 3 3L7 23M15 2v4m-2-2h4M21 5v4m-2-2h4M6 3v4M4 5h4"/>',pin:'<path d="M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2"/>',trash:'<path d="M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7"/>',edit:'<path d="m4 16 12-12 4 4L8 20H4Z"/>'};
function ico(name,label,fn){const b=button('',fn);b.classList.add('photo-icon');b.title=label;b.setAttribute('aria-label',label);b.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+paths[name]+'</svg>';return b;}
function markAuto(label){const n=e('span');n.className='photo-source-icon';n.title=label;n.setAttribute('aria-label',label);n.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true">'+paths.auto+'</svg>';return n;}
function detail(id,reload,items=[],onClose){
 const dialog=e('dialog');dialog.className='photo-library-dialog photo-detail-dialog';const top=e('div');top.className='photo-detail-top';const status=e('p');status.setAttribute('role','status');status.className='photo-detail-status';const body=e('div');body.className='photo-detail-body';const footer=e('div');footer.className='photo-detail-footer';let dirty=false,busy=false,serial=0;
 const ids=items.map(x=>String(x.id));let index=ids.indexOf(String(id));
 const leave=()=>!busy&&(!dirty||confirm('Zahodit neuložené změny?'));
 const close=ico('close','Zavřít',()=>{if(leave())dialog.close();});
 const move=step=>{if(index+step<0||index+step>=ids.length||!leave())return;index+=step;id=ids[index];load();};
 const heading=e('h2','Upravit fotografii');top.append(heading,close);dialog.append(top,status,body,footer);document.body.append(dialog);dialog.addEventListener('close',()=>{dialog.remove();if(onClose)onClose();});dialog.addEventListener('cancel',ev=>{ev.preventDefault();if(leave())dialog.close();});dialog.addEventListener('keydown',ev=>{if(['INPUT','TEXTAREA','SELECT','BUTTON'].includes(ev.target.tagName)||ev.altKey||ev.ctrlKey||ev.metaKey)return;if(ev.key==='ArrowLeft'||ev.key==='ArrowRight'){ev.preventDefault();move(ev.key==='ArrowLeft'?-1:1);}});dialog.showModal();
 async function load(){const token=++serial;dirty=false;busy=true;status.textContent='Načítám…';body.replaceChildren();footer.replaceChildren();
 try{const {photo:p}=await api('photo_detail',{id});if(!dialog.open||token!==serial)return;status.textContent='';
 const media=e('div');media.className='photo-detail-media';const img=e('img');img.className='photo-detail-preview';img.src=p.web;img.alt=p.description||p.original_name;const mediaActions=e('div');mediaActions.className='photo-media-actions';const orig=ico('external','Otevřít originál',()=>window.open(p.original,'_blank','noopener,noreferrer'));media.append(img);
 const form=e('form');form.className='photo-detail-form';const taken=e('input');taken.type='datetime-local';taken.step='1';taken.value=(p.taken_at??'').replace(' ','T');const stop=e('input');stop.value=p.stop_name??'';stop.maxLength=150;stop.placeholder='Doplnit místo';const desc=e('textarea');desc.value=p.description??'';desc.rows=2;desc.placeholder='Přidat popis…';
 const linked=e('div');linked.className='photo-assignment';const partLabels=(p.parts||[]).map(x=>x.lines?x.lines+(x.order_no?'/'+x.order_no:''):'Část '+x.part_no);const actualVehicles=(p.vehicles||[]).map(v=>v.vehicle_id);linked.append(e('strong',[actualVehicles.join(' + '),partLabels.join('; ')||((p.shifts||[]).length?'Přiřazená směna':'Bez vazby na směnu')].filter(Boolean).join(' · ')));if((p.parts||[]).some(x=>x.source==='auto')||(p.shifts||[]).some(x=>x.source==='auto'))linked.append(markAuto('Automatické přiřazení'));
 const location=e('div');location.className='photo-location-row';location.append(field('Místo',stop));if(p.latitude!=null&&p.longitude!=null)location.append(ico('pin','Zobrazit polohu na mapě',()=>window.open('https://mapy.com/zakladni?x='+encodeURIComponent(p.longitude)+'&y='+encodeURIComponent(p.latitude)+'&z=17','_blank','noopener,noreferrer')));
 let locationChoice=null;const names=e('datalist');names.id='photo-place-names';stop.setAttribute('list',names.id);location.append(names);api('photo_location_names').then(d=>{for(const name of d.names||[]){const o=e('option');o.value=name;names.append(o);}}).catch(()=>{});
 const placeCandidates=p.location_candidates||[],hasGPS=p.latitude!=null&&p.longitude!=null;
 const suggestion=e('div');suggestion.className='photo-location-suggestion';
 const options=e('div');options.className='photo-location-options';options.hidden=true;
 const distanceLabel=v=>v.distance==null?'V areálu vozovny':v.distance>=1000?(v.distance/1000).toLocaleString('cs-CZ',{maximumFractionDigits:2})+' km':v.distance+' m';
 const placeAutoButton=button('Vyhledat místo',()=>{options.hidden=!options.hidden;placeAutoButton.setAttribute('aria-expanded',String(!options.hidden));});
 placeAutoButton.disabled=!placeCandidates.length;placeAutoButton.setAttribute('aria-expanded','false');
 const placeHint=e('small');function updatePlaceIcon(){
  const selected=placeCandidates.find(v=>locationChoice&&v.source===locationChoice.source&&v.ref===locationChoice.ref);
  placeHint.textContent=selected?'Vybráno: '+distanceLabel(selected):!hasGPS?'Fotografie nemá GPS. Místo můžete doplnit ručně.':!placeCandidates.length?'Nejsou dostupné žádné zastávky ani vozovny.':p.location_distance_m!=null&&stop.value===(p.stop_name??'')?'Vzdálenost: '+distanceLabel({distance:Number(p.location_distance_m)}):'';
 }
 for(const v of placeCandidates){const choice=button(v.name+' · '+distanceLabel(v),()=>{stop.value=v.name;locationChoice={source:v.source,ref:v.ref};options.hidden=true;placeAutoButton.setAttribute('aria-expanded','false');changed();});options.append(choice);}
 suggestion.append(placeAutoButton,placeHint,options);
 stop.addEventListener('input',()=>{locationChoice=null;updatePlaceIcon();});
 updatePlaceIcon();
 const advanced=e('details');advanced.className='photo-advanced';const summary=e('summary','Upravit přiřazení');summary.hidden=true;advanced.append(summary);const edit=ico('edit','Upravit přiřazení',()=>{advanced.open=!advanced.open;edit.setAttribute('aria-expanded',String(advanced.open));});edit.setAttribute('aria-expanded','false');linked.append(edit);const date=e('input');date.type='date';const initialDate=p.parts[0]?.shift_date||p.shifts[0]?.shift_date||'';const initialPart=p.parts[0]?String(p.parts[0].part_id):p.shifts.length?'shift':'none';date.value=initialDate;
 const part=e('select');let seq=0,exists=false,loading=false,shiftAuto=false,vehicleAuto=false;
 const vehicles=e('input');vehicles.value=actualVehicles.join(', ');vehicles.placeholder='Např. 9167, 9258';vehicles.disabled=!p.vehicle_override_available;
 const initialVehicles=vehicles.value;
 function resetButton(label,fn){const n=button('',fn);n.classList.add('photo-icon');n.title=label;n.setAttribute('aria-label',label);n.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 7v5h-5M4 17v-5h5"/><path d="M5 8a8 8 0 0 1 13-3l2 3M4 16l2 3a8 8 0 0 0 13-3"/></svg>';return n;}
 const resetShift=resetButton('Obnovit automatické přiřazení směny',()=>{shiftAuto=true;date.value=initialDate;candidates(initialPart);changed();});
 const resetVehicles=resetButton('Obnovit automatické vozy',()=>{vehicleAuto=true;vehicles.value=initialVehicles;changed();});resetVehicles.disabled=!p.vehicle_override_available;
 function withAction(label,input,action){const n=e('div');n.className='photo-edit-field';n.append(field(label,input),action);return n;}
 async function candidates(preferred='none'){
  const n=++seq;exists=false;loading=true;part.disabled=true;part.replaceChildren(new Option('Bez přiřazení','none'));if(preferred!=='none')part.add(new Option('Načítám výkon…',preferred));part.value=preferred;
  try{if(!date.value)return;const d=await api('photo_candidates',{date:date.value});if(n!==seq||token!==serial)return;exists=d.exists;part.replaceChildren(new Option('Bez přiřazení','none'));if(exists){part.add(new Option('Celá směna','shift'));for(const x of d.parts)part.add(new Option(x.part_no+' · '+x.start_time.slice(0,5)+'–'+x.end_time.slice(0,5)+' · '+[x.front_vehicle,x.rear_vehicle].filter(Boolean).join(' + '),x.part_id));}part.value=[...part.options].some(o=>o.value===preferred)?preferred:exists?'shift':'none';status.textContent=exists?'':'Pro zvolené datum neexistuje směna.';}
  catch(x){if(n===seq){status.textContent=x.message;exists=false;}}
  finally{if(n===seq){loading=false;part.disabled=false;changed();}}
 }
 date.onchange=()=>{shiftAuto=false;candidates(date.value?'shift':'none');};
 part.onchange=()=>{shiftAuto=false;if(part.value==='none')date.value='';changed();};
 vehicles.oninput=()=>{vehicleAuto=false;changed();};
 advanced.append(withAction('Číslo vozu',vehicles,resetVehicles),withAction('Směna',date,resetShift),field('Výkon',part));
 if(!p.vehicle_override_available)advanced.append(e('small','Úprava vozů zatím není aktivní.'));
 form.append(field('Čas pořízení',taken),linked,advanced,location,suggestion,field('Popis',desc));body.append(media,form);
 const save=button('Uložit',()=>form.requestSubmit());save.classList.add('is-primary');save.disabled=true;
 const initial=JSON.stringify([taken.value,stop.value,desc.value]);
 function shiftMode(){if(shiftAuto)return 'auto';if(date.value===initialDate&&part.value===initialPart)return 'keep';if(!date.value||part.value==='none')return 'none';return part.value==='shift'?'shift':'part';}
 function vehicleMode(){return vehicleAuto?'auto':vehicles.value!==initialVehicles?'manual':'keep';}
 function changed(){updatePlaceIcon();dirty=initial!==JSON.stringify([taken.value,stop.value,desc.value])||shiftMode()!=='keep'||vehicleMode()!=='keep'||!!locationChoice;save.disabled=!dirty||busy||loading;resetShift.setAttribute('aria-pressed',String(shiftAuto));resetVehicles.setAttribute('aria-pressed',String(vehicleAuto));}
 part.add(new Option('Bez přiřazení','none'));if(initialPart!=='none')part.add(new Option('Současný výkon',initialPart));part.value=initialPart;
 candidates(initialPart);
 form.addEventListener('input',changed);form.addEventListener('change',changed);
 const del=ico('trash','Trvale smazat fotografii',async()=>{if(busy||!confirm('Trvale smazat originál, varianty a všechny vazby?'))return;busy=true;try{const d=await api('delete_photos',{}, {ids:[id],confirm:true});if(d.cleanup_pending)alert('Úložiště vyžaduje dočištění.');dirty=false;dialog.close();reload();}catch(x){status.textContent=x.message;}finally{busy=false;}});del.classList.add('is-danger');footer.append(del,orig,save);
 form.onsubmit=async ev=>{ev.preventDefault();if(!dirty||busy)return;const mode=shiftMode(),vm=vehicleMode();if(loading)return;if(['shift','part'].includes(mode)&&(!exists||!date.value||(mode==='part'&&!part.value))){status.textContent='Vyberte existující směnu nebo část.';return;}busy=true;save.disabled=true;try{await api('save_photo',{}, {id,revision:p.revision,taken_at:taken.value,stop_name:stop.value,location_choice:locationChoice,description:desc.value,mode,shift_date:date.value,part_id:part.value,...(vm==='keep'?{}:{vehicle_override:vm==='manual',manual_vehicles:vm==='manual'?vehicles.value.split(',').map(s=>s.trim()).filter(Boolean):[]})});dirty=false;await reload();await load();status.textContent='Změna uložena';}catch(x){status.textContent=x.message;}finally{busy=false;changed();}};
 }catch(x){status.textContent=x.message;}finally{if(token===serial){busy=false;}}}
 load();
}

function batchEdit(ids,reload){
 const dialog=e('dialog');dialog.className='photo-library-dialog photo-batch-dialog';
 const top=e('div');top.className='photo-detail-top';let busy=false,seq=0,loading=false;
 const close=ico('close','Zavřít',()=>{if(!busy)dialog.close();});top.append(e('h2','Upravit '+ids.length+' fotografií'),close);
 const form=e('form');form.className='photo-detail-form photo-batch-form';
 const op=e('select');for(const [v,t] of [['place','Místo'],['vehicles','Vozy'],['shift','Směna a výkon'],['description','Popis'],['auto_place','Obnovit automatické místo'],['auto_vehicles','Obnovit automatické vozy'],['auto_shift','Obnovit automatickou směnu']])op.add(new Option(t,v));
 const content=e('div');content.className='photo-batch-fields';const status=e('p');status.setAttribute('role','status');
 const value=e('input'),desc=e('textarea'),date=e('input'),part=e('select');date.type='date';desc.rows=3;value.maxLength=150;
 const footer=e('div');footer.className='photo-detail-footer';const save=button('Uložit',()=>form.requestSubmit());save.classList.add('is-primary');footer.append(button('Zrušit',()=>{if(!busy)dialog.close();}),save);
 function refresh(){seq++;loading=false;content.replaceChildren();status.textContent='';value.value='';desc.value='';save.disabled=false;
 if(op.value==='place'){value.placeholder='Název místa';value.maxLength=150;const names=e('datalist');names.id='photo-batch-places';value.setAttribute('list',names.id);content.append(field('Místo',value),names,e('small','Prázdná hodnota místo odstraní.'));api('photo_location_names').then(d=>{for(const n of d.names||[]){const o=e('option');o.value=n;names.append(o);}}).catch(()=>{});}
 else if(op.value==='vehicles'){value.removeAttribute('list');value.placeholder='Např. 9074, 9268';content.append(field('Čísla vozů',value),e('small','Nahradí všechny vazby na vozy. Prázdná hodnota je odstraní.'));}
 else if(op.value==='description')content.append(field('Popis',desc),e('small','Prázdná hodnota popis odstraní.'));
 else if(op.value==='shift'){date.value='';part.replaceChildren(new Option('Bez přiřazení','none'));content.append(field('Datum směny',date),field('Výkon',part),e('small','Změna směny může aktualizovat automaticky odvozené vozy. Ruční vozy zůstanou zachovány.'));}
 else content.append(e('p',op.value==='auto_place'?'Obnoví místo podle GPS pouze při jednoznačném výsledku. Ostatní fotografie zůstanou beze změny.':op.value==='auto_vehicles'?'Nahradí ruční vozy automaticky odvozenými vozy.':'Obnoví vazbu na směnu podle času pořízení včetně automaticky odvozených vozů.'));
 }
 date.onchange=async()=>{const token=++seq;part.replaceChildren(new Option('Bez přiřazení','none'));if(!date.value){loading=false;save.disabled=false;return;}loading=true;save.disabled=true;try{const d=await api('photo_candidates',{date:date.value});if(token!==seq)return;if(!d.exists){status.textContent='Směna neexistuje.';return;}part.add(new Option('Celá směna','shift'));for(const x of d.parts)part.add(new Option(x.part_no+' · '+x.start_time.slice(0,5)+'–'+x.end_time.slice(0,5)+' · '+[x.front_vehicle,x.rear_vehicle].filter(Boolean).join(' + '),x.part_id));part.value='shift';status.textContent='';}catch(x){if(token===seq)status.textContent=x.message;}finally{if(token===seq){loading=false;save.disabled=part.options.length===1&&!!date.value;}}};
 op.onchange=refresh;form.append(field('Co upravit',op),content,status);dialog.append(top,form,footer);document.body.append(dialog);dialog.addEventListener('close',()=>dialog.remove());dialog.addEventListener('cancel',ev=>{if(busy)ev.preventDefault();});
 form.onsubmit=async ev=>{ev.preventDefault();if(busy||loading||save.disabled)return;const operation=op.value;const body={ids,operation,confirm:true};if(operation==='place')body.value=value.value;else if(operation==='description')body.value=desc.value;else if(operation==='vehicles')body.value=value.value.split(/[,+]/).map(s=>s.trim()).filter(Boolean);else if(operation==='shift'){body.mode=part.value==='none'?'none':part.value==='shift'?'shift':'part';body.shift_date=date.value;body.part_id=part.value;}if(!confirm('Použít zvolenou změnu na '+ids.length+' fotografií?'))return;
 busy=true;form.inert=true;save.disabled=true;close.disabled=true;
 try{const d=await api('photo_batch_edit',{},body);dialog.close();await reload('Upraveno: '+d.updated+(d.skipped.length?' · Beze změny: '+d.skipped.length:''));}catch(x){status.textContent=x.message;}finally{busy=false;form.inert=false;save.disabled=false;close.disabled=false;}
 };refresh();dialog.showModal();
}
function mount(root){
 const controls=e('div');controls.className='photo-library-controls';const filter=e('input');filter.type='search';filter.placeholder='Hledat název, datum, místo nebo popis';filter.setAttribute('aria-label','Hledat fotografie');filter.className='ui-control';
 const match=e('select');match.className='ui-control';match.setAttribute('aria-label','Filtr vazeb');for(const [v,t] of [['','Všechny fotografie'],['linked','Přiřazené ke směně'],['unlinked','Bez vazby na směnu'],['unknown_time','Bez času pořízení'],['manual','Ruční vazba na směnu']])match.add(new Option(t,v));const from=e('input'),to=e('input'),vehicle=e('input');from.type=to.type='date';vehicle.type='search';vehicle.placeholder='Ev. číslo vozu';vehicle.className='ui-control';controls.append(filter,match,field('Od',from),field('Do',to),vehicle);
 controls.classList.add('photo-library-filters');vehicle.setAttribute('aria-label','Evidenční číslo vozu');const reset=button('Vymazat filtry',()=>{filter.value=match.value=from.value=to.value=vehicle.value='';incomplete=false;incompleteToggle.setAttribute('aria-pressed','false');restart();});controls.append(reset);const status=e('p');status.setAttribute('role','status');const list=e('div');list.className='photo-library-grid';const pages=e('div');pages.className='photo-library-controls';const next=button('Načíst další fotografie',()=>loadMore()),info=e('span');pages.append(info,next);root.append(controls,status,list,pages);
 let page=0,total=0,serial=0,timer,rows=[],busy=false,feedLoading=false,feedFailed=false,selectMode=false,ascending=false,incomplete=false;const selected=new Set();const batch=e('div');batch.className='photo-library-controls photo-library-batch';const count=e('span');const all=button('Vybrat načtené',()=>{for(const p of rows){if(selected.size>=100)break;selected.add(String(p.id));}draw();});const clear=button('Zrušit výběr',()=>{selected.clear();draw();});const remove=button('Smazat vybrané',async()=>{if(!selected.size||busy||!confirm('Trvale smazat '+selected.size+' fotografií včetně originálů a všech vazeb?'))return;busy=true;root.inert=true;try{const d=await api('delete_photos',{}, {ids:[...selected],confirm:true});selected.clear();await load();if(d.cleanup_pending)status.textContent+=' · Úložiště vyžaduje dočištění.';}catch(x){status.textContent=x.message;}finally{busy=false;root.inert=false;}});remove.classList.add('is-danger');const recalc=button('Dopočítat místa',async()=>{if(!selected.size||busy)return;busy=true;root.inert=true;try{const d=await api('photo_locations_recalculate',{}, {ids:[...selected]});await load();status.textContent+=' · Místa přepočtena; návrhy ověřte v detailu.';}catch(x){status.textContent=x.message;}finally{busy=false;root.inert=false;}});const editBatch=button('Upravit vybrané',()=>{if(selected.size&&!busy)batchEdit([...selected],async message=>{await load();status.textContent+=' · '+message;});});batch.append(count,all,clear,editBatch,recalc,remove);root.insertBefore(batch,status);const toolbar=e('div');toolbar.className='photo-toolbar';const searchToggle=ico('search','Vyhledávání',()=>{filter.hidden=!filter.hidden;searchToggle.setAttribute('aria-expanded',String(!filter.hidden));if(!filter.hidden)filter.focus();});const filterToggle=ico('filter','Filtry',()=>{controls.hidden=!controls.hidden;filterToggle.setAttribute('aria-expanded',String(!controls.hidden));});const selectToggle=ico('select','Výběr fotografií',()=>{selectMode=!selectMode;if(!selectMode)selected.clear();selectToggle.setAttribute('aria-pressed',String(selectMode));draw();});const sortToggle=ico('sort','Změnit řazení',()=>{ascending=!ascending;sortToggle.setAttribute('aria-pressed',String(ascending));restart();});const incompleteToggle=ico('warning','Neúplné záznamy',()=>{incomplete=!incomplete;incompleteToggle.setAttribute('aria-pressed',String(incomplete));restart();});incompleteToggle.setAttribute('aria-pressed','false');toolbar.append(status,searchToggle,filterToggle,incompleteToggle,selectToggle,sortToggle);root.prepend(toolbar,filter);filter.hidden=true;controls.hidden=true;batch.hidden=true;searchToggle.setAttribute('aria-expanded','false');filterToggle.setAttribute('aria-expanded','false');
 function draw(start=0){
  if(start===0)list.replaceChildren();let month=start?(rows[start-1]?.taken_at?.slice(0,7)||'unknown'):null;
  for(const p of rows.slice(start)){
   const key=p.taken_at?.slice(0,7)||'unknown';
   if(key!==month){month=key;const heading=e('h3',key==='unknown'?'Bez data':new Date(key+'-01T12:00:00').toLocaleDateString('cs-CZ',{month:'long',year:'numeric'}));heading.className='photo-month';list.append(heading);}
   const id=String(p.id),wrapper=e('div');wrapper.className='photo-library-entry';wrapper.dataset.photoId=id;
   const check=e('input');check.type='checkbox';check.checked=selected.has(id);check.setAttribute('aria-label','Vybrat '+(p.original_name||id));
   check.onchange=()=>{if(check.checked){if(selected.size>=100){check.checked=false;return;}selected.add(id);}else selected.delete(id);wrapper.classList.toggle('is-selected',check.checked);tile.setAttribute('aria-pressed',String(check.checked));updateSelection();};
   wrapper.classList.toggle('is-selected',check.checked);
   let hold=null,origin=null,held=false;
   const tile=button('',()=>{if(held){held=false;return;}if(selectMode){check.checked=!check.checked;check.onchange();}else detail(id,load,rows);});
   tile.classList.add('photo-library-tile');tile.setAttribute('aria-label',[fmtTime(p.taken_at),assignment(p),p.stop_name].filter(Boolean).join(' · '));
   if(selectMode)tile.setAttribute('aria-pressed',String(check.checked));
   const frame=e('div');frame.className='photo-tile-frame';const image=thumb(p);image.draggable=false;frame.append(image);
   const meta=e('div');meta.className='photo-tile-meta';const performance=e('div');performance.className='photo-tile-performance';
   const parts=p.parts||[],codes=[...new Set(parts.map(x=>x.lines?x.lines+(x.order_no?'/'+x.order_no:''):x.order_no?'Poř. '+x.order_no:'Část '+x.part_no))];
   const cars=[...new Set(p.vehicles||[])];
   const glyphs={vehicle:'<rect x="6" y="3" width="12" height="16" rx="2"/><path d="M6 11h12M9 19l-2 3M15 19l2 3M9 15h.01M15 15h.01"/>',route:'<circle cx="5" cy="5" r="2"/><circle cx="19" cy="19" r="2"/><path d="M7 5h9a4 4 0 0 1 0 8H8a3 3 0 0 0 0 6h9"/>',calendar:'<rect x="3" y="5" width="18" height="16"/><path d="M16 3v4M8 3v4M3 11h18M8 15h2M14 15h2"/>',warning:'<path d="M12 3 2 21h20L12 3Z"/><path d="M12 9v5m0 3v.1"/>',pin:paths.pin};
   function glyph(name){const n=e('span');n.className='photo-meta-icon';n.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+glyphs[name]+'</svg>';return n;}
   function pair(name,value,primary=false){const n=e('div');n.className='photo-meta-pair';n.append(glyph(name),e(primary?'strong':'span',value));return n;}
   const missing=[];
   if(!Number(p.linked))missing.push('směna');if(!cars.length)missing.push('vůz');if(!p.taken_at)missing.push('čas pořízení');if(!String(p.stop_name??'').trim())missing.push('místo');
   if(missing.length){const warning=glyph('warning');warning.classList.add('photo-warning');const label='Chybí: '+missing.join(', ');warning.title=label;warning.setAttribute('role','img');warning.setAttribute('aria-label',label);frame.append(warning);tile.setAttribute('aria-label',tile.getAttribute('aria-label')+' · '+label);}
   function missingPair(name,label){const n=pair(name,label);n.classList.add('photo-missing');return n;}
   performance.append(cars.length?pair('vehicle',cars.join(' + '),true):missingPair('vehicle','Bez vozu'));
   performance.append(codes.length?pair('route',codes.join(', '),true):Number(p.linked)?pair('calendar','Směna',true):missingPair('route','Bez směny'));
   const date=p.taken_at?pair('calendar',fmtTime(p.taken_at).replace(/(\d{1,2}\. \d{1,2}\.) \d{4} · /,'$1 · ')):missingPair('calendar','Bez data');date.classList.add('photo-tile-date');
   const place=String(p.stop_name??'').trim()?pair('pin',p.stop_name):missingPair('pin','Bez místa');place.classList.add('photo-tile-place');meta.append(performance,date,place);
   tile.append(frame,meta);
   const cancelHold=()=>{clearTimeout(hold);hold=null;origin=null;};
   tile.addEventListener('pointerdown',ev=>{held=false;if(ev.pointerType!=='touch'||selectMode||ev.button!==0)return;origin={x:ev.clientX,y:ev.clientY};hold=setTimeout(()=>{hold=null;origin=null;held=true;selectMode=true;selected.add(id);selectToggle.setAttribute('aria-pressed','true');for(const entry of list.querySelectorAll('.photo-library-entry')){const c=entry.querySelector('input');c.hidden=false;entry.querySelector('button').setAttribute('aria-pressed',String(c.checked));}check.checked=true;check.onchange();},500);});
   tile.addEventListener('pointermove',ev=>{if(origin&&Math.hypot(ev.clientX-origin.x,ev.clientY-origin.y)>10)cancelHold();});
   for(const event of ['pointerup','pointercancel','pointerleave','lostpointercapture'])tile.addEventListener(event,cancelHold);
   tile.addEventListener('contextmenu',ev=>{if(held||hold!==null)ev.preventDefault();});
   check.hidden=!selectMode;wrapper.append(check,tile);list.append(wrapper);
  }
  updateSelection();
 }
 function updateSelection(){batch.hidden=!selectMode;count.textContent='Vybráno '+selected.size+' / 100';clear.disabled=remove.disabled=recalc.disabled=editBatch.disabled=!selected.size;all.disabled=!rows.length||selected.size>=100;}
 function nextDay(s){const d=new Date(s+'T00:00:00Z');d.setUTCDate(d.getUTCDate()+1);return d.toISOString().slice(0,10)+' 00:00:00';}
 const observer=typeof IntersectionObserver==='function'?new IntersectionObserver(entries=>{if(entries.some(x=>x.isIntersecting)&&!feedFailed)loadMore();},{rootMargin:'500px'}):null;
 function feedState(){status.textContent=total?total+' fotografií':'Žádné fotografie';info.textContent=rows.length+' / '+total;next.hidden=rows.length>=total&&!feedFailed;next.disabled=feedLoading;next.textContent=feedFailed?'Zkusit znovu':'Načíst další fotografie';pages.hidden=!rows.length&&!feedFailed;observer?.unobserve(next);if(!feedLoading&&!feedFailed&&!next.hidden)observer?.observe(next);}
 function fetchPage(n){return api('photo_library',{page:n,limit:48,sort:ascending?'old':'new',q:filter.value.trim(),match:match.value,incomplete:incomplete?'1':'0',vehicle:vehicle.value.trim(),from:from.value?from.value+' 00:00:00':'',to:to.value?nextDay(to.value):''});}
 function anchor(){const item=[...list.querySelectorAll('[data-photo-id]')].find(x=>x.getBoundingClientRect().bottom>0);return item?{id:item.dataset.photoId,top:item.getBoundingClientRect().top}:null;}
 function restoreAnchor(a){if(!a)return;const item=[...list.querySelectorAll('[data-photo-id]')].find(x=>x.dataset.photoId===a.id);if(item)window.scrollBy(0,item.getBoundingClientRect().top-a.top);}
 async function load(){const token=++serial,depth=Math.max(1,page),a=anchor();feedLoading=true;feedFailed=false;observer?.unobserve(next);status.textContent='Načítám fotografie…';next.disabled=true;list.inert=true;
  try{const fresh=[];let n=1,newTotal=0;for(;n<=depth;n++){const d=await fetchPage(n);if(token!==serial)return;newTotal=d.total??d.photos.length;fresh.push(...d.photos);if(n*48>=newTotal||!d.photos.length){n++;break;}}
   page=n-1;total=newTotal;rows=fresh;draw();restoreAnchor(a);
  }catch(x){if(token===serial){feedFailed=true;status.textContent=x.message;}}
  finally{if(token===serial){feedLoading=false;list.inert=false;if(!feedFailed)feedState();else{pages.hidden=false;next.hidden=false;next.disabled=false;next.textContent='Zkusit znovu';}}}
 }
 async function loadMore(){if(feedLoading||busy)return;if(feedFailed){await load();return;}if(rows.length>=total||!page)return;const token=serial;feedLoading=true;next.disabled=true;observer?.unobserve(next);
  try{const d=await fetchPage(page+1);if(token!==serial)return;total=d.total??total;page++;const seen=new Set(rows.map(p=>String(p.id))),start=rows.length;rows.push(...d.photos.filter(p=>!seen.has(String(p.id))));draw(start);if(!d.photos.length||rows.length===start){feedFailed=true;status.textContent='Seznam se změnil. Obnovte fotografie.';}}
  catch(x){if(token===serial){feedFailed=true;status.textContent=x.message;}}
  finally{if(token===serial){feedLoading=false;if(!feedFailed)feedState();else{pages.hidden=false;next.hidden=false;next.disabled=false;next.textContent='Zkusit znovu';}}}
 }
 function restart(debounce=false){clearTimeout(timer);serial++;feedLoading=false;feedFailed=false;observer?.unobserve(next);page=0;total=0;rows=[];selected.clear();draw();pages.hidden=true;list.inert=false;if(debounce)timer=setTimeout(load,250);else load();}
 filter.oninput=vehicle.oninput=()=>restart(true);match.onchange=from.onchange=to.onchange=()=>restart();load();return {reload:load,openPhoto:(id,onSave,onClose)=>detail(id,onSave||load,[],onClose)};
}
window.TramStatsShiftPhotos={mount};
})();