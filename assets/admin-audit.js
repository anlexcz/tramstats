(()=>{'use strict';
const host=document.getElementById('evidence-audit');if(!host)return;
const e=(tag,text,cls)=>{const n=document.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n;};
const button=(text,fn,cls='ui-control')=>{const b=e('button',text,cls);b.type='button';b.onclick=fn;return b;};
const icon=(name)=>{const ns='http://www.w3.org/2000/svg',s=document.createElementNS(ns,'svg');s.setAttribute('viewBox','0 0 24 24');s.setAttribute('width','18');s.setAttribute('height','18');s.setAttribute('fill','none');s.setAttribute('stroke','currentColor');s.setAttribute('stroke-width','1.8');s.setAttribute('aria-hidden','true');const paths={search:'M21 21l-5-5M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0',filter:'M4 6h16M4 12h16M4 18h16M8 3v6M15 9v6M10 15v6',refresh:'M20 7v5h-5M4 17v-5h5M5 8a8 8 0 0 1 13-3l2 3M19 16a8 8 0 0 1-13 3l-2-3',chevron:'m8 10 4 4 4-4',error:'M12 8v5M12 16h.01M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0',missing:'M12 8v5M12 16h.01M12 3 2 21h20z',review:'M21 21l-5-5M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0',accepted:'m5 12 4 4 10-10'};const p=document.createElementNS(ns,'path');p.setAttribute('d',paths[name]);s.append(p);return s;};
const state={rows:[],mode:'open',year:'',month:'',kind:'',query:'',oldest:false,expanded:new Set(),busy:false};
const stats=e('div',null,'evidence-stats'),toolbar=e('div',null,'evidence-toolbar'),modes=e('div',null,'evidence-modes'),searchPanel=e('div',null,'evidence-reveal'),filters=e('div',null,'evidence-reveal'),status=e('p',null,'status-message'),list=e('div',null,'evidence-list');
status.setAttribute('role','status');host.append(stats,toolbar,searchPanel,filters,status,list);toolbar.append(modes);
const modeButtons={};for(const [id,label] of [['open','K řešení'],['accepted','Přijaté'],['all','Vše']]){const b=button(label,()=>{state.mode=id;draw()});modeButtons[id]=b;modes.append(b);}
const tool=(label,name,fn)=>{const b=button('',fn);b.title=label;b.setAttribute('aria-label',label);b.append(icon(name));toolbar.append(b);return b;};
const search=e('input');search.type='search';search.placeholder='Datum, linka nebo nález';search.className='ui-control';search.setAttribute('aria-label','Vyhledávání');search.oninput=()=>{state.query=search.value;draw()};searchPanel.append(search);
function toggle(panel,b){const open=!panel.classList.contains('is-open');panel.classList.toggle('is-open',open);panel.inert=!open;b.setAttribute('aria-expanded',String(open));if(open)panel.querySelector('input,select')?.focus();}
searchPanel.inert=filters.inert=true;
const searchBtn=tool('Vyhledat','search',()=>toggle(searchPanel,searchBtn));searchBtn.setAttribute('aria-expanded','false');
const filterBtn=tool('Filtry','filter',()=>toggle(filters,filterBtn));filterBtn.setAttribute('aria-expanded','false');
const reload=tool('Obnovit kontrolu','refresh',load);
function select(label,values,key){const s=e('select');s.className='ui-control';s.setAttribute('aria-label',label);for(const [v,t] of values)s.add(new Option(t,v));s.onchange=()=>{state[key]=s.value;draw()};filters.append(s);return s;}
const year=select('Rok',[['','Všechny roky']],'year');
select('Měsíc',[['','Všechny měsíce'],...Array.from({length:12},(_,i)=>[String(i+1).padStart(2,'0'),new Date(2026,i,1).toLocaleDateString('cs-CZ',{month:'long'})])],'month');
select('Druh nálezu',[['','Všechny nálezy'],['error','Chyby'],['missing','Neúplnosti'],['review','K prověření'],['K','Kalendář a směny'],['V','Výkony'],['KM','Kilometry'],['BP','BP']],'kind');
const sort=button('Nejnovější první',()=>{state.oldest=!state.oldest;sort.textContent=state.oldest?'Nejstarší první':'Nejnovější první';draw()});filters.append(sort);
const dialog=e('dialog',null,'ui-dialog');const form=e('form',null,'ui-form');const heading=e('h2','Přijmout omezení');const reason=e('textarea');reason.required=true;reason.maxLength=2000;reason.rows=4;reason.className='ui-control';reason.setAttribute('aria-label','Důvod přijetí omezení');const desc=e('p');const actions=e('div',null,'ui-actions');const submit=e('button','Uložit','ui-control is-primary');submit.type='submit';actions.append(button('Zrušit',()=>dialog.close()),submit);form.append(heading,desc,reason,actions);dialog.append(form);host.append(dialog);let selected=null;
async function api(action,body){const r=await fetch('api/?action='+action,body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{cache:'no-store'});const d=await r.json();if(!r.ok||!d.ok)throw Error(d.error||'Kontrola selhala');return d;}
async function load(){if(state.busy)return;state.busy=true;reload.disabled=true;status.textContent='Načítám kontrolu…';try{const d=await api('evidence_audit');state.rows=d.rows;const years=[...new Set(d.rows.map(r=>r.date.slice(0,4)))].sort().reverse();year.replaceChildren(new Option('Všechny roky',''),...years.map(y=>new Option(y,y)));if(!years.includes(state.year))state.year='';year.value=state.year;draw();}catch(x){status.textContent=x.message;list.replaceChildren();stats.replaceChildren();}finally{state.busy=false;reload.disabled=false;}}
const labels={error:'Chyba',missing:'Neúplnost',review:'K prověření',accepted:'Přijaté omezení'};
function matches(i){return (state.mode==='all'||(state.mode==='accepted'?i.accepted:!i.accepted))&&(!state.kind||i.severity===state.kind||i.rule_code.replace(/[0-9]/g,'')===state.kind);}
function draw(){
 for(const [k,b] of Object.entries(modeButtons))b.setAttribute('aria-pressed',String(k===state.mode));
 const scoped=state.rows.filter(r=>(!state.year||r.date.startsWith(state.year))&&(!state.month||r.date.slice(5,7)===state.month));
 const open=scoped.flatMap(r=>r.issues.filter(i=>!i.accepted));
 stats.replaceChildren();for(const [label,value,cls] of [['Směny k řešení',scoped.filter(r=>r.issues.some(i=>!i.accepted)).length,''],['Chyby',open.filter(i=>i.severity==='error').length,'error'],['Neúplnosti',open.filter(i=>i.severity==='missing').length,'missing'],['K prověření',open.filter(i=>i.severity==='review').length,'review']]){const n=e('div',null,'evidence-stat '+cls);n.append(e('span',label),e('strong',String(value)));stats.append(n);}
 const query=state.query.trim().toLocaleLowerCase('cs');const rows=scoped.map(r=>({...r,shown:r.issues.filter(matches)})).filter(r=>r.shown.length&&(!query||[r.date,formatDate(r.date),r.type_name,r.performance,...r.shown.map(i=>i.message+' '+(i.reason||''))].join(' ').toLocaleLowerCase('cs').includes(query)));
 if(state.oldest)rows.reverse();status.textContent=rows.length+' směn · '+rows.reduce((n,r)=>n+r.shown.length,0)+' nálezů';list.replaceChildren();
 for(const r of rows){
  const details=e('details',null,'evidence-row');details.open=state.expanded.has(r.date);details.ontoggle=()=>{if(details.open)state.expanded.add(r.date);else state.expanded.delete(r.date);};
  const summary=e('summary',null,'evidence-summary'),identity=e('div',null,'evidence-identity'),meta=e('div',null,'evidence-meta');const date=e('strong',formatDate(r.date));meta.append(date,e('span',new Date(r.date+'T12:00:00').toLocaleDateString('cs-CZ',{weekday:'short'}),'evidence-weekday'),e('span',r.type_name,'evidence-type'));identity.append(meta,e('span',r.performance||'—','evidence-performance'));summary.append(identity);
  for(const kind of ['error','missing','review','accepted']){const count=r.shown.filter(i=>(i.accepted?'accepted':i.severity)===kind).length;if(count){const badge=e('span',null,'evidence-count '+kind);badge.title=labels[kind];badge.append(icon(kind),e('span',String(count)));summary.append(badge);}}
  const chev=e('span',null,'evidence-chevron');chev.append(icon('chevron'));summary.append(chev);details.append(summary);
  const body=e('div',null,'evidence-body');
  for(const i of r.shown){const kind=i.accepted?'accepted':i.severity;const line=e('div',null,'evidence-finding '+kind),symbol=icon(kind),message=e('div',null,'evidence-message');message.append(e('span',i.message));if(i.accepted)message.append(e('small',i.reason));line.append(symbol,message,button(i.accepted?'Otevřít':'Přijmout',()=>{if(i.accepted){if(confirm('Znovu otevřít tento nález?'))change('evidence_reopen',r,i);}else{selected={r,i};desc.textContent=formatDate(r.date)+' · '+i.message;reason.value='';dialog.showModal();reason.focus();}},'ui-control evidence-action'));body.append(line);}
  if(r.legacy_reason)body.append(e('p','Dřívější důvod uzavření směny: '+r.legacy_reason,'evidence-legacy'));
  const link=e('a',r.exists?'Upravit směnu':'Vytvořit směnu','ui-control');link.href='smena/'+r.date.replaceAll('-','')+'/upravit/';body.append(link);details.append(body);list.append(details);
 }
 if(!rows.length)list.append(e('p','Žádné odpovídající nálezy.','empty'));
}
function formatDate(d){return new Date(d+'T12:00:00').toLocaleDateString('cs-CZ');}
async function change(action,r,i,why){try{await api(action,{date:r.date,rule_code:i.rule_code,target_key:i.target_key,fingerprint:i.fingerprint,reason:why});if(dialog.open)dialog.close();await load();}catch(x){status.textContent=x.message;if(dialog.open)desc.textContent=x.message;}}
form.onsubmit=async ev=>{ev.preventDefault();if(!selected||!reason.value.trim())return;submit.disabled=true;try{await change('evidence_accept',selected.r,selected.i,reason.value.trim());}finally{submit.disabled=false;}};
load();
})();
