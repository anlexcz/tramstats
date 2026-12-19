(()=>{'use strict';
const status=document.getElementById('status'),account=document.getElementById('account'),dialog=document.getElementById('account-dialog'),actionDialog=document.getElementById('account-action-dialog'),actionForm=document.getElementById('account-action'),actionError=document.getElementById('account-action-error');
let pending=null,busy=false;
async function api(q,body){const r=await fetch('api/?'+q,body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{cache:'no-store'});const d=await r.json();if(!r.ok||!d.ok)throw Error(d.error??'HTTP '+r.status);return d;}
const fields=f=>Object.fromEntries(new FormData(f));
const report=e=>{status.textContent=e.message;};
const specs={
 user_role:['Změnit oprávnění','Změnou oprávnění se ukončí všechny relace účtu.','Uložit'],
 user_revoke:['Ukončit všechny relace','Účet zůstane aktivní, ale bude nutné se znovu přihlásit.','Ukončit relace'],
 user_deactivate:['Deaktivovat účet','Účet se nebude moci přihlásit. Všechny relace se ukončí.','Deaktivovat'],
 user_activate:['Aktivovat účet','Účet se bude opět moci přihlásit.','Aktivovat'],
 reset_password:['Nastavit nové heslo','Zadejte nové heslo o délce alespoň 12 znaků. Uživatel se bude muset znovu přihlásit.','Uložit heslo'],
 user_rename:['Změnit nick','Oprávnění a identita účtu zůstanou stejné.','Uložit nick'],
 user_delete:['Smazat účet','Účet bude trvale odstraněn a všechny jeho relace ukončeny. Tuto akci nelze vrátit.','Trvale smazat']
};
function openAction(u,action){
 const [title,description,label]=specs[action];pending={u,action};actionForm.reset();actionError.textContent='';
 document.getElementById('account-action-title').textContent=title;
 document.getElementById('account-action-name').textContent=u.username;
 document.getElementById('account-action-description').textContent=description;
 document.getElementById('account-action-role').hidden=action!=='user_role';
 actionForm.elements.role.disabled=action!=='user_role';actionForm.elements.role.value=u.role;
 for(const [name,show] of [['username',action==='user_rename'],['password',action==='reset_password'],['repeat',action==='reset_password']]){
  const field=actionForm.elements[name];document.getElementById('account-action-'+name).hidden=!show;field.disabled=!show;field.required=show;
 }
 if(action==='user_rename')actionForm.elements.username.value=u.username;
 actionForm.querySelector('[type=submit]').textContent=label;actionDialog.showModal();
}
function button(label,fn,cls='account-menu-action'){const b=document.createElement('button');b.type='button';b.className=cls;b.textContent=label;b.onclick=fn;return b;}
async function users(){
 const d=await api('action=users'),a=document.getElementById('accounts');a.replaceChildren();
 for(const u of d.rows){
  const self=String(u.id)===String(d.self_id),active=Number(u.active)===1;
  const row=document.createElement('tr');row.className='account-row';
  const identity=document.createElement('td');identity.className='account-identity';
  const name=document.createElement('strong');name.textContent=u.username+(self?' · Vy':'');
  const role=document.createElement('small');role.textContent=u.role==='admin'?'Administrátor':'Uživatel';identity.append(name,role);
  if(!active){const state=document.createElement('span');state.className='account-state';state.textContent='Neaktivní';identity.append(state);}
  const last=document.createElement('td');last.className='account-last';
  const stamp=String(u.last_login||''),match=stamp.match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/);
  last.textContent=match?Number(match[3])+'. '+Number(match[2])+'. '+match[1]+' · '+match[4]+':'+match[5]:stamp||'—';
  const password=document.createElement('td');
  if(self){const hint=document.createElement('span');hint.className='account-state';hint.textContent='—';password.append(hint);}
  else password.append(button('Reset hesla',()=>openAction(u,'reset_password'),'account-text-action'));
  const extra=document.createElement('td');extra.className='account-extra';
  const menu=document.createElement('details');menu.className='account-menu';
  const toggle=document.createElement('summary');toggle.className='ui-control';toggle.textContent='⋮';toggle.setAttribute('aria-label','Akce účtu '+u.username);
  const actions=document.createElement('div');actions.className='account-menu-items';
  const add=action=>actions.append(button(specs[action][0],()=>{menu.open=false;openAction(u,action);}));
  add('user_rename');
  if(!self)add('user_role');
  add('user_revoke');
  if(!self){add(active?'user_deactivate':'user_activate');add('user_delete');}
  menu.append(toggle,actions);extra.append(menu);row.append(identity,last,password,extra);a.append(row);
 }
}
document.getElementById('cancel-action').onclick=()=>{if(!busy)actionDialog.close();};
actionDialog.addEventListener('cancel',e=>{if(busy)e.preventDefault();});
actionDialog.addEventListener('close',()=>{pending=null;actionForm.reset();actionError.textContent='';});
actionForm.onsubmit=async e=>{
 e.preventDefault();if(!pending||busy)return;
 const {u,action}=pending,submit=actionForm.querySelector('[type=submit]');busy=true;submit.disabled=true;
 try{
  const body={id:String(u.id)};if(action==='user_role')body.role=actionForm.elements.role.value;
  if(action==='user_rename')body.username=actionForm.elements.username.value;
  if(action==='reset_password'){body.password=actionForm.elements.password.value;body.repeat=actionForm.elements.repeat.value;}
  if(action==='user_delete')body.confirm=true;
  const d=await api('action='+action,body);actionDialog.close();
  if(action==='user_revoke'&&String(u.id)===String((await api('action=me')).user?.id??'')){location.reload();return;}
  if(action==='user_revoke'&&!(await api('action=me')).user){location.replace('login/');return;}
  status.textContent=action==='user_delete'?'Účet byl smazán.':action==='reset_password'?'Nové heslo bylo uloženo.':'Změna byla uložena.';await users();
 }catch(x){if(actionDialog.open)actionError.textContent=x.message;else report(x);}
 finally{busy=false;submit.disabled=false;}
};
document.getElementById('new-account').onclick=()=>dialog.showModal();document.getElementById('cancel-account').onclick=()=>{if(!busy)dialog.close();};
dialog.addEventListener('cancel',e=>{if(busy)e.preventDefault();});
account.onsubmit=async e=>{e.preventDefault();if(busy)return;busy=true;const b=account.querySelector('[type=submit]');b.disabled=true;try{const d=await api('action=create_user',fields(account));status.textContent='Vygenerované heslo: '+d.password;account.reset();dialog.close();await users();}catch(x){report(x);}finally{busy=false;b.disabled=false;}};
document.addEventListener('pointerdown',e=>{for(const menu of document.querySelectorAll('.account-menu[open]'))if(!menu.contains(e.target))menu.open=false;});
document.addEventListener('keydown',e=>{if(e.key==='Escape')for(const menu of document.querySelectorAll('.account-menu[open]'))menu.open=false;});
users().catch(report);
})();
