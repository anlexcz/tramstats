(()=>{'use strict';
const status=document.getElementById('status'),account=document.getElementById('account');
async function api(q,body){const r=await fetch('api/?'+q,body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{cache:'no-store'});const d=await r.json();if(!r.ok||!d.ok)throw Error(d.error??'HTTP '+r.status);return d;}
const fields=f=>Object.fromEntries(new FormData(f));
const report=e=>{status.textContent=e.message;};

async function users(){const a=document.getElementById('accounts');a.replaceChildren();for(const u of (await api('action=users')).rows){const row=document.createElement('article');row.className='account-row';const identity=document.createElement('div');identity.className='account-identity';const name=document.createElement('strong');name.textContent=u.username;const role=document.createElement('small');role.textContent=u.role==='admin'?'Administrátor':'Uživatel';identity.append(name,role);const state=document.createElement('span');state.className='account-state';state.dataset.active=String(Number(u.active)===1);state.textContent=Number(u.active)===1?'Aktivní':'Neaktivní';const menu=document.createElement('details');menu.className='account-menu';const toggle=document.createElement('summary');toggle.className='ui-control';toggle.textContent='⋮';toggle.setAttribute('aria-label','Akce účtu '+u.username);menu.append(toggle);const b=document.createElement('button');b.textContent='Reset hesla';b.className='ui-control';b.onclick=async()=>{if(!confirm('Resetovat heslo a zrušit relace?'))return;try{const d=await api('action=reset_password',{id:u.id});status.textContent='Nové heslo: '+d.password;}catch(e){report(e);}};b.addEventListener('click',()=>{menu.open=false;});const actions=document.createElement('div');actions.className='account-menu-items';actions.append(b);menu.append(actions);row.append(identity,state,menu);a.append(row);}}

account.onsubmit=async e=>{e.preventDefault();try{const d=await api('action=create_user',fields(account));status.textContent='Vygenerované heslo: '+d.password;account.reset();await users();}catch(x){report(x);}};

document.addEventListener('pointerdown',e=>{for(const menu of document.querySelectorAll('.account-menu[open]'))if(!menu.contains(e.target))menu.open=false;});
document.addEventListener('keydown',e=>{if(e.key==='Escape')for(const menu of document.querySelectorAll('.account-menu[open]'))menu.open=false;});
users().catch(report);
})();
