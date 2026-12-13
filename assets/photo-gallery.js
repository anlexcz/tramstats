'use strict';
(function(){
  const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const safeUrl=url=>{try{const p=new URL(url,document.baseURI||location.href);return ['https:','http:'].includes(p.protocol)?p.href:null;}catch{return null;}};
  const imageUrl=photo=>{
    const variant=(photo.variants||[]).find(v=>v.kind==='web')||(photo.variants||[]).find(v=>v.kind==='thumb');
    if(variant?.file){
      const url=safeUrl(variant.file);if(url)return url;
    }
    return null;
  };
  const normalize=photos=>{
    const seen=new Set();
    return (photos||[]).filter(p=>p?.id&&!seen.has(String(p.id))&&seen.add(String(p.id))).sort((a,b)=>String(b.takenAt||'').localeCompare(String(a.takenAt||''))||String(b.id).localeCompare(String(a.id),undefined,{numeric:true}));
  };
  function markup(photos,{label='Fotografie',scope='photo'}={}){
    const items=normalize(photos);
    if(!items.length)return '';
    return '<section class="ts-photos data-panel panel-padded" aria-label="'+esc(label)+'">'+
      '<header class="ts-photos-head"><strong>'+esc(label)+'</strong><span>'+items.length+' '+(items.length===1?'fotografie':'fotografií')+'</span></header>'+
      '<div class="ts-photos-grid" tabindex="0" aria-label="Procházení fotografií">'+items.map((p,i)=>{
        const src=imageUrl(p),original=safeUrl(p.originalFile);
        const v=(p.variants||[]).find(v=>v.kind==='web')||(p.variants||[]).find(v=>v.kind==='thumb');
        const ratio=v?.width>0&&v?.height>0?Math.max(.35,Math.min(3,v.width/v.height)):4/3;
        const caption=p.takenAt?esc(p.takenAt.replace('T',' ')):'Čas neuveden';
        const title=esc(p.description||'Fotografie '+(i+1));
        return '<figure class="ts-photo-card" id="'+esc(scope+'-'+String(p.id).replace(/[^a-zA-Z0-9_-]/g,'_'))+'" style="--photo-ratio:'+ratio+'">'+
          (src?'<a href="'+esc(original||src)+'" target="_blank" rel="noopener noreferrer" class="ts-photo-frame" aria-label="Otevřít originál">'+
            '<img loading="lazy" decoding="async" src="'+esc(src)+'" alt="'+title+'" onerror="this.hidden=true;this.nextElementSibling.hidden=false">'+
            '<span class="ts-photo-unavailable" hidden>Náhled není dostupný<br>Otevřít originál</span></a>':
            '<a href="'+esc(original||'#')+'" target="_blank" rel="noopener noreferrer" class="ts-photo-frame ts-photo-unavailable">Otevřít originál</a>')+
          '<figcaption><span>'+caption+'</span>'+(p.stopName?'<small>'+esc(p.stopName)+'</small>':'')+(p.description?'<small>'+title+'</small>':'')+'</figcaption></figure>';
      }).join('')+'</div>'+(items.length>1?'<div class="ts-photos-controls"><button type="button" class="ui-control" data-gallery-step="-1" aria-label="Předchozí fotografie">←</button><span class="ts-photos-counter" aria-live="polite">1 / '+items.length+'</span><button type="button" class="ui-control" data-gallery-step="1" aria-label="Další fotografie">→</button></div>':'')+'</section>';
  }
  document.addEventListener('click',event=>{
    const button=event.target.closest('[data-gallery-step]');
    if(!button)return;
    const section=button.closest('.ts-photos');
    const track=section?.querySelector('.ts-photos-grid');
    const cards=[...(track?.querySelectorAll('.ts-photo-card')||[])];
    if(!cards.length)return;
    const current=Number(section.dataset.galleryIndex||0);
    const next=Math.min(cards.length-1,Math.max(0,current+Number(button.dataset.galleryStep)));
    section.dataset.galleryIndex=String(next);
    track.scrollTo({left:cards[next].offsetLeft-cards[0].offsetLeft,behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});
    const counter=section.querySelector('.ts-photos-counter');
    if(counter)counter.textContent=(next+1)+' / '+cards.length;
  });
  // Update position for touch, trackpad and keyboard scrolling as well as buttons.
  document.addEventListener('scroll',event=>{
    const track=event.target;
    if(!track?.matches?.('.ts-photos-grid'))return;
    const section=track.closest('.ts-photos'),cards=[...track.querySelectorAll('.ts-photo-card')];
    if(!cards.length)return;
    const left=track.getBoundingClientRect().left;
    let index=0,distance=Infinity;
    cards.forEach((card,i)=>{const d=Math.abs(card.getBoundingClientRect().left-left);if(d<distance){index=i;distance=d;}});
    if(track.scrollLeft>0&&track.scrollLeft+track.clientWidth>=track.scrollWidth-2)index=cards.length-1;
    section.dataset.galleryIndex=String(index);
    const counter=section.querySelector('.ts-photos-counter');if(counter)counter.textContent=(index+1)+' / '+cards.length;
  },true);
  function showPhoto(id){
    const node=document.getElementById(id);
    if(!node)return false;
    const section=node.closest('.ts-photos');
    const cards=[...(section?.querySelectorAll('.ts-photo-card')||[])];
    const index=cards.indexOf(node);
    if(index>=0){
      section.dataset.galleryIndex=String(index);
      const counter=section.querySelector('.ts-photos-counter');
      if(counter)counter.textContent=(index+1)+' / '+cards.length;
    }
    node.scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth',block:'nearest',inline:'nearest'});
    node.querySelector('a')?.focus({preventScroll:true});
    return true;
  }
  window.TramStatsPhotos={markup,imageUrl,showPhoto};
})();
