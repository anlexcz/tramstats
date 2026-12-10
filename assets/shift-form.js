(()=>{'use strict';
const form=document.querySelector('#whole-shift-form'),title=document.querySelector('#editor-title'),back=document.querySelector('#editor-back');
let toastTimer,toastExit;
function notify(message,kind='error'){
 const host=document.querySelector('#editor-toast');if(!host)return;
 clearTimeout(toastTimer);clearTimeout(toastExit);host.replaceChildren();host.dataset.kind=kind;host.hidden=false;host.classList.remove('is-leaving','is-entering');
 const symbol=document.createElement('span');symbol.className='shift-toast-symbol';symbol.setAttribute('aria-hidden','true');symbol.textContent=kind==='success'?'✓':kind==='warning'?'!':'×';
 const content=document.createElement('div');content.className='shift-toast-content';content.setAttribute('role',kind==='error'?'alert':'status');
 const heading=document.createElement('strong');heading.textContent=kind==='success'?'Směna uložena':kind==='warning'?'Uloženo s upozorněním':'Chyba';
 const messageNode=document.createElement('span');messageNode.textContent=message;content.append(heading,messageNode);
 function closeToast(){clearTimeout(toastTimer);if(host.classList.contains('is-leaving'))return;host.classList.remove('is-entering');host.classList.add('is-leaving');toastExit=setTimeout(()=>{host.hidden=true;host.classList.remove('is-leaving');},200);}
 const close=document.createElement('button');close.type='button';close.className='ui-control shift-toast-close';close.textContent='×';close.setAttribute('aria-label','Zavřít oznámení');close.onclick=closeToast;
 host.append(symbol,content,close);
 if(kind==='success'){const progress=document.createElement('div');progress.className='shift-toast-progress';progress.setAttribute('aria-hidden','true');progress.append(document.createElement('span'));host.append(progress);toastTimer=setTimeout(closeToast,5000);}
 // Restart entry animation even when a previous toast was still visible.
 void host.offsetWidth;host.classList.add('is-entering');
}
function reportError(message){notify(message,'error');}
function revealInvalid(control){
 const detail=control.closest('details');if(detail)detail.open=true;
 control.setAttribute('aria-invalid','true');control.scrollIntoView({block:'nearest'});control.focus({preventScroll:true});
}
let invalidBatch=false;
form.addEventListener('invalid',ev=>{ev.preventDefault();const control=ev.target;control.setAttribute('aria-invalid','true');const detail=control.closest('details');if(detail)detail.open=true;if(invalidBatch)return;invalidBatch=true;queueMicrotask(()=>{invalidBatch=false;revealInvalid(control);const label=control.closest('label');const name=label?.firstChild?.textContent?.trim()||'Pole';notify(name+': '+(control.validationMessage||'Neplatná hodnota.'),'error');});},true);
form.addEventListener('input',ev=>{const control=ev.target;if(control.matches('input,select,textarea'))queueMicrotask(()=>{if(control.validity.valid)control.removeAttribute('aria-invalid');else control.setAttribute('aria-invalid','true');});});

const e=(tag,t)=>{const n=document.createElement(tag);if(t!=null)n.textContent=t;return n;};
const btn=(text,fn)=>{const n=e('button',text);n.type='button';n.className='ui-control';n.onclick=fn;return n;};
const partIcons={"camera":"<rect x=\"3\" y=\"6\" width=\"18\" height=\"15\" rx=\"1\"/><path d=\"M8 6l2-3h4l2 3\"/><circle cx=\"12\" cy=\"13\" r=\"3\"/>","tag":"<path d=\"M3 3h8l10 10-8 8L3 11z\"/><circle cx=\"8\" cy=\"8\" r=\"1\"/>","up":"<path d=\"M12 19V5m-6 6 6-6 6 6\"/>","down":"<path d=\"M12 5v14m-6-6 6 6 6-6\"/>","copy":"<rect x=\"8\" y=\"8\" width=\"12\" height=\"12\" rx=\"1\"/><path d=\"M16 8V4H4v12h4\"/>","trash":"<path d=\"M3 6h18M9 6V3h6v3m-9 0 1 15h10l1-15M10 10v7m4-7v7\"/>","split":"<path d=\"M3 12h18M12 3v6m0 6v6\"/>"};
function iconButton(name,label,fn,count=null){const b=btn('',fn);b.classList.add('shift-icon-button');b.title=label;b.setAttribute('aria-label',label);const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('width','16');svg.setAttribute('height','16');svg.setAttribute('fill','none');svg.setAttribute('stroke','currentColor');svg.setAttribute('stroke-width','1.6');svg.setAttribute('stroke-linecap','round');svg.setAttribute('stroke-linejoin','round');svg.setAttribute('aria-hidden','true');svg.innerHTML=partIcons[name];b.append(svg);if(count!==null)b.append(e('span',String(count)));return b;}
const section=t=>{const n=e('section');n.className='data-panel shift-form-section';n.append(e('h2',t));return n;};
const grid=()=>{const n=e('div');n.className='ts-form';return n;};
const actions=()=>{const n=e('div');n.className='shift-form-actions';return n;};
let dict={},snapshot=null,model=null,date='',dirty=false,busy=false,ssAuto=false;
const path=location.pathname.match(/\/smena\/(\d{8})\/upravit\/?$/);
const iso=raw=>raw.slice(0,4)+'-'+raw.slice(4,6)+'-'+raw.slice(6,8);
const detailURL=d=>'smena/'+d.replaceAll('-','')+'/';
function canGoBack(){
 if(history.length<2||!document.referrer)return false;
 try{const previous=new URL(document.referrer),root=new URL(document.baseURI);
 return previous.origin===location.origin&&previous.pathname.startsWith(root.pathname)&&previous.pathname!==location.pathname&&!previous.pathname.includes('/login/');
 }catch{return false;}
}
back.addEventListener('click',ev=>{
 if(ev.button!==0||ev.ctrlKey||ev.metaKey||ev.shiftKey||ev.altKey)return;
 if(busy){ev.preventDefault();return;}
 if(canGoBack()){ev.preventDefault();history.back();}
});
function updateBack(fallback,label){
 back.href=fallback;
 const text=canGoBack()?'Zpět na předchozí stránku':label;
 back.setAttribute('aria-label',text);back.title=text;
}
updateBack('smeny/','Zpět na směny');
async function api(q,body){const r=await fetch('api/?'+q,body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{cache:'no-store'});const d=await r.json();if(!r.ok||!d.ok)throw Error(d.error??'HTTP '+r.status);return d;}
const shortTime=v=>String(v??'').replace(/^(\d{2}:\d{2}):00$/,'$1');
const kmText=v=>v==null||v===''?'—':new Intl.NumberFormat('cs-CZ',{maximumFractionDigits:3}).format(Number(String(v).replace(',','.')));
const workCodes=['R','O','CD','N','Š'];
const isNonwork=code=>!!code&&!workCodes.includes(code)&&dict.shift_types.some(t=>t.code===code&&/volno|dovolen|neschopnost|překážk/i.test(t.name));
function shiftChoices(select,choices,planned=false){
 const workCodes=planned?['R','O','CD','N','Š','MD']:['R','O','CD','N','Š'];
 const groups=[['Pracovní směny',choices.filter(t=>workCodes.includes(t.code)).sort((a,b)=>workCodes.indexOf(a.code)-workCodes.indexOf(b.code))],['Volno a dovolená',choices.filter(t=>/volno|dovolen/i.test(t.name)&&!/nemoc/i.test(t.name)&&!workCodes.includes(t.code))],['Nemoc a překážky v práci',choices.filter(t=>/nemoc|neschopnost|překážk/i.test(t.name)&&!workCodes.includes(t.code))]];
 const used=new Set();for(const [name,rows] of groups){const group=e('optgroup');group.label=name;for(const t of rows){if(used.has(t.code))continue;used.add(t.code);group.append(new Option(t.name||t.code,t.code));}if(group.children.length)select.append(group);}
 const other=choices.filter(t=>!used.has(t.code));if(other.length){const group=e('optgroup');group.label='Ostatní';for(const t of other)group.append(new Option(t.name||t.code,t.code));select.append(group);}
}
function classify(parts){
 const sec=v=>{const m=String(v??'').match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/);return m&&+m[1]<24&&+m[2]<60&&+(m[3]||0)<60?+m[1]*3600+ +m[2]*60+ +(m[3]||0):null;};
 if(!parts.length)return null;
 let day=0,prev=null,blocks=[];
 for(let i=0;i<parts.length;i++){
  const p=parts[i],s=sec(p.start_time),z=sec(p.end_time);if(s===null||z===null)return null;
  if(prev!==null&&s<prev)day++;prev=s;
  const a=s+day*86400,b=z+day*86400+(z<s?86400:0);
  const last=blocks.at(-1);if(last&&a<last.end)return null;
  if(last&&a-last.end<7200){last.end=b;}else blocks.push({start:a,end:b,index:i});
 }
 if(blocks.length===2)return {code:'Š',split:blocks[1].index};
 if(blocks.length!==1)return null;
 const {start,end}=blocks[0],length=end-start,mid=(start+end)/2;
 if(end>=28*3600)return {code:'N',split:null};
 if(length>=12*3600)return {code:'CD',split:null};
 // Between 10 and 12 hours, CD tolerance grows by half the excess over 10 hours.
 if(length>10*3600&&Math.abs(mid-(14*3600+15*60))<=(length-10*3600)/2)return {code:'CD',split:null};
 return {code:start<10.5*3600&&mid<14*3600?'R':'O',split:null};
}
function syncSS(){
 if(!model||!ssAuto)return;
 const result=classify(model.parts);if(!result&&model.parts.some(p=>!p.start_time||!p.end_time))return;model.shift.shift_type=result?.code??'';model.shift.split_seq=result?.split??null;
 const select=document.querySelector('[data-field="shift_type"] select[data-actual]');
 if(select)select.value=model.shift.shift_type;
 const control=document.querySelector('#ss-auto');if(control){control.setAttribute('aria-pressed',String(ssAuto));control.title=result?'Automatické určování SS je aktivní':'SS nelze automaticky určit – vyberte ručně';}
}
function mark(){dirty=true;updateDirty();updateTotal();}
let refreshCourses=null,refreshBreaks=null;
function updateDirty(){const node=document.querySelector('#editor-dirty');if(node)node.hidden=!dirty;}
function classifyAndLayout(){if(ssAuto)syncSS();queueMicrotask(()=>{refreshPartLayout();refreshBreaks?.();});}
function splitIndex(){const n=Number(model.shift.split_seq);return model.shift.shift_type==='Š'&&Number.isInteger(n)&&n>0&&n<model.parts.length?n:null;}
let partLayout=null;
function refreshPartLayout(){if(partLayout)partLayout();}
function field(parent,obj,key,label,opts={}){
 const l=e('label',label),n=e(opts.choices?'select':opts.area?'textarea':'input');n.className='ui-control';l.dataset.field=key;
 if(opts.choices){n.add(new Option('—',''));if(opts.groupShifts)shiftChoices(n,opts.choices,opts.planned);else for(const r of opts.choices){const id=String(r.code??r.id);n.add(new Option(r.name||id,id));}if(obj[key]!=null&&!Array.from(n.options).some(o=>o.value===String(obj[key])))n.add(new Option(String(obj[key]),String(obj[key])));}
 else if(!opts.area){n.type=opts.type||'text';if(opts.decimal)n.inputMode='decimal';}
 if(key==='front_vehicle'||key==='rear_vehicle'){const id='vehicle-options';if(!document.getElementById(id)){const list=e('datalist');list.id=id;for(const v of dict.vehicles){const o=e('option');o.value=v.id;o.label=v.type;list.append(o);}document.body.append(list);}n.setAttribute('list',id);}
 n.value=opts.time?shortTime(obj[key]):obj[key]??'';n.required=!!opts.required;
 if(opts.time){n.inputMode='numeric';n.placeholder='HH:MM';n.pattern='(?:[01]?[0-9]|2[0-3]):[0-5][0-9](?::[0-5][0-9])?|[0-9]{3,4}|(?:[01]?[0-9]|2[0-3])[.][0-5][0-9]';n.addEventListener('blur',()=>{let v=n.value.trim().replace('.',':');if(/^\d{3,4}$/.test(v))v=v.slice(0,-2)+':'+v.slice(-2);if(/^\d:\d{2}$/.test(v))v='0'+v;n.value=v;obj[key]=v;n.setCustomValidity(v&&!/^(?:[01]?[0-9]|2[0-3]):[0-5][0-9](?::[0-5][0-9])?$/.test(v)?'Zadejte platný čas ve formátu HH:MM.':'');if(n.validity.valid)n.removeAttribute('aria-invalid');else n.setAttribute('aria-invalid','true');opts.change?.();if(opts.partTime)classifyAndLayout();});}
 n.addEventListener('input',()=>{if(opts.time)n.setCustomValidity('');obj[key]=n.value;mark();opts.change?.();});l.append(n);parent.append(l);return n;
}
const partFields=[['order_no','Pořadí'],['course','Kurz'],['start_time','Od'],['end_time','Do']];
const freshPart=()=>({source_part_no:null,lines:[],tags:[],photos:[],start_day_offset:0,open:true});
const freshBP=()=>({start_day_offset:0,open:true});
function intervalFields(g,p){field(g,p,'start_time','Od',{time:true,required:true});field(g,p,'end_time','Do',{time:true,required:true});}
function kmExpression(p){
 if(p.km==null)return '';
 if(p.lines.length>1&&p.lines.every(l=>l.km!=null)&&p.lines.reduce((a,l)=>a+Math.round(Number(l.km)*1000),0)===Math.round(Number(p.km)*1000))return p.lines.map(l=>String(l.km).replace('.',',')).join('+');
 return String(p.km).replace('.',',');
}
function parseKm(raw,count){
 const terms=raw.trim()===''?['0']:raw.split('+').map(x=>x.trim());
 if(terms.length>500||terms.some(x=>!/^\d{1,7}(?:[,.]\d{1,3})?$/.test(x)))throw Error('Zadejte nezáporná čísla, nejvýše tři desetinná místa, oddělená +.');
 const values=terms.map(x=>Math.round(Number(x.replace(',','.'))*1000)),total=values.reduce((a,b)=>a+b,0);
 if(total>9999999999)throw Error('Kilometry mimo rozsah.');
 if(count>1&&values.length!==1&&values.length!==count)throw Error('Počet složek km neodpovídá počtu linek.');
 const split=count===0?[]:count===1?[total]:total===0?Array(count).fill(0):values.length===count?values:Array(count).fill(null);
 return {total:(total/1000).toFixed(3),split:split.map(v=>v==null?null:(v/1000).toFixed(3))};
}
function mergedCourses(parts,courses){const out=new Map();for(const c of courses){const code=String(c.course??'').trim();if(code)out.set(code,{course:code,is_snack:Number(c.is_snack)===1?'1':'0'});}for(const p of parts){const code=String(p.course??'').trim();if(code&&!out.has(code))out.set(code,{course:code,is_snack:'0'});}return [...out.values()];}
function durationText(seconds){const m=Math.floor(seconds/60);return Math.floor(m/60)+':'+String(m%60).padStart(2,'0');}
function intervalRanges(rows){let day=0,prev=null;const out=[];for(const r of rows){const sec=t=>{const m=String(t??'').match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/);return m&&+m[1]<24&&+m[2]<60&&+(m[3]||0)<60?+m[1]*3600+ +m[2]*60+ +(m[3]||0):null;};const s=sec(r.start_time),z=sec(r.end_time);if(s===null||z===null)return null;if(prev!==null&&s<prev)day++;prev=s;out.push([s+day*86400,z+day*86400+(z<s?86400:0)]);}return out;}
function updateTotal(){const n=document.querySelector('#editor-total');if(!n||!model)return;let sum=0,known=0;for(const p of model.parts){const v=String(p.km??'').trim().replace(',','.');if(/^\d+(?:\.\d{1,3})?$/.test(v)){sum+=Math.round(Number(v)*1000);known++;}}
 const ranges=intervalRanges(model.parts),bp=intervalRanges(model.breaks),split=splitIndex();const span=r=>r.length?Math.max(...r.map(x=>x[1]))-Math.min(...r.map(x=>x[0])):0;const dur=ranges?(split!==null?span(ranges.slice(0,split))+span(ranges.slice(split)):span(ranges)):null;
 n.textContent=model.parts.length+' částí · '+(dur===null?'—':durationText(dur))+' h · '+model.breaks.length+' BP'+(bp?' ('+durationText(bp.reduce((a,r)=>a+r[1]-r[0],0))+')':'')+' · '+(known?kmText(sum/1000)+' km':model.parts.length?'km neznámé':'0 km')+(known<model.parts.length&&known?' (neúplné)':'');}

function photoControls(links,change,vehicles=[]){
 const box=e('div');box.className='shift-form-actions';
 for(const l of links){const p=window.TramStatsShiftPhotos.lookup(l.photo_id);if(p)box.append(window.TramStatsShiftPhotos.thumb(p));}
 box.append(btn('Fotografie ('+links.length+')',()=>window.TramStatsShiftPhotos.picker(date,links,newLinks=>{change(newLinks);mark();redraw();},vehicles,(ids,vs)=>{for(const photo_id of ids)for(const vehicle_id of vs)if(!model.vehicle_photo_links.some(v=>v.photo_id===photo_id&&v.vehicle_id===vehicle_id))model.vehicle_photo_links.push({photo_id,vehicle_id});mark();})));
 return box;
}
window.addEventListener('resize',()=>{document.querySelectorAll('.shift-tags-popover:popover-open,.shift-mobile-actions-popover:popover-open').forEach(p=>p.hidePopover());});window.addEventListener('scroll',ev=>{if(ev.target instanceof Element&&ev.target.closest('.shift-tags-popover'))return;document.querySelectorAll('.shift-tags-popover:popover-open,.shift-mobile-actions-popover:popover-open').forEach(p=>p.hidePopover());},true);
function redraw(){partLayout=null;refreshCourses=null;refreshBreaks=null;form.replaceChildren();if(!model)return; if(ssAuto)syncSS();
 const h=section('Základní údaje'),g=grid();h.classList.add('shift-basic-section');h.querySelector('h2').classList.add('shift-visually-hidden');g.classList.add('shift-header-fields');h.append(g);
 const planDraft={shift_type:model.plan?.shift_type??snapshot.roster_code??''};
 const planChoices=[...dict.shift_types.filter(t=>t.code!=='MD'),{code:'MD',name:'Manipulační den'}];
 const planInput=field(g,planDraft,'shift_type','Plánovaná směna',{choices:planChoices,groupShifts:true,planned:true});planInput.parentElement.dataset.field='ps';
 planInput.title=model.plan?'Uložený plán':snapshot.roster_code?'Podle turnusu':'Turnus není dostupný';
 planInput.addEventListener('change',()=>{model.plan={...(model.plan??{status:'planned'}),shift_type:planInput.value||null};planInput.title='Ruční výběr';mark();});
 const actual=field(g,model.shift,'shift_type','Skutečná směna',{choices:dict.shift_types,groupShifts:true,required:true,change:()=>{}});
 actual.dataset.actual='1';
 // The generic field handler marks the form before custom listeners; switch mode first.
 actual.addEventListener('input',()=>{ssAuto=false;model.shift.shift_type=actual.value;if(actual.value!=='Š')model.shift.split_seq=null;const auto=document.querySelector('#ss-auto');if(auto){auto.setAttribute('aria-pressed','false');auto.title='Automaticky určit SS';}dirty=true;updateDirty();},true);
 actual.addEventListener('change',()=>{if(model.shift.shift_type==='Š'&&!splitIndex()){const c=classify(model.parts);if(c?.code==='Š')model.shift.split_seq=c.split;}redraw();});
 const actualLabel=actual.parentElement;const inline=e('span');inline.className='shift-ss-inline';actualLabel.append(inline);inline.append(actual);
 const auto=btn('↻',()=>{ssAuto=true;syncSS();mark();redraw();});auto.id='ss-auto';auto.classList.add('shift-ss-auto');auto.setAttribute('aria-label','Automaticky určit skutečnou směnu');auto.setAttribute('aria-pressed',String(ssAuto));auto.title='Automaticky určit SS';inline.append(auto);
 const nonwork=isNonwork(model.shift.shift_type);const hasData=!!(model.parts.length||model.breaks.length||model.courses.length||model.photos.length||model.vehicle_photo_links.length);if(!nonwork||model.shift.depot)field(g,model.shift,'depot','Vozovna',{choices:dict.depots});else g.classList.add('shift-header-no-depot');const headerNote=field(g,model.shift,'note','Poznámka',{area:true});headerNote.rows=1;const fitHeader=()=>{headerNote.style.height='auto';headerNote.style.height=Math.max(32,headerNote.scrollHeight)+'px';};headerNote.addEventListener('input',fitHeader);requestAnimationFrame(fitHeader);form.append(h);
 if(nonwork&&hasData){const warning=e('p','Tato směna je označena jako nepracovní, ale obsahuje evidované výkony, BP, kurzy nebo fotografie. Údaje zůstávají zachovány.');warning.className='shift-editor-warning';form.append(warning);}
 syncSS();
 const ps=section('Části směny');ps.classList.add('shift-form-parts');const cards=[];
 model.parts.forEach((p,i)=>{
 const card=e('div');card.className='shift-part-card';const box=e('details');box.open=!!p.open;box.ontoggle=()=>{p.open=box.open;};const summary=e('summary');const refresh=()=>{summary.replaceChildren();const codes=p.lines.map(l=>l.line).filter(Boolean).join('+');for(const [name,value] of [['number',String(i+1)],['performance',(codes==='Z'?'Záloha':codes||'—')+(p.order_no?'/'+p.order_no:'')],['time',(shortTime(p.start_time)||'—')+'–'+(shortTime(p.end_time)||'—')],['vehicle',[p.front_vehicle,p.rear_vehicle].filter(Boolean).join(' + ')],['km',codes==='Z'&&p.km!=null&&Number(p.km)===0?'':kmText(p.km)+' km']]){const n=e('span',value);n.className='shift-summary-'+name;summary.append(n);}};refresh();box.append(summary);
 const pg=grid();pg.classList.add('shift-part-fields');
 const lineDraft={value:p.line_draft??p.lines.map(l=>l.line).join('+')};const lineInput=field(pg,lineDraft,'value','Linka');lineInput.parentElement.dataset.field='line';lineInput.placeholder='17+62';
 const updateLines=()=>{p.line_draft=lineInput.value;const raw=lineInput.value.trim();const codes=raw?raw.split('+').map(x=>x.trim()):[];const invalid=codes.some(c=>!dict.lines.some(l=>String(l.code)===c))||new Set(codes).size!==codes.length;lineInput.setCustomValidity(invalid?'Neplatný kód linky.':'');if(invalid)return;if(codes.join('+')!==p.lines.map(l=>l.line).join('+')){if(!Object.hasOwn(p,'km_expression'))p.km_expression=kmExpression(p);p.lines=codes.map(line=>({line,km:null}));}updateKm();refresh();mark();};
 lineInput.addEventListener('input',updateLines);

 for(const [k,l] of partFields.slice(0,2)){const input=field(pg,p,k,l,{change:refresh});if(k==='course')input.addEventListener('change',()=>refreshCourses?.());}
 const vehicleDraft={value:[p.front_vehicle,p.rear_vehicle].filter(Boolean).join('+')};const vehicleInput=field(pg,vehicleDraft,'value','Číslo vozu');vehicleInput.parentElement.dataset.field='consist';vehicleInput.placeholder='';
 const type=e('span',p.vehicle_type?' · '+p.vehicle_type:'');type.className='shift-inline-type';vehicleInput.parentElement.insertBefore(type,vehicleInput);
 vehicleInput.addEventListener('input',()=>{const raw=vehicleInput.value.trim();const ids=raw?raw.split('+').map(x=>x.trim()):[];const vs=ids.map(id=>dict.vehicles.find(v=>String(v.id)===id));const valid=ids.length<=2&&new Set(ids).size===ids.length&&vs.every(Boolean);const families=[...new Set(vs.filter(Boolean).map(v=>v.family||v.type))];vehicleInput.setCustomValidity(!valid?'Neznámé nebo neplatné evidenční číslo.':families.length>1?'Vozy mají rozdílné typy.':'');if(!valid||families.length>1){type.textContent='';return;}p.front_vehicle=ids[0]??null;p.rear_vehicle=ids[1]??null;p.vehicle_type=families[0]??null;type.textContent=p.vehicle_type?' · '+p.vehicle_type:'';refresh();mark();});
 for(const [k,l] of partFields.slice(2))field(pg,p,k,l,{time:k.endsWith('_time'),decimal:k==='km',required:k.endsWith('_time'),partTime:true,change:refresh});const kmDraft={value:p.km_expression??kmExpression(p)};const kmInput=field(pg,kmDraft,'value','Kilometry',{decimal:true});kmInput.parentElement.dataset.field='km';kmInput.placeholder='0 nebo 80,763+41,376';const note=field(pg,p,'note','Poznámka',{area:true});note.rows=1;const fitNote=()=>{note.style.height='auto';note.style.height=Math.max(32,note.scrollHeight)+'px';};note.addEventListener('input',fitNote);box.addEventListener('toggle',()=>{if(box.open)fitNote();});box.append(pg);if(box.open)requestAnimationFrame(fitNote);
 const kmHint=e('small');kmHint.className='shift-km-hint';kmInput.parentElement.append(kmHint);
 function updateKm(){
  try{const parsed=parseKm(kmInput.value,p.lines.length);kmInput.setCustomValidity('');if(Object.hasOwn(p,'km_expression')){p.km=parsed.total;p.lines.forEach((l,i)=>l.km=parsed.split[i]);}
   kmHint.textContent=kmInput.value.trim()===''&&!Object.hasOwn(p,'km_expression')&&p.source_part_no!=null&&p.km==null?'Historické km neznámé – beze změny zůstanou zachovány.':kmText(parsed.total)+' km'+(p.lines.length>1?(parsed.split.every(v=>v!==null)?' · '+p.lines.map((l,i)=>l.line+': '+kmText(parsed.split[i])+' km').join(' · '):' · rozpad neznámý'):'');
  kmHint.hidden=p.lines.length<=1&&kmInput.value.trim()!==''&&!kmInput.value.includes('+')&&p.km!=null; if(p.lines.length<=1&&kmInput.value.trim()===''&&p.km!=null)kmHint.hidden=true;
  }catch(x){kmInput.setCustomValidity(x.message);kmHint.textContent=x.message;kmHint.hidden=false;}
  refresh();mark();
 }
 kmInput.addEventListener('input',()=>{p.km_expression=kmInput.value;updateKm();});
 if(p.source_part_no==null&&!Object.hasOwn(p,'km_expression'))p.km_expression=kmInput.value;
 const wasDirty=dirty;updateKm();dirty=wasDirty;updateDirty();
 const toolbar=e('div');toolbar.className='shift-part-toolbar';
 const photos=iconButton('camera','Fotografie části',()=>window.TramStatsShiftPhotos.picker(date,p.photos,links=>{p.photos=links;mark();redraw();},[p.front_vehicle,p.rear_vehicle].filter(Boolean),(ids,vs)=>{for(const photo_id of ids)for(const vehicle_id of vs)if(!model.vehicle_photo_links.some(v=>v.photo_id===photo_id&&v.vehicle_id===vehicle_id))model.vehicle_photo_links.push({photo_id,vehicle_id});mark();}),p.photos.length);
 const tags=e('div');tags.className='shift-tags-anchor';const tagList=e('div');tagList.className='shift-tag-options shift-tags-popover';tagList.setAttribute('popover','auto');tagList.setAttribute('role','group');tagList.setAttribute('aria-label','Provozní štítky');
 const selected=e('span');selected.className='shift-selected-tags';
 const tagButton=iconButton('tag','Vybrat provozní štítky',()=>{if(tagList.matches(':popover-open')){tagList.hidePopover();return;}tagList.showPopover();positionTags();},p.tags.length);
 tagButton.setAttribute('aria-expanded','false');tagButton.setAttribute('aria-controls','part-tags-'+i);tagList.id='part-tags-'+i;
 function positionTags(){if(!tagList.matches(':popover-open'))return;const r=tagButton.getBoundingClientRect(),w=tagList.offsetWidth,h=tagList.offsetHeight;tagList.style.left=Math.max(8,Math.min(r.left,window.innerWidth-w-8))+'px';tagList.style.top=Math.max(8,r.bottom+h+8<=window.innerHeight?r.bottom+4:r.top-h-4)+'px';}
 tagList.addEventListener('toggle',()=>{const open=tagList.matches(':popover-open');tagButton.setAttribute('aria-expanded',String(open));if(open)positionTags();else if(tagList.contains(document.activeElement))tagButton.focus();});
 function refreshTags(){selected.replaceChildren();tagButton.querySelector('span').textContent=String(p.tags.length);for(const t of dict.tags.filter(t=>p.tags.some(x=>String(x.tag_id)===String(t.id)))){const chip=e('span',t.name);chip.className='shift-selected-tag';selected.append(chip);}}
 for(const t of dict.tags){const label=e('label'),check=e('input');check.type='checkbox';check.checked=p.tags.some(x=>String(x.tag_id)===String(t.id));check.onchange=()=>{p.tags=p.tags.filter(x=>String(x.tag_id)!==String(t.id));if(check.checked)p.tags.push({tag_id:t.id});refreshTags();mark();};label.append(check,e('span',t.name));tagList.append(label);}
 tags.append(tagButton,tagList);refreshTags();toolbar.append(photos,tags);
 const noteLabel=note.parentElement;const noteRow=e('div');noteRow.className='shift-note-row';pg.insertBefore(noteRow,noteLabel);noteRow.append(noteLabel,toolbar);noteRow.append(selected);
 if(p.photos.length){const previews=e('div');previews.className='shift-part-previews';for(const l of p.photos){const photo=window.TramStatsShiftPhotos.lookup(l.photo_id);if(photo)previews.append(window.TramStatsShiftPhotos.thumb(photo));}if(previews.childNodes.length)box.append(previews);}
 const a=e('div');a.className='shift-part-actions';const move=delta=>{const j=i+delta;[model.parts[i],model.parts[j]]=[model.parts[j],model.parts[i]];mark();redraw();};const up=iconButton('up','Posunout část nahoru',()=>move(-1)),down=iconButton('down','Posunout část dolů',()=>move(1));up.disabled=i===0;down.disabled=i===model.parts.length-1;a.append(up,down,iconButton('copy','Duplikovat část',()=>{const copy={...p,source_part_no:null,km_expression:'',tags:[],photos:[],start_time:'',end_time:'',km:null,note:null,lines:p.lines.map(l=>({line:l.line,km:null})),open:true};const split=splitIndex();model.parts.splice(i+1,0,copy);if(!ssAuto&&split!==null&&i<split)model.shift.split_seq=split+1;mark();redraw();}));
 const splitButton=iconButton('split','Rozdělit šejdr za touto částí',()=>{ssAuto=false;model.shift.shift_type='Š';model.shift.split_seq=i+1;mark();redraw();});splitButton.classList.add('shift-split-control');a.append(splitButton);
 a.append(iconButton('trash','Odstranit část',()=>{if(!confirm('Odstranit část směny?'))return;const split=splitIndex();model.parts.splice(i,1);if(split!==null&&i<split)model.shift.split_seq=split-1;if(Number(model.shift.split_seq)>=model.parts.length||Number(model.shift.split_seq)<=0)model.shift.split_seq=null;mark();redraw();}));
 const mobileMenu=btn('⋯',()=>{if(menu.matches(':popover-open')){menu.hidePopover();return;}menu.showPopover();const r=mobileMenu.getBoundingClientRect();menu.style.left=Math.max(4,r.left-menu.offsetWidth-2)+'px';menu.style.top=Math.max(4,r.top+(r.height-menu.offsetHeight)/2)+'px';});mobileMenu.classList.add('shift-mobile-part-menu');mobileMenu.setAttribute('aria-label','Akce části '+(i+1));mobileMenu.setAttribute('aria-expanded','false');const menu=e('div');menu.className='shift-mobile-actions-popover';menu.setAttribute('popover','auto');menu.id='part-actions-'+i;mobileMenu.setAttribute('aria-controls',menu.id);menu.addEventListener('toggle',()=>mobileMenu.setAttribute('aria-expanded',String(menu.matches(':popover-open'))));for(const button of a.children){const item=button.cloneNode(true);item.onclick=()=>{menu.hidePopover();button.click();};menu.append(item);}
 card.append(box,a,mobileMenu,menu);cards.push({card,splitButton,menu});
 });
 const layout=e('div');layout.className='shift-block-layout';ps.append(layout);
 function addPart(index,firstBlock=false){const split=splitIndex();model.parts.splice(index,0,freshPart());if(!ssAuto&&split!==null&&firstBlock)model.shift.split_seq=split+1;mark();redraw();}
 function makeBlock(label,from,to,firstBlock=false){const block=e('div');block.className='shift-work-block';if(label){const heading=e('h3',label);heading.className='shift-block-heading';block.append(heading);}for(let n=from;n<to;n++)block.append(cards[n].card);block.append(btn('+ Přidat část',()=>addPart(to,firstBlock)));return block;}
 let renderedKey=null;
 partLayout=()=>{const split=splitIndex(),isSplit=model.shift.shift_type==='Š',key=String(isSplit)+'/'+split;if(key!==renderedKey){renderedKey=key;layout.replaceChildren();if(isSplit&&split!==null){layout.append(makeBlock('Ranní blok',0,split,true),makeBlock('Odpolední blok',split,cards.length));}else{if(isSplit){const msg=e('p','Určete hranici šejdru pomocí ikony rozdělení mezi částmi.');msg.className='shift-editor-warning';layout.append(msg);}layout.append(makeBlock('',0,cards.length));}}
 cards.forEach(({card,splitButton,menu},i)=>{const enabled=isSplit&&i<cards.length-1;card.classList.toggle('has-split-control',enabled);splitButton.hidden=!enabled;splitButton.setAttribute('aria-pressed',String(split===i+1));const m=menu.querySelector('.shift-split-control');if(m){m.hidden=!enabled;m.setAttribute('aria-pressed',String(split===i+1));}});};
 refreshPartLayout();form.append(ps);
 const secondary=e('div');secondary.className='shift-form-secondary shift-secondary-stack';
 const bs=section('Bezpečnostní přestávky');bs.classList.add('shift-break-section');
 const bh=bs.querySelector('h2'),bc=e('span');bc.className='shift-section-count';bh.append(bc);
 const bpCards=[];
 const places=e('datalist');places.id='shift-bp-places';for(const name of dict.bp_places??[]){const o=e('option');o.value=name;places.append(o);}bs.append(places);
 model.breaks.forEach((b,i)=>{
  const card=e('div');card.className='shift-bp-card';const box=e('details');box.open=!!b.open;box.ontoggle=()=>{b.open=box.open;};const summary=e('summary');summary.className='shift-bp-summary';
  const number=e('span',String(i+1));number.className='shift-summary-number';const time=e('span');const place=e('span');place.className='shift-bp-place';const duration=e('span');duration.className='shift-bp-duration';summary.append(number,time,place,duration);box.append(summary);
  const bg=grid();bg.classList.add('shift-bp-fields');
  const start=field(bg,b,'start_time','Od',{time:true,required:true,change:()=>refreshBreaks?.()});
  const end=field(bg,b,'end_time','Do',{time:true,required:true,change:()=>refreshBreaks?.()});
  const from=field(bg,b,'from_place','Od místa');const to=field(bg,b,'to_place','Do místa');from.setAttribute('list',places.id);to.setAttribute('list',places.id);
  let follows=!b.to_place||b.to_place===b.from_place;
  from.addEventListener('input',()=>{if(follows){b.to_place=from.value;to.value=from.value;}refreshBreaks?.();});
  to.addEventListener('input',()=>{follows=to.value===from.value;refreshBreaks?.();});
  const note=field(bg,b,'note','Poznámka',{area:true});note.rows=1;
  const fit=()=>{if(!box.open)return;note.style.height='auto';note.style.height=Math.max(32,note.scrollHeight)+'px';};note.addEventListener('input',fit);box.addEventListener('toggle',fit);if(box.open)requestAnimationFrame(fit);
  box.append(bg);
  const tools=e('div');tools.className='shift-bp-actions';const up=iconButton('up','Posunout BP nahoru',()=>move(-1)),down=iconButton('down','Posunout BP dolů',()=>move(1));function move(delta){const j=i+delta;[model.breaks[i],model.breaks[j]]=[model.breaks[j],model.breaks[i]];mark();redraw();}up.disabled=i===0;down.disabled=i===model.breaks.length-1;
  tools.append(up,down,iconButton('trash','Odstranit BP',()=>{if(confirm('Odstranit BP?')){model.breaks.splice(i,1);mark();redraw();}}));card.append(box,tools);bs.append(card);bpCards.push({b,time,place,duration,start,end});
 });
 refreshBreaks=()=>{
  const parts=intervalRanges(model.parts),breaks=intervalRanges(model.breaks);let total=0;
  let previous=null;const first=parts?.length?Math.min(...parts.map(r=>r[0])):null,last=parts?.length?Math.max(...parts.map(r=>r[1])):null;
  for(const {b,time,place,duration,start,end} of bpCards){
   time.textContent=(shortTime(b.start_time)||'—')+'–'+(shortTime(b.end_time)||'—');place.textContent=[b.from_place,b.to_place&&b.to_place!==b.from_place?b.to_place:null].filter(Boolean).join(' → ');
   const r=intervalRanges([b]);let error='';if(r){const [a,z]=r[0];total+=z-a;duration.textContent=durationText(z-a);if(z===a)error='BP musí mít kladnou délku.';
    if(!error&&first!==null){const candidates=[];for(let d=0;d<=Math.floor(last/86400);d++){const x=a+d*86400,y=z+d*86400;if(x>=first&&y<=last&&(previous===null||x>=previous))candidates.push([x,y]);}if(!candidates.length)error='BP je mimo směnu nebo se překrývá s předchozí BP.';else previous=candidates[0][1];}
   }else duration.textContent='—';
   end.setCustomValidity(error);if(error)end.setAttribute('aria-invalid','true');else if(end.validity.valid)end.removeAttribute('aria-invalid');
  }
  bc.textContent=model.breaks.length?model.breaks.length+' BP · '+(breaks?durationText(total):'—')+' h':'';updateTotal();
 };
 bs.append(btn('+ Přidat BP',()=>{model.breaks.push(freshBP());mark();redraw();}));secondary.append(bs);refreshBreaks();
 const cs=section('Svačináři');cs.classList.add('shift-snack-section');const courseRows=e('div');courseRows.className='shift-snack-rows';cs.append(courseRows);
 refreshCourses=()=>{
  const counts=new Map();for(const p of model.parts){const code=String(p.course??'').trim();if(code)counts.set(code,(counts.get(code)??0)+1);}
  courseRows.replaceChildren();const codes=[...new Set([...counts.keys(),...model.courses.map(c=>String(c.course??'').trim()).filter(Boolean)])];
  cs.hidden=!codes.length;
  for(const code of codes){const existing=model.courses.find(c=>String(c.course)===code);const row=e('div');row.className='shift-snack-row';row.append(e('strong','Kurz '+code));const n=counts.get(code)??0;const description=e('span',n?n+' '+(n===1?'část':n<=4?'části':'částí'):'Historický kurz bez části');description.className='shift-snack-description';row.append(description);
   const label=e('label');const check=e('input');check.type='checkbox';check.checked=Number(existing?.is_snack)===1;label.append(check,e('span','Svačinář'));check.onchange=()=>{let c=model.courses.find(c=>String(c.course)===code);if(!c){c={course:code,is_snack:'0'};model.courses.push(c);}c.is_snack=check.checked?'1':'0';mark();};row.append(label);
   if(!n){row.append(iconButton('trash','Odebrat historický kurz',()=>{if(!confirm('Odebrat kurz '+code+' ze směny?'))return;model.courses=model.courses.filter(c=>String(c.course)!==code);mark();refreshCourses();}));}courseRows.append(row);
  }
 };
 secondary.append(cs);refreshCourses();
 const photos=section('Fotografie směny');photos.append(photoControls(model.photos,links=>model.photos=links));secondary.append(photos);form.append(secondary);if(nonwork&&!hasData){ps.hidden=true;secondary.hidden=true;}
 const bottom=e('div');bottom.className='shift-form-bottom';const total=e('output');total.id='editor-total';const save=e('button','Uložit směnu');save.type='submit';save.className='ui-control is-primary';bottom.append(total,save);form.append(bottom);updateTotal();
}
async function load(d){const {editor:s}=await api('action=shift_editor&date='+encodeURIComponent(d));date=d;snapshot=s;model={photos:s.photos.map(p=>({photo_id:p.photo_id})),vehicle_photo_links:[],plan:s.plan?{...s.plan}:null,courses:s.courses.map(c=>({...c})),shift:{...(s.shift??{shift_type:'',completion_status:'unreviewed'})},parts:s.parts.map(p=>({...p,source_part_no:p.part_no,photos:s.part_photos.filter(t=>String(t.part_no)===String(p.part_no)).map(t=>({photo_id:t.photo_id})),tags:s.tags.filter(t=>String(t.part_no)===String(p.part_no)).map(t=>({tag_id:t.tag_id})),lines:s.lines.filter(l=>String(l.part_no)===String(p.part_no)).map(l=>({...l})),open:s.parts.length===1})),breaks:s.breaks.map(b=>({...b,open:false}))};ssAuto=!s.shift;dirty=false;const day=new Date(date+'T12:00:00');title.textContent=day.toLocaleDateString('cs-CZ');const weekday=day.toLocaleDateString('cs-CZ',{weekday:'long'});document.querySelector('#editor-weekday').textContent=weekday.charAt(0).toUpperCase()+weekday.slice(1);document.querySelector('#editor-mode').textContent=s.shift?'Editace':'Nová směna';updateBack(s.shift?detailURL(date):'smena/nova/',s.shift?'Zpět na detail směny':'Zpět na výběr data');updateDirty();redraw();}
form.onsubmit=async ev=>{ev.preventDefault();if(!model||busy)return;refreshBreaks?.();if(!form.reportValidity())return;if(ssAuto)syncSS();if(!model.shift.shift_type){reportError('Určete skutečnou směnu ručně.');const actual=form.querySelector('select[data-actual]');if(actual)revealInvalid(actual);return;}if(model.shift.shift_type==='Š'&&!splitIndex()){reportError('Určete hranici ranního a odpoledního bloku.');return;}const removed=snapshot.parts.some(p=>!model.parts.some(m=>String(m.source_part_no)===String(p.part_no)));if(removed&&!confirm('Uložit změny včetně odstranění částí a jejich vazeb?'))return;busy=true;const save=form.querySelector('button[type=submit]');save.disabled=true;save.textContent='Ukládám…';form.inert=true;let committed=false;try{if(!model.plan&&snapshot.roster_code)model.plan={shift_type:snapshot.roster_code,status:'planned',source:'roster'};const result=await api('action=save_shift_editor',{auto_evidence:true,date,revision:snapshot.revision,shift:model.shift,plan:model.plan,courses:mergedCourses(model.parts,model.courses),photos:model.photos,vehicle_photo_links:model.vehicle_photo_links,parts:model.parts,breaks:model.breaks,confirm_remove_parts:removed});committed=true;dirty=false;updateDirty();const scrollYBefore=window.scrollY;const openParts=model.parts.map(p=>!!p.open),openBreaks=model.breaks.map(b=>!!b.open),autoBefore=ssAuto;await load(date);model.parts.forEach((p,i)=>p.open=openParts[i]??false);model.breaks.forEach((b,i)=>b.open=openBreaks[i]??false);ssAuto=autoBefore;redraw();window.scrollTo({top:scrollYBefore,behavior:'instant'});const warnings=result.audit?.warnings??[];notify(warnings.length?warnings.join(' · '):'Změny byly úspěšně uloženy.',warnings.length?'warning':'success');}catch(x){reportError(committed?'Směna byla uložena, ale nové načtení selhalo. Obnovte stránku.':'Směnu se nepodařilo uložit: '+x.message);}finally{busy=false;form.inert=false;save.disabled=false;save.textContent='Uložit směnu';}};
window.addEventListener('beforeunload',ev=>{if(dirty){ev.preventDefault();ev.returnValue='';}});
const calendarISO=d=>String(d.getFullYear()).padStart(4,'0')+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
function showDateCalendar(){
 title.textContent='Nová směna';document.querySelector('#editor-mode').textContent='';document.querySelector('#editor-weekday').textContent='';
 const host=e('section');host.className='shift-date-calendar';host.setAttribute('aria-label','Vyberte datum směny');form.replaceChildren(host);
 const now=new Date(),today=calendarISO(now);let month=new Date(now.getFullYear(),now.getMonth(),1),request=0,opening=false;const remembered=new URL(location.href).searchParams.get('month');if(remembered&&/^[1-9][0-9]{3}-(0[1-9]|1[0-2])$/.test(remembered)){const [y,m]=remembered.split('-').map(Number);if(y<=9998)month=new Date(y,m-1,1);}
 const nav=e('div');nav.className='shift-date-nav';const prev=btn('‹',()=>move(-1)),next=btn('›',()=>move(1));prev.setAttribute('aria-label','Předchozí měsíc');next.setAttribute('aria-label','Další měsíc');
 const jump=e('input');jump.type='month';jump.className='ui-control';jump.min='1000-01';jump.max='9998-12';jump.setAttribute('aria-label','Vybrat měsíc a rok');nav.append(prev,jump,next);
 const grid=e('div');grid.className='ts-calendar shift-date-grid';const legend=e('div');legend.className='shift-date-legend';
 for(const [kind,label] of [['actual','Evidováno'],['planned','Plánováno']]){const item=e('span');item.className='shift-date-key';const dot=e('i');dot.className='shift-date-dot '+kind;dot.setAttribute('aria-hidden','true');item.append(dot,e('span',label));legend.append(item);}
 const footer=e('div');footer.className='shift-date-footer';const info=e('span');info.setAttribute('role','status');const todayBtn=btn('Dnes',()=>{month=new Date(now.getFullYear(),now.getMonth(),1);render();});footer.append(legend,todayBtn);host.append(nav,grid,footer,info);info.className='shift-date-status';
 function move(n){const candidate=new Date(month.getFullYear(),month.getMonth()+n,1);if(candidate.getFullYear()<1000||candidate.getFullYear()>9998)return;month=candidate;render();}
 jump.onchange=()=>{if(!jump.value||!jump.validity.valid)return;const [y,m]=jump.value.split('-').map(Number);month=new Date(y,m-1,1);render();};
 const typeName=code=>dict.shift_types.find(t=>t.code===code)?.name||code||'';
 async function choose(key){
  if(opening)return;opening=true;host.inert=true;const target='smena/'+key.replaceAll('-','')+'/upravit/';location.assign(new URL(target,document.baseURI).href);
 }
 function draw(days){
  const map=new Map(days.map(d=>[d.date,d]));grid.replaceChildren();
  for(const label of ['Po','Út','St','Čt','Pá','So','Ne'])grid.append(e('strong',label));
  const y=month.getFullYear(),m=month.getMonth(),offset=(month.getDay()+6)%7,count=new Date(y,m+1,0).getDate(),cells=Math.ceil((offset+count)/7)*7;
  for(let i=0;i<cells;i++){
   const n=i-offset+1;if(n<1||n>count){const empty=e('span');empty.className='shift-date-empty';grid.append(empty);continue;}
   const key=calendarISO(new Date(y,m,n)),row=map.get(key),cell=btn(String(n),()=>choose(key));cell.className='ts-day shift-date-cell';
   if(i%7>=5)cell.classList.add('ts-weekend');if(key===today){cell.classList.add('ts-today');cell.setAttribute('aria-current','date');}
   const planned=row?.plan_status==='planned'&&row.planned&&!isNonwork(row.planned);
   const kind=row?.actual?'actual':planned?'planned':null;
   if(kind){cell.classList.add('is-'+kind);const dot=e('i');dot.className='shift-date-dot '+kind;dot.setAttribute('aria-hidden','true');cell.append(dot);}
   const description=row?.actual?'Evidováno: '+typeName(row.actual):planned?'Plán: '+typeName(row.planned):row?.plan_status==='cancelled'?'Plán zrušen':row?.roster?'Turnus: '+typeName(row.roster):'';
   cell.title=new Date(y,m,n).toLocaleDateString('cs-CZ',{dateStyle:'full'})+(description?' · '+description:'');cell.setAttribute('aria-label',cell.title);grid.append(cell);
  }
 }
 async function render(){
  const token=++request;const key=calendarISO(month).slice(0,7);const current=new URL(location.href);current.searchParams.set('month',key);history.replaceState(history.state,'',current.href);jump.value=key;prev.disabled=key==='1000-01';next.disabled=key==='9998-12';draw([]);grid.setAttribute('aria-busy','true');info.textContent='';
  try{const data=await api('action=shift_calendar&month='+encodeURIComponent(key));if(token!==request||!host.isConnected)return;draw(data.days);grid.removeAttribute('aria-busy');info.textContent='';}catch(x){if(token!==request||!host.isConnected)return;grid.removeAttribute('aria-busy');info.textContent='Stav dnů se nepodařilo načíst.';reportError(x.message);}
 }
 window.addEventListener('pageshow',ev=>{if(ev.persisted){opening=false;host.inert=false;render();}});
 render();
}
async function boot(){try{await Promise.all(['shift_types','depots','vehicle_types','lines','tags','vehicles'].map(async k=>dict[k]=(await api('action=records&entity='+k)).rows));if(path){try{dict.bp_places=(await api('action=bp_places')).places;}catch{dict.bp_places=[];}await load(iso(path[1]));}else showDateCalendar();window.TramStatsShiftPhotos.refresh().catch(()=>{});}catch(x){reportError(x.message);}}boot();
})();
