(()=>{'use strict';
const e=(tag,t)=>{const n=document.createElement(tag);if(t!=null)n.textContent=t;return n;};
async function variant(bitmap,max,quality){const scale=Math.min(1,max/Math.max(bitmap.width,bitmap.height));const c=e('canvas');c.width=Math.max(1,Math.round(bitmap.width*scale));c.height=Math.max(1,Math.round(bitmap.height*scale));const ctx=c.getContext('2d');if(!ctx)throw Error('Canvas není dostupný');ctx.fillStyle='#fff';ctx.fillRect(0,0,c.width,c.height);ctx.drawImage(bitmap,0,0,c.width,c.height);const blob=await new Promise(r=>c.toBlob(r,'image/webp',quality));if(blob?.type==='image/webp')return blob;const jpeg=await new Promise(r=>c.toBlob(r,'image/jpeg',quality));if(!jpeg)throw Error('Nelze vytvořit variantu');return jpeg;}
function send(data,onProgress){return new Promise((resolve,reject)=>{const x=new XMLHttpRequest();x.open('POST','api/?action=upload_photo');x.upload.onprogress=ev=>{if(ev.lengthComputable)onProgress(Math.round(ev.loaded/ev.total*100));};x.onload=()=>{let d;try{d=JSON.parse(x.responseText);}catch{reject(Error('HTTP '+x.status+' – neplatná odpověď'));return;}if(x.status>=200&&x.status<300&&d.ok)resolve(d);else reject(Error(d.error||'HTTP '+x.status));};x.onerror=()=>reject(Error('Chyba spojení'));x.send(data);});}
function mount(root,reload,openPhoto){
 const dialog=e('dialog');dialog.className='photo-library-dialog photo-upload-dialog';
 const btn=(label,fn)=>{const b=e('button',label);b.type='button';b.className='ui-control';b.onclick=fn;return b;};
 const open=btn('+ Nahrát fotografie',()=>dialog.showModal());open.classList.add('is-primary');root.append(open);
 const h=e('h2','Nahrát fotografie'),input=e('input');input.type='file';input.multiple=true;input.accept='image/jpeg,image/png,image/webp,text/plain';input.hidden=true;
 const drop=e('div');drop.className='photo-dropzone';const pick=btn('Vybrat soubory – GPS test',()=>input.click());drop.append(e('strong','Přetáhni fotografie sem'),e('span','JPEG, PNG, WebP'),pick,input);
 const controls=e('div');controls.className='photo-library-controls';const progress=e('progress');progress.max=1;progress.value=0;progress.hidden=true;
 const status=e('p');status.setAttribute('role','status');const summary=e('div');summary.className='photo-upload-summary';const list=e('div');list.className='photo-upload-results';const filter=e('select');filter.className='ui-control';filter.setAttribute('aria-label','Výsledky nahrávání');
 for(const [v,t] of [['all','Všechny výsledky'],['review','K doplnění'],['ready','Kompletní'],['duplicate','Duplicity'],['error','Chyby']])filter.add(new Option(t,v));
 const details=e('details');details.hidden=true;details.append(e('summary','Podrobnosti nahrávání'),filter,list);
 let entries=[],busy=false;
 const start=btn('Nahrát',()=>run(entries.filter(x=>x.state==='queued')));start.classList.add('is-primary');const retry=btn('Opakovat neúspěšné',()=>run(entries.filter(x=>x.state==='error')));retry.hidden=true;const close=btn('Zavřít',()=>{if(!busy)dialog.close();});
 controls.append(start,retry);dialog.append(h,drop,controls,progress,status,summary,details,close);document.body.append(dialog);
 dialog.addEventListener('cancel',ev=>{if(busy)ev.preventDefault();});
 const missingNames={time:'čas',shift:'směna',vehicle:'vůz',place:'místo'};
 function counts(){const c={queued:0,working:0,review:0,ready:0,duplicate:0,error:0};for(const x of entries)c[x.state]++;return c;}
 function render(){const c=counts(),done=c.ready+c.review+c.duplicate+c.error;status.textContent=entries.length?done+' / '+entries.length+' zpracováno':'Vyber fotografie';summary.replaceChildren();
 for(const [label,n] of [['Nahráno',c.ready+c.review],['Kompletní',c.ready],['K doplnění',c.review],['Duplicity',c.duplicate],['Chyby',c.error]]){const box=e('div');box.append(e('strong',String(n)),e('span',label));summary.append(box);}
 progress.max=Math.max(1,entries.length);progress.value=done;progress.hidden=!entries.length;details.hidden=!entries.length;
 start.disabled=busy||!c.queued;retry.disabled=busy;retry.hidden=!c.error;pick.disabled=input.disabled=close.disabled=busy;
 list.replaceChildren();for(const x of entries){if(filter.value!=='all'&&x.state!==filter.value)continue;const row=e('div');row.className='photo-upload-result';const info=e('div');info.append(e('strong',x.name),e('span',x.state==='review'?'Chybí: '+x.missing.map(k=>missingNames[k]||k).join(', '):x.message));row.append(info);
 if(x.id&&x.state!=='duplicate'&&!busy&&openPhoto){row.append(btn('Upravit',()=>{dialog.close();openPhoto(x.id,async()=>{try{const d=await fetch('api/?'+new URLSearchParams({action:'photo_detail',id:x.id}),{cache:'no-store'});const json=await d.json();if(!d.ok||!json.ok)throw Error('Detail nedostupný');const p=json.photo;x.missing=[...(!p.taken_at?['time']:[]),...(!(p.parts?.length||p.shifts?.length)?['shift']:[]),...(!p.vehicles?.length?['vehicle']:[]),...(!String(p.stop_name??'').trim()?['place']:[])];x.state=x.missing.length?'review':'ready';x.message='Uloženo';}catch{ x.message='Stav nelze ověřit'; }render();await reload();},()=>dialog.showModal());}));}list.append(row);}
 }
 function choose(files){if(busy||!files.length)return;if(entries.some(x=>x.state!=='queued')&&!confirm('Nahradit předchozí přehled novou dávkou?')){input.value='';return;}entries=files.map(file=>({file,name:file.name,state:'queued',message:'Připraveno',missing:[]}));filter.value='all';render();}
 input.onchange=()=>choose(Array.from(input.files));drop.ondragover=ev=>{ev.preventDefault();if(!busy)drop.classList.add('is-dragging');};drop.ondragleave=()=>drop.classList.remove('is-dragging');drop.ondrop=ev=>{ev.preventDefault();drop.classList.remove('is-dragging');choose(Array.from(ev.dataTransfer.files));};filter.onchange=render;
 async function run(items){if(busy||!items.length)return;busy=true;filter.value='all';for(const x of items){x.state='queued';x.message='Připraveno';}render();details.open=false;
 for(const x of items){const f=x.file;let bmp;x.state='working';x.message='Zpracování';render();try{if(f.size>64*1024*1024)throw Error('Soubor přesahuje 64 MiB');bmp=await createImageBitmap(f,{imageOrientation:'from-image'});if(bmp.width*bmp.height>210000000)throw Error('Příliš velké rozměry');const web=await variant(bmp,2000,.85),thumb=await variant(bmp,400,.8);bmp.close();bmp=null;const data=new FormData();data.append('original',f);data.append('web',web,web.type==='image/webp'?'web.webp':'web.jpg');data.append('thumb',thumb,thumb.type==='image/webp'?'thumb.webp':'thumb.jpg');const d=await send(data,n=>{x.message=n===100?'Ověřování a ukládání':'Odesílání '+n+' %';status.textContent=x.name+' · '+x.message;});x.id=String(d.id);x.missing=Array.isArray(d.missing)?d.missing:['shift'];x.state=d.duplicate?'duplicate':x.missing.length?'review':'ready';x.message=d.duplicate?'Duplicita':'Uloženo';x.file=null;}catch(err){x.state='error';x.message=err.message;}finally{bmp?.close();render();}}
 input.value='';busy=false;render();const c=counts();filter.value=c.error?'error':c.review?'review':'all';details.open=!!(c.error||c.review);render();await reload();
 }
 render();
}
window.TramStatsPhotoUpload={mount};
})();