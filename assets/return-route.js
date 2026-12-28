;(()=>{
'use strict';
const base='/tramstats/';
function publicReturn(raw,origin,cutoff){
 const fallback=base+'smeny/';
 if(typeof raw!=='string'||!raw||/[\\\\\u0000-\u001f]/.test(raw))return fallback;
 let u;try{u=new URL(raw,origin+base);}catch{return fallback;}
 if(u.origin!==origin||!u.pathname.startsWith(base))return fallback;
 let p=u.pathname.slice(base.length);
 if(/^smena\/\d{8}\/upravit\/?$/.test(p))p=p.replace(/\/upravit\/?$/,'/');
 if(/^smena\/\d{8}\/?$/.test(p)){const d=p.slice(6,14);if(cutoff&&d>=cutoff.replaceAll('-',''))return fallback;}
 else if(!/^(?:smeny|vozy|statistiky|kalendar)\/?$|^vuz\/[A-Za-z0-9._-]+\/?$/.test(p))return fallback;
 return base+p.replace(/\/?$/,'/')+u.search;
}
window.TramStatsReturn={publicReturn};
})();
