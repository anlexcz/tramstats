(()=>{'use strict';
const status=document.getElementById('status'),account=document.getElementById('account');
async function api(q,body){const r=await fetch('api/?'+q,body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{cache:'no-store'});const d=await r.json();if(!r.ok||!d.ok)throw Error(d.error??'HTTP '+r.status);return d;}
const fields=f=>Object.fromEntries(new FormData(f));
const report=e=>{status.textContent=e.message;};

async function users(){const a=document.getElementById('accounts');a.replaceChildren();for(const u of (await api('action=users')).rows){const row=document.createElement('p');row.textContent=u.username+' · '+u.role+' ';const b=document.createElement('button');b.textContent='Reset hesla';b.className='ui-control';b.onclick=async()=>{if(!confirm('Resetovat heslo a zrušit relace?'))return;try{const d=await api('action=reset_password',{id:u.id});status.textContent='Nové heslo: '+d.password;}catch(e){report(e);}};row.append(b);a.append(row);}}

account.onsubmit=async e=>{e.preventDefault();try{const d=await api('action=create_user',fields(account));status.textContent='Vygenerované heslo: '+d.password;account.reset();await users();}catch(x){report(x);}};

users().catch(report);
})();
