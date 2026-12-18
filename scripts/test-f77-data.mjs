import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
const source=fs.readFileSync(new URL('../assets/data.js',import.meta.url),'utf8');
for(const isPublic of [true,false]){
  const urls=[];let storageTouched=false;
  const window={TramStatsAccess:{public:isPublic},dispatchEvent(){}};
  const context=vm.createContext({window,location:{pathname:'/tramstats/smeny/'},AbortController,CustomEvent:class{},setTimeout,clearTimeout,console,
    sessionStorage:{getItem(){storageTouched=true;throw Error('unexpected storage read')},setItem(){storageTouched=true;throw Error('unexpected storage write')}},
    fetch:async (url,options)=>{
      assert.ok(url.startsWith('/tramstats/api/'));
      assert.equal(options.cache,'no-store');
      urls.push(url);
      return {ok:true,json:async()=>url.includes('action=me')?{user:isPublic?null:{role:'admin'}}:{ok:true,rows:[]}};
    }});
  vm.runInContext(source,context);
  await window.TramStatsData.load();
  assert.equal(urls.some(x=>x.includes('table=breaks')),!isPublic);
  assert.equal(urls.some(x=>x.includes('table=shift_courses')),!isPublic);
  assert.ok(urls.some(x=>x.includes('table=photos')));
  assert.equal(storageTouched,false);
  console.log('PASS '+(isPublic?'public':'authenticated')+' local API, no browser data cache');
}
