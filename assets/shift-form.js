(()=>{'use strict';
const form=document.querySelector('#whole-shift-form'),status=document.querySelector('#editor-status'),title=document.querySelector('#editor-title'),back=document.querySelector('#editor-back');
const e=(tag,t)=>{const n=document.createElement(tag);if(t!=null)n.textContent=t;return n;};
const btn=(text,fn)=>{const n=e('button',text);n.type='button';n.className='ui-control';n.onclick=fn;return n;};
const section=t=>{const n=e('section');n.className='data-panel shift-form-section';n.append(e('h2',t));return n;};
const grid=()=>{const n=e('div');n.className='ts-form';return n;};
const actions=()=>{const n=e('div');n.className='shift-form-actions';return n;};
let dict={},snapshot=null,model=null,date='',dirty=false,busy=false;
const path=location.pathname.match(/\/smena\/(\d{8})\/upravit\/?$/);
const iso=raw=>raw.slice(0,4)+'-'+raw.slice(4,6)+'-'+raw.slice(6,8);
const detailURL=d=>'smena/'+d.replaceAll('-','')+'/';
async function api(q,body){const r=await fetch('api/?'+q,body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{cache:'no-store'});const d=await r.json();if(!r.ok||!d.ok)throw Error(d.error??'HTTP '+r.status);return d;}
const shortTime=v=>String(v??'').replace(/^(\d{2}:\d{2}):00$/,'$1');
const kmText=v=>v==null||v===''?'—':new Intl.NumberFormat('cs-CZ',{maximumFractionDigits:3}).format(Number(String(v).replace(',','.')));
function mark(){dirty=true;updateTotal();}
function field(parent,obj,key,label,opts={}){
 const l=e('label',label),n=e(opts.choices?'select':opts.area?'textarea':'input');n.className='ui-control';l.dataset.field=key;
 if(opts.choices){n.add(new Option('—',''));for(const r of opts.choices){const id=String(r.code??r.id);n.add(new Option(r.name||id,id));}if(obj[key]!=null&&!Array.from(n.options).some(o=>o.value===String(obj[key])))n.add(new Option(String(obj[key]),String(obj[key])));}
 else if(!opts.area){n.type=opts.type||'text';if(opts.decimal)n.inputMode='decimal';}
 if(key==='front_vehicle'||key==='rear_vehicle'){const id='vehicle-options';if(!document.getElementById(id)){const list=e('datalist');list.id=id;for(const v of dict.vehicles){const o=e('option');o.value=v.id;o.label=v.type;list.append(o);}document.body.append(list);}n.setAttribute('list',id);}
 n.value=opts.time?shortTime(obj[key]):obj[key]??'';n.required=!!opts.required;
 if(opts.time){n.inputMode='numeric';n.placeholder='HH:MM';n.addEventListener('blur',()=>{let v=n.value.trim().replace('.',':');if(/^\d{3,4}$/.test(v))v=v.slice(0,-2)+':'+v.slice(-2);if(/^\d:\d{2}$/.test(v))v='0'+v;n.value=v;obj[key]=v;});}
 n.addEventListener('input',()=>{obj[key]=n.value;mark();opts.change?.();});l.append(n);parent.append(l);return n;
}
const partFields=[['order_no','Pořadí'],['course','Kurz'],['vehicle_type','Typ vozu','vehicle_types'],['front_vehicle','Přední vůz'],['rear_vehicle','Zadní vůz'],['start_time','Od'],['end_time','Do'],['start_day_offset','Den od nástupu'],['km','Osobní km']];
const freshPart=()=>({source_part_no:null,lines:[],tags:[],photos:[],start_day_offset:0,open:true});
const freshBP=()=>({start_day_offset:0,open:true});
function intervalFields(g,p){field(g,p,'start_time','Od',{time:true,required:true});field(g,p,'end_time','Do',{time:true,required:true});field(g,p,'start_day_offset','Den od nástupu',{required:true});}
function updateTotal(){const n=document.querySelector('#editor-total');if(!n||!model)return;let sum=0,known=0;for(const p of model.parts){const v=String(p.km??'').trim().replace(',','.');if(/^\d+(?:\.\d{1,3})?$/.test(v)){sum+=Math.round(Number(v)*1000);known++;}}n.textContent=model.parts.length+' částí · '+model.breaks.length+' BP · '+(known?new Intl.NumberFormat('cs-CZ',{maximumFractionDigits:3}).format(sum/1000)+' km':'km neznámé')+(known<model.parts.length&&known?' (neúplné)':'');}
function photoControls(links,change,vehicles=[]){
 const box=e('div');box.className='shift-form-actions';
 for(const l of links){const p=window.TramStatsShiftPhotos.lookup(l.photo_id);if(p)box.append(window.TramStatsShiftPhotos.thumb(p));}
 box.append(btn('Fotografie ('+links.length+')',()=>window.TramStatsShiftPhotos.picker(date,links,newLinks=>{change(newLinks);mark();redraw();},vehicles,(ids,vs)=>{for(const photo_id of ids)for(const vehicle_id of vs)if(!model.vehicle_photo_links.some(v=>v.photo_id===photo_id&&v.vehicle_id===vehicle_id))model.vehicle_photo_links.push({photo_id,vehicle_id});mark();})));
 return box;
}
function redraw(){form.replaceChildren();if(!model)return;
 const header=e('div');header.className='shift-form-header';const h=section('Skutečná směna'),g=grid();h.append(g);
 
 field(g,model.shift,'shift_type','Skutečná směna',{choices:dict.shift_types,required:true,change:()=>{if(model.shift.shift_type!=='Š')model.shift.split_seq=null;redraw();}});
 field(g,model.shift,'depot','Vozovna',{choices:dict.depots});
 field(g,model.shift,'completion_status','Stav evidence',{choices:[{code:'unreviewed',name:'Nezkontrolováno'},{code:'incomplete',name:'Neúplné'},{code:'complete',name:'Uzavřeno'}],required:true,change:()=>redraw()});
 field(g,model.shift,'note','Poznámka',{area:true});if(model.shift.completion_status==='complete'||model.shift.closure_reason)field(g,model.shift,'closure_reason','Důvod uzavření',{area:true});header.append(h);
 const plan=section('Plánovaná směna');
 if(!model.plan)plan.append(btn('+ Přidat plán',()=>{model.plan={status:'planned'};mark();redraw();}));
 else{const pg=grid();field(pg,model.plan,'shift_type','Typ směny',{choices:dict.shift_types});field(pg,model.plan,'depot','Vozovna',{choices:dict.depots});field(pg,model.plan,'course','Kurz');field(pg,model.plan,'start_time','Od',{time:true});field(pg,model.plan,'end_time','Do',{time:true});field(pg,model.plan,'status','Stav',{choices:[{code:'planned',name:'Platný'},{code:'cancelled',name:'Zrušený'}],required:true});plan.append(pg);}
 header.append(plan);form.append(header);
 const ps=section('Části směny');ps.classList.add('shift-form-parts');
 model.parts.forEach((p,i)=>{
 if(model.shift.shift_type==='Š'&&Number(model.shift.split_seq)===i&&i>0){const divider=e('p','Odpolední část šejdru');divider.className='shift-form-divider';ps.append(divider);}
 const box=e('details');box.open=!!p.open;box.ontoggle=()=>{p.open=box.open;};const summary=e('summary');const refresh=()=>{summary.replaceChildren();const codes=p.lines.map(l=>l.line).filter(Boolean).join('+');for(const [name,value] of [['number','Část '+(i+1)],['performance',(codes==='Z'?'Záloha':codes||'—')+(p.order_no?'/'+p.order_no:'')],['time',(shortTime(p.start_time)||'—')+'–'+(shortTime(p.end_time)||'—')],['vehicle',[p.front_vehicle,p.rear_vehicle].filter(Boolean).join(' + ')||'—'],['km',kmText(p.km)+' km']]){const n=e('span',value);n.className='shift-summary-'+name;summary.append(n);}};refresh();box.append(summary);
 const pg=grid();pg.classList.add('shift-part-fields');for(const [k,l,choice] of partFields)field(pg,p,k,l,{choices:choice?dict[choice]:null,time:k.endsWith('_time'),decimal:k==='km',required:['start_time','end_time','start_day_offset'].includes(k),change:refresh});field(pg,p,'note','Poznámka části',{area:true});box.append(pg);
 const extra=e('div');extra.className='shift-part-extra';const linebox=e('div');linebox.append(e('h3','Linky a km'));p.lines.forEach((l,j)=>{const row=e('div');row.className='shift-form-line';field(row,l,'line','Linka',{choices:dict.lines,required:true,change:refresh});field(row,l,'km','Km linky',{decimal:true});row.append(btn('Odebrat',()=>{p.lines.splice(j,1);mark();redraw();}));linebox.append(row);});
 linebox.append(btn('+ Přidat linku',()=>{p.lines.push({line:'',km:null});mark();redraw();}));
 extra.append(linebox);const side=e('div');side.append(e('h3','Fotografie a štítky'),photoControls(p.photos,links=>p.photos=links,[p.front_vehicle,p.rear_vehicle].filter(Boolean)));const tagbox=actions();tagbox.classList.add('shift-tag-list');for(const t of dict.tags){const label=e('label',t.name+' '),check=e('input');check.type='checkbox';check.checked=p.tags.some(x=>String(x.tag_id)===String(t.id));check.onchange=()=>{p.tags=p.tags.filter(x=>String(x.tag_id)!==String(t.id));if(check.checked)p.tags.push({tag_id:t.id});mark();};label.prepend(check);tagbox.append(label);}side.append(tagbox);extra.append(side);box.append(extra);
 const a=actions();const move=delta=>{const j=i+delta;[model.parts[i],model.parts[j]]=[model.parts[j],model.parts[i]];mark();redraw();};const up=btn('↑',()=>move(-1)),down=btn('↓',()=>move(1));up.disabled=i===0;down.disabled=i===model.parts.length-1;up.setAttribute('aria-label','Posunout část nahoru');down.setAttribute('aria-label','Posunout část dolů');a.append(up,down,btn('Duplikovat',()=>{const copy={...p,source_part_no:null,tags:[],photos:[],start_time:'',end_time:'',km:null,note:null,lines:p.lines.map(l=>({line:l.line,km:null})),open:true};model.parts.splice(i+1,0,copy);mark();redraw();}));
 if(model.shift.shift_type==='Š'&&i<model.parts.length-1)a.append(btn('Dělit šejdr zde',()=>{model.shift.split_seq=i+1;mark();redraw();}));
 a.append(btn('Odstranit',()=>{if(!confirm('Odstranit část směny?'))return;model.parts.splice(i,1);if(Number(model.shift.split_seq)>=model.parts.length)model.shift.split_seq=null;mark();redraw();}));box.append(a);ps.append(box);
 });
 ps.append(btn('+ Přidat část',()=>{model.parts.push(freshPart());mark();redraw();}));form.append(ps);
 const secondary=e('div');secondary.className='shift-form-secondary';const bs=section('Bezpečnostní přestávky');model.breaks.forEach((b,i)=>{const box=e('details');box.open=!!b.open;box.ontoggle=()=>b.open=box.open;const s=e('summary','BP '+(i+1)+' · '+(shortTime(b.start_time)||'—')+'–'+(shortTime(b.end_time)||'—'));box.append(s);const bg=grid();intervalFields(bg,b);field(bg,b,'from_place','Od místa');field(bg,b,'to_place','Do místa');field(bg,b,'note','Poznámka',{area:true});box.append(bg,btn('Odstranit BP',()=>{if(confirm('Odstranit BP?')){model.breaks.splice(i,1);mark();redraw();}}));bs.append(box);});bs.append(btn('+ Přidat BP',()=>{model.breaks.push(freshBP());mark();redraw();}));secondary.append(bs);
 const cs=section('Kurzy a svačináři');model.courses.forEach((c,i)=>{const cg=grid();field(cg,c,'course','Kurz',{required:true});field(cg,c,'is_snack','Svačinář',{choices:[{code:'1',name:'Ano'},{code:'0',name:'Ne'}],required:true});cg.append(btn('Odebrat',()=>{model.courses.splice(i,1);mark();redraw();}));cs.append(cg);});cs.append(btn('+ Přidat kurz',()=>{model.courses.push({course:'',is_snack:'1'});mark();redraw();}));secondary.append(cs);
 const photos=section('Fotografie směny');photos.append(photoControls(model.photos,links=>model.photos=links));secondary.append(photos);form.append(secondary);
 const bottom=e('div');bottom.className='shift-form-bottom';const total=e('output');total.id='editor-total';const save=e('button','Uložit změny');save.type='submit';save.className='ui-control is-primary';bottom.append(total,save);form.append(bottom);updateTotal();
}
async function load(d){status.textContent='Načítám směnu…';const {editor:s}=await api('action=shift_editor&date='+encodeURIComponent(d));date=d;snapshot=s;model={photos:s.photos.map(p=>({photo_id:p.photo_id})),vehicle_photo_links:[],plan:s.plan?{...s.plan}:null,courses:s.courses.map(c=>({...c})),shift:{...(s.shift??{shift_type:'',completion_status:'unreviewed'})},parts:s.parts.map(p=>({...p,source_part_no:p.part_no,photos:s.part_photos.filter(t=>String(t.part_no)===String(p.part_no)).map(t=>({photo_id:t.photo_id})),tags:s.tags.filter(t=>String(t.part_no)===String(p.part_no)).map(t=>({tag_id:t.tag_id})),lines:s.lines.filter(l=>String(l.part_no)===String(p.part_no)).map(l=>({...l})),open:s.parts.length===1})),breaks:s.breaks.map(b=>({...b,open:false}))};dirty=false;title.textContent=(s.shift?'Upravit směnu':'Nová směna')+' · '+new Date(date+'T12:00:00').toLocaleDateString('cs-CZ');back.href=s.shift?detailURL(date):'smeny/';status.textContent='';redraw();}
form.onsubmit=async ev=>{ev.preventDefault();if(!model||busy)return;const removed=snapshot.parts.some(p=>!model.parts.some(m=>String(m.source_part_no)===String(p.part_no)));if(removed&&!confirm('Uložit změny včetně odstranění částí a jejich vazeb?'))return;busy=true;const save=form.querySelector('button[type=submit]');save.disabled=true;try{const result=await api('action=save_shift_editor',{date,revision:snapshot.revision,shift:model.shift,plan:model.plan,courses:model.courses,photos:model.photos,vehicle_photo_links:model.vehicle_photo_links,parts:model.parts,breaks:model.breaks,confirm_remove_parts:removed});dirty=false;await load(date);status.textContent='Uloženo.'+(result.audit.warnings.length?' '+result.audit.warnings.join(' · '):'');}catch(x){status.textContent=x.message;}finally{busy=false;save.disabled=false;}};
window.addEventListener('beforeunload',ev=>{if(dirty){ev.preventDefault();ev.returnValue='';}});
async function boot(){try{await Promise.all(['shift_types','depots','vehicle_types','lines','tags','vehicles'].map(async k=>dict[k]=(await api('action=records&entity='+k)).rows));await window.TramStatsShiftPhotos.refresh().catch(()=>{});if(path){await load(iso(path[1]));return;}title.textContent='Nová směna';const pick=e('input');pick.type='date';pick.className='ui-control';pick.setAttribute('aria-label','Datum směny');const now=new Date();pick.value=now.getFullYear()+'-'+String(now.getMonth()+1).padStart(2,'0')+'-'+String(now.getDate()).padStart(2,'0');const bar=actions();bar.append(pick,btn('Načíst datum',async()=>{if(!pick.value)return;try{await load(pick.value);}catch(x){status.textContent=x.message;}}));form.append(bar);}catch(x){status.textContent=x.message;}}boot();
})();
