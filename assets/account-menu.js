;(()=>{
'use strict';
const header=document.querySelector('header'), user=window.TramStatsAccess;
if(!header||!user?.username)return;
const menu=document.createElement('details');menu.className='ts-account-menu';
const toggle=document.createElement('summary');toggle.textContent=user.username+' ▾';menu.append(toggle);
const items=document.createElement('div');items.className='ts-account-items';
const change=document.createElement('button');change.type='button';change.textContent='Změnit heslo';
const logout=document.createElement('button');logout.type='button';logout.textContent='Odhlásit se';items.append(change,logout);menu.append(items);header.append(menu);
const dialog=document.createElement('dialog');dialog.className='ts-password-dialog';
dialog.innerHTML='<form><h2>ZMĚNA HESLA</h2><label>Současné heslo<input name="current" type="password" autocomplete="current-password" required></label><label>Nové heslo<input name="password" type="password" autocomplete="new-password" minlength="12" required></label><label>Nové heslo znovu<input name="repeat" type="password" autocomplete="new-password" required></label><p class="ts-password-status" role="status"></p><div class="ts-password-actions"><button type="button" class="ui-control" data-cancel>Zrušit</button><button type="submit" class="ui-control is-primary">Uložit heslo</button></div></form>';
document.body.append(dialog);
const form=dialog.querySelector('form'),status=dialog.querySelector('[role=status]'),submit=form.querySelector('[type=submit]');
let busy=false;
async function post(action,body){const r=await fetch('/tramstats/api/?action='+action,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});const d=await r.json();if(!r.ok||!d.ok)throw Error(d.error||'Požadavek se nezdařil.');return d;}
change.onclick=()=>{menu.open=false;form.reset();status.textContent='';dialog.showModal();};
dialog.querySelector('[data-cancel]').onclick=()=>{if(!busy)dialog.close();};
dialog.addEventListener('cancel',e=>{if(busy)e.preventDefault();});
dialog.addEventListener('close',()=>{form.reset();status.textContent='';toggle.focus();});
form.onsubmit=async e=>{e.preventDefault();if(busy)return;const data=Object.fromEntries(new FormData(form));if(data.password!==data.repeat){status.textContent='Nová hesla se neshodují.';return;}busy=true;submit.disabled=true;try{await post('change_password',data);form.reset();status.textContent='Heslo bylo změněno.';}catch(err){status.textContent=err.message;}finally{busy=false;submit.disabled=false;}};
logout.onclick=async()=>{logout.disabled=true;try{await post('logout',{});try{for(const key of Object.keys(sessionStorage))if(key.startsWith('tramstats-'))sessionStorage.removeItem(key);}catch{}const target=window.TramStatsReturn.publicReturn(location.href,location.origin,user.cutoff);try{sessionStorage.setItem('tramstats-logout-notice','1');}catch{}location.replace(user.publicPreview?target:'/tramstats/login/');}catch(err){alert(err.message);logout.disabled=false;}};
document.addEventListener('pointerdown',e=>{if(!menu.contains(e.target))menu.open=false;});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&menu.open){menu.open=false;toggle.focus();}});
})();
