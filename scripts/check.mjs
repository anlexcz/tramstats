import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';

const root=new URL('../',import.meta.url);
const read=file=>fs.readFileSync(new URL(file,root),'utf8');
const exists=file=>fs.existsSync(new URL(file,root));

const sharedCtx=vm.createContext({window:{addEventListener(){}},document:{body:{matches(){return false}},querySelector(){return null}},location:{pathname:'/tramstats/'},Intl,Date,Number,Math});
vm.runInContext(read('assets/shared.js'),sharedCtx);
const shared=sharedCtx.window.TramStatsShared;
assert.equal(shared.metricText(shared.measure([null,null])),'—');
assert.equal(shared.metricText(shared.measure([0,0])),'0 km');
assert.equal(shared.metricText(shared.measure([12,null])),'≥ 12 km');
assert.equal(shared.metricText(shared.measure([null]),'time'),'—');
assert.equal(shared.metricText(shared.measure([60,null]),'time'),'≥ 1:00');
assert.equal(shared.isWorkingShift({actualShift:'R',shiftType:{category:'work',allow_ss:1},parts:[]}),true);
assert.equal(shared.isWorkingShift({actualShift:'ON',shiftType:{category:'work',allow_ss:0}}),false);
assert.equal(shared.isWorkingShift({actualShift:null,plannedShift:'R'}),false);
assert.equal(shared.measureMetrics([{value:120,complete:false},{value:60,complete:true}]).value,180);
assert.equal(shared.measureMetrics([{value:120,complete:false}]).complete,false);
const dataCtx=vm.createContext({window:{},sessionStorage:{getItem(){return null},setItem(){},removeItem(){}},fetch:async()=>{throw new Error('not used')},AbortController,Date,Set,Map,Number,String,Object,Math,JSON,Promise,setTimeout,clearTimeout});
vm.runInContext(read('assets/data.js'),dataCtx);
const dataApi=dataCtx.window.TramStatsData;
assert.equal(dataApi.TABLES.join(','),'shifts,shift_parts,shift_part_lines,vehicles,depots,lines,shift_types');
const raw={
  shifts:[{date:'2026-01-01',shift_type:'N',depot:'KO',split_seq:'',note:''}],
  shift_parts:[{shift_date:'2026-01-01',part_no:1,course:'109',order_no:'7',vehicle_type:'T3',front_vehicle:'8151',rear_vehicle:'8185',start_time:'23:00',end_time:'01:00',start_day_offset:0,km:'30',note:'Test'}],
  shift_part_lines:[{shift_date:'2026-01-01',part_no:1,seq:1,line:'6',km:'10'},{shift_date:'2026-01-01',part_no:1,seq:2,line:'34',km:'20'}],
  vehicles:[{id:'8151',type:'T3R.P',family:'T3'},{id:'8185',type:'T3R.P',family:'T3'}],
  depots:[{code:'KO',name:'Kobylisy'}],
  lines:[{code:'6',alias:'',name:''},{code:'34',alias:'',name:''}],
  shift_types:[{code:'N',name:'Noční'}]
};
raw.photos=[{id:'1',original_file:'/tramstats/media/photos/1/orig'},{id:'2',original_file:'/tramstats/media/photos/2/orig'}];
raw.shift_photos=[{shift_date:'2026-01-01',photo_id:'1'}];
raw.shift_part_photos=[{shift_date:'2026-01-01',part_no:1,photo_id:'1'},{shift_date:'2026-01-01',part_no:1,photo_id:'2'}];
const db=dataApi.normalize(raw);
assert.equal(db.shifts[0].photos.map(p=>p.id).join(','),'1,2');
assert.equal(db.shifts[0].parts[0].photos.length,2);
assert.doesNotMatch(read('assets/data.js'),/TramStatsPhotoManifest|TramStatsPhotoSnapshot/);
assert.equal(db.shifts[0].parts[0].line,'6+34');
assert.equal(db.shifts[0].parts[0].lineParts.map(x=>x.km).join(','),'10,20');
assert.equal(db.shifts[0].parts[0].frontVehicleMeta.type,'T3R.P');
assert.equal(db.minDate,'2026-01-01');
assert.equal(db.maxDate,'2026-01-01');

const domainCtx=vm.createContext({window:{},Set,Map,Number,String,Object,Math});
vm.runInContext(read('assets/shift-domain.js'),domainCtx);
const domain=domainCtx.window.TramStatsShiftDomain;
const part=(partNo,start,end,line,{course=null,order=null,offset=0}={})=>({partNo:String(partNo),start,end,line,course,order,startDayOffset:offset});
assert.equal(domain.durationMinutes({actualShift:'R',parts:[part(1,'08:00','10:00','10'),part(2,'10:30','12:00','10')]}),240);
assert.equal(domain.durationMinutes({actualShift:'N',parts:[part(1,'23:00','01:00','10')]}),120);
const split={actualShift:'Š',splitSeq:2,parts:[part(1,'05:00','07:00','30',{course:'223'}),part(2,'07:20','09:00','30',{course:'223'}),part(3,'14:00','16:00','24',{course:'17'}),part(4,'16:30','18:00','24',{course:'17'})]};
assert.equal(domain.blocks(split).map(x=>x.key).join(','),'morning,afternoon');
assert.equal(domain.durationMinutes(split),480);
assert.equal(domain.durationMetric({...split,splitSeq:null}).complete,false);
assert.equal(domain.durationMetric({...split,splitSeq:null}).value,430);
assert.equal(domain.durationMinutes({actualShift:'R',parts:[part(1,'08:00',null,'10'),part(2,'10:00','12:00','10')]}),120);
const reserve={actualShift:'R',parts:[part(1,'06:00','07:00','Z'),part(2,'07:00','09:00','10',{order:'7'}),part(3,'09:00','10:00','Z')]};
assert.equal(domain.performanceRows(reserve)[0].badges.map(x=>x.label).join(','),'Záloha,10/7');
const hidden={actualShift:'R',parts:[part(1,'05:00','06:00','MJ'),part(2,'06:00','10:00','16',{order:'12'}),part(3,'10:00','11:00','JP')]};
assert.equal(domain.performanceRows(hidden)[0].badges.map(x=>x.label).join(','),'16/12');
const multiLineCourse={actualShift:'R',parts:[part(1,'08:00','09:00','6',{course:'223'}),part(2,'09:00','10:00','34',{course:'223'})]};
assert.equal(domain.performanceRows(multiLineCourse)[0].badges.map(x=>x.label).join(','),'6+34/223');

const vehicleCtx=vm.createContext({window:{TramStatsShared:shared},Date,Set,Map,Number,String,Object,Math,Array});
vm.runInContext(read('assets/vehicle-domain.js'),vehicleCtx);
const vehicleDomain=vehicleCtx.window.TramStatsVehicleDomain;
const vehicleRows=vehicleDomain.occurrences(db,'8151');
assert.equal(vehicleRows.length,1);
assert.equal(vehicleRows[0].performance,'6+34/7'); // Individual part uses order; compact grouped overview uses course.
assert.equal(vehicleDomain.summary([{km:null,duration:null}]).duration,null);
assert.equal(vehicleDomain.summary([{km:20,duration:60},{km:null,duration:null}]).kmMetric.complete,false);
assert.equal(vehicleRows[0].duration,120);
assert.equal(vehicleRows[0].km,30);
assert.equal(vehicleDomain.summary(vehicleRows).count,1);
assert.equal(vehicleDomain.summary(vehicleRows).km,30);
assert.equal(vehicleDomain.yearly(vehicleRows)[0].year,'2026');

const statsCtx=vm.createContext({window:{TramStatsShared:shared,TramStatsShiftDomain:domain,TramStatsVehicleDomain:vehicleDomain}});
vm.runInContext(read('assets/statistics-domain.js'),statsCtx);
const stats=statsCtx.window.TramStatsStatisticsDomain;
const ag=stats.aggregate(db.shifts);
assert.equal(ag.km.value,30);
assert.equal(ag.familyMap.get('T3').kmItems.join(','),'30');
assert.equal(ag.vehicles,2);
assert.equal(ag.lineMap.get('6').kmItems[0],10);
assert.equal(stats.previousYearDate('2024-02-29'),'2023-02-28');
const missing=stats.aggregate([...db.shifts,{date:'2026-02-01',actualShift:'R',parts:[]}]);
assert.equal(missing.shifts,2);
assert.equal(missing.km.complete,false);
assert.equal(stats.cumulativeMonths(missing)[1].complete,false);
const mixed=stats.aggregate([{...db.shifts[0],parts:[{...db.shifts[0].parts[0],rearVehicleMeta:{family:'KT'}}]}]);
assert.equal(mixed.km.value,30);
assert.equal(mixed.familyMap.get('T3').kmItems[0],null);
assert.equal(mixed.familyMap.get('KT').vehicles.size,1);
let appCode=read('assets/app.js');
appCode+='\nglobalThis.api={groups,worked,sumKm,state};';
const appCtx=vm.createContext({Intl,Date,Set,Map,Number,String,Object,Math,JSON,console,sessionStorage:{getItem(){return null}},window:{TramStatsShared:shared,addEventListener(){}},document:{querySelector(){return null},addEventListener(){}},location:{pathname:'/tramstats/'}});
vm.runInContext(appCode,appCtx);
const {api}=appCtx;
const grouped=api.groups(db.shifts);
assert.equal(grouped.lines['6'].km,10);
assert.equal(grouped.lines['34'].km,20);
assert.equal(grouped.types['T3R.P'].km,30);
assert.equal(api.sumKm([{km:null}]),null);
assert.equal(api.groups([{parts:[{vehicleType:'14T',km:null,lineParts:[{line:'17',km:null}]}]}]).lines['17'].km,null);
assert.equal(Object.keys(grouped.vehicles).sort().join(','),'8151,8185');
assert.equal(api.sumKm(db.shifts[0].parts),30);
assert.equal(api.worked({actualShift:'V',parts:[]}),false);
assert.equal(api.worked({actualShift:'SD',parts:[{}]}),false);


const suite=process.argv[2]||'all';
const selected=name=>suite==='all'||suite===name;
if(selected('routes')){
const runtimeFiles=[
  'assets/data.js','assets/shift-domain.js','assets/vehicle-domain.js','assets/app.js','assets/dashboard-v2.js',
  'assets/shared.js','assets/shifts-page.js','assets/shifts-date-range.js','assets/shift-detail.js',
  'assets/vehicles-page.js','assets/vehicle-detail.js','assets/vehicle-links.js','assets/photo-gallery.js','assets/statistics-domain.js','assets/statistics.js',
  'assets/app.css','assets/components.css','assets/dashboard-v2.css','assets/shifts-page.css','assets/shifts-date-range.css',
  'assets/detail-layout.css','assets/shift-detail.css','assets/vehicles-page.css','assets/vehicle-detail.css','assets/photo-gallery.css','assets/statistics.css',
  'index.html','smeny/index.html','vozy/index.html','statistiky/index.html','smena/20261023/index.html','404.html'
];
for(const file of runtimeFiles){
  assert.equal(exists(file),true,`Missing runtime file: ${file}`);
  if(file.endsWith('.js'))new Function(read(file));
}

const removedFiles=[
  'stats/index.html','vehicles/index.html','shifts/detail/index.html','shifts/index.html','assets/vehicle-icons.js',
  'assets/live-source.js','assets/shifts-v2.js','assets/shifts-v2.css',
  'assets/shifts-v3-controls.js','assets/shifts-v3-controls.css',
  'assets/shifts-v4-list.js','assets/shifts-v4-list.css',
  'assets/shifts-v5-layout.css','assets/shifts-v6-date-range.js','assets/shifts-v6-date-range.css',
  'assets/shifts-polish.js','assets/shifts-polish.css'
];
for(const file of removedFiles)assert.equal(exists(file),false,`Legacy file still exists: ${file}`);

const coreCode=read('assets/app.js');
assert.doesNotMatch(coreCode,/\bstats\b|detailHTML|partHTML|modal\(|showModal|vehicle-sort|stats\/|shifts\/detail\//);
assert.match(coreCode,/vehicles:'Vozy'/);
assert.match(read('assets/shared.js'),/vehicles','Vozy','vozy\//);
const dashboardCode=read('assets/dashboard-v2.js');
assert.match(dashboardCode,/TramStatsShiftDomain/);
assert.match(dashboardCode,/durationMinutes/);
assert.match(dashboardCode,/currentFrom=dayShift\(currentTo,-29\)/,'Aktuální dashboard okno musí mít 30 kalendářních dní.');
assert.match(dashboardCode,/previousTo=dayShift\(currentFrom,-1\)/,'Srovnávací období musí bez mezery předcházet aktuálnímu oknu.');
assert.match(dashboardCode,/previousFrom=dayShift\(previousTo,-29\)/,'Srovnávací dashboard okno musí mít také 30 dní.');
assert.doesNotMatch(dashboardCode,/percentage|percent|toFixed\([^)]*\).*%/i,'Trendová logika nemá používat procentní změny.');
const shiftsCode=read('assets/shifts-page.js');
assert.match(shiftsCode,/TramStatsShiftDomain/);
assert.doesNotMatch(shiftsCode,/shifts\/detail\/|RETURN_KEY|saveReturnState|tramstats-shifts-return-state|function shiftBlocks\(/);
const vehiclePageCode=read('assets/vehicles-page.js');
assert.match(vehiclePageCode,/TramStatsVehicleDomain/);
assert.match(vehiclePageCode,/vuz\/\$\{encodeURIComponent\(vehicle\.id\)\}/);
const vehicleDetailCode=read('assets/vehicle-detail.js');
assert.match(vehicleDetailCode,/TramStatsVehicleDomain/);
assert.match(vehicleDetailCode,/vehicle-history-year-start/);
assert.match(vehicleDetailCode,/První výkon/);
assert.match(vehicleDetailCode,/Poslední výkon/);
const shiftDetailCode=read('assets/shift-detail.js');
// Vehicle links are verified against rendered HTML below.
const dynamicRouter=read('404.html');
for(const [route,domain,renderer] of [
  ['smena','shift-domain','shift-detail'],
  ['vuz','vehicle-domain','vehicle-detail']
]){
  assert.ok(dynamicRouter.includes('\\/'+route+'\\/'));
  const dependency=dynamicRouter.indexOf('<script src="assets/'+domain+'.js');
  assert.ok(dependency>=0&&dependency<dynamicRouter.indexOf("s.src='assets/"+renderer+".js"));
}

// Shared references must use one cache key across entry points.
const assetVersions=new Map();
for(const page of ["index.html","404.html","smena/20261023/index.html","smeny/index.html","statistiky/index.html","vozy/index.html","backend/public/admin-audit.html","backend/public/admin-dictionaries.html","backend/public/admin-import.html","backend/public/admin-users.html","backend/public/admin.html","backend/public/calendar.html","backend/public/login.html","backend/public/photo-library.html","backend/public/shift-form.html"]){
  for(const [,path,version] of read(page).matchAll(/(assets\/[\w.-]+\.(?:css|js))(?:\?v=([\w.-]+))?/g)){
    assert.ok(version,page+' odkazuje bez verze na '+path);
    assert.ok(exists(path)||exists('backend/public/'+path),page+' odkazuje na neexistující '+path);
    if(assetVersions.has(path))assert.equal(version,assetVersions.get(path),page+' používá jinou verzi '+path);
    assetVersions.set(path,version);
  }
}

// The dedicated static detail must use the same shell/router as dynamic dates.
assert.equal(read('smena/20261023/index.html'),read('404.html'));
assert.match(read('index.html'),/http-equiv="refresh" content="0;url=smeny\/"/);
assert.match(read('index.html'),/href="smeny\/"/);
for(const file of ['smeny/index.html','vozy/index.html','404.html']){
  assert.match(read(file),/assets\/shared.js/);
  assert.doesNotMatch(read(file),/footer-v2.js/);
}

}
if(selected('dashboard')){
// Exercise dashboard rendering rather than relying only on source patterns.
appCtx.window.TramStatsShiftDomain=domain;
appCtx.document.querySelectorAll=()=>[];
vm.runInContext(read('assets/dashboard-v2.js'),appCtx);
const yesterday=new Date();yesterday.setDate(yesterday.getDate()-1);
const iso=[yesterday.getFullYear(),String(yesterday.getMonth()+1).padStart(2,'0'),String(yesterday.getDate()).padStart(2,'0')].join('-');
api.state.shifts=[{date:iso,actualShift:'R',parts:[{start:'06:00',end:'08:00',km:12,line:'17',lineParts:[{line:'17',km:12}]},{start:null,end:null,km:null,line:'17',lineParts:[{line:'17',km:null}]}]}];
const dashboardHTML=appCtx.window.dashboard();
assert.ok(dashboardHTML.includes('data-shift-date="'+iso+'"'));
assert.ok(dashboardHTML.includes('≥ 12 km'));
assert.ok(dashboardHTML.includes('Srovnání není úplné'));
assert.equal(domain.durationMetric({parts:[part(1,'08:00',null,'10'),part(2,'10:00','12:00','10')]}).complete,false);
console.log('PASS: unknown/partial metrics, dashboard links, shared shell');


}
if(selected('list')){
// Save/restore real list state through the app lifecycle with a fresh context.
function listContext(path,saved=null,referrer='',navigation='navigate'){
  const memory=new Map(saved?[[`tramstats-list-v1:${path==='shifts'?'shifts':'vehicles'}`,JSON.stringify(saved)]]:[]);
  const handlers={};
  const ctx=vm.createContext({Intl,Date,Set,Map,Number,String,Object,Math,JSON,console,
    sessionStorage:{getItem:key=>memory.get(key)||null,setItem:(key,value)=>memory.set(key,value)},
    window:{TramStatsShared:shared,scrollY:640,addEventListener:(name,fn)=>handlers[name]=fn},
    document:{referrer,querySelector(){return null},addEventListener(){}},URL,performance:{getEntriesByType:()=>[{type:navigation}]},location:{href:`https://example.test/tramstats/${path==='shifts'?'smeny':'vozy'}/`,pathname:`/tramstats/${path==='shifts'?'smeny':'vozy'}/`}});
  vm.runInContext(appCode,ctx);
  return {ctx,memory,handlers};
}
const savedList=listContext('shifts',{values:{query:'9170',type:'Š',pageSize:50,visibleCount:100,workOnly:true},scroll:640});
assert.equal(savedList.ctx.api.state.query,'9170');
assert.equal(savedList.ctx.api.state.visibleCount,100);
savedList.handlers.pagehide();
assert.equal(JSON.parse(savedList.memory.get('tramstats-list-v1:shifts')).scroll,640);
const savedVehicles=listContext('vehicles',{values:{vehicleQuery:'9170',vehicleFamily:'14T',vehiclePeriod:'2022'},scroll:300},'https://example.test/tramstats/vuz/9170/');
assert.equal(savedVehicles.ctx.api.state.vehiclePeriod,'2022');
const invalidList=listContext('shifts',{values:{query:{bad:true},pageSize:-1,visibleCount:1e10},scroll:'bad'});
assert.equal(invalidList.ctx.api.state.query,'');
assert.equal(invalidList.ctx.api.state.pageSize,25);
console.log('PASS: list filters, paging and scroll persistence');


}
if(selected('detail')){
// Render both detail pages against data fixtures, including split and unknown values.
async function detailHTML(file,path,fixture){
  const root={innerHTML:'',addEventListener(){},querySelector(selector){return selector==='#shift-back'&&this.innerHTML.includes('id="shift-back"')?{addEventListener(){}}:null}},status={textContent:''};
  const ctx=vm.createContext({Intl,Date,Set,Map,Number,String,Object,Math,Array,
    window:{TramStatsShared:shared,TramStatsShiftDomain:domain,TramStatsVehicleDomain:vehicleDomain,TramStatsData:{load:async()=>fixture}},
    document:{querySelector:selector=>selector==='#status'?status:root,addEventListener(){},title:''},location:{pathname:path}});
  vm.runInContext(read(file),ctx);
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(status.textContent,'');
  return root.innerHTML;
}
const singleHTML=await detailHTML('assets/shift-detail.js','/tramstats/smena/20260101/',db);
assert.equal([...singleHTML.matchAll(/30 km/g)].length,2);
assert.match(singleHTML,/23:00–01:00/);
assert.match(singleHTML,/6\+34(?:<[^>]+>)*\/7/);
assert.match(singleHTML,/href="vuz\/8151\/"/);
assert.match(singleHTML,/>Test</);
assert.match(singleHTML,/Průběh směny/);
assert.match(singleHTML,/class="shift-part/);
assert.match(singleHTML,/class="shift-duration/);
assert.match(singleHTML,/class="shift-km/);
assert.match(singleHTML,/class="shift-summary-table/);
const splitDB={...db,shifts:[{...split,date:'2026-01-01'}]};
const splitHTML=await detailHTML('assets/shift-detail.js','/tramstats/smena/20260101/',splitDB);
assert.ok(splitHTML.includes('8:00'));
assert.ok(splitHTML.includes('Šejdrpauza'));
assert.ok(splitHTML.includes('Údaj není známý'));
const vehicleHTML=await detailHTML('assets/vehicle-detail.js','/tramstats/vuz/8151/',db);
assert.ok(vehicleHTML.includes('30 km'));
assert.ok(vehicleHTML.includes('6+34/7'));
assert.match(vehicleHTML,/entity-history-row/);
assert.match(read('assets/detail-layout.css'),/entity-history-row/);
assert.match(read('assets/shift-detail.js'),/shift-summary-table/);
assert.match(read('assets/photo-gallery.js'),/showPhoto/);
console.log('PASS: shift and vehicle detail rendering');

// Statistics smoke checks: page entry point, module dependencies and navigation.
assert.ok(exists('statistiky/index.html'));
assert.ok(exists('assets/statistics.js'));
assert.ok(exists('assets/statistics.css'));
assert.match(read('statistiky/index.html'), /assets\/statistics\.js/);
assert.match(read('assets/shared.js'), /\['statistics','Statistiky','statistiky\/'\]/);
assert.match(read('assets/statistics-domain.js'), /const nonLines=new Set/);
assert.match(read('assets/statistics-domain.js'), /Shared\.measureMetrics\(w\.map\(timeOf\)\)/);

assert.match(read('assets/shared.js'), /\['statistics','Statistiky','statistiky\/'\]/);
assert.match(read('assets/shift-detail.js'), /tab=lines&period=all/);
for(const tab of ['years','lines','pairs'])assert.ok(vehicleHTML.includes('data-vehicle-tab="'+tab+'"'));
assert.match(vehicleHTML,/data-href="smena\/20260101\/"/);
assert.match(read('assets/dashboard-v2.js'), /tab=depots/);
assert.match(read('assets/statistics.js'), /data-heat-year/);
assert.doesNotMatch(read('assets/statistics.js'), /data-milestone|family-history-chart/);
assert.match(read('assets/statistics.js'), /s\.date<today/);
assert.match(read('smeny/index.html'), /assets\/shared\.js/);
assert.equal(exists('shifts/index.html'),false);
assert.match(read('assets/shared.js'), /'shifts','Směny','smeny\//);
assert.match(read('assets/app.js'), /path==='smeny'/);
for(const path of ['assets/dashboard-v2.js','assets/statistics.js','assets/shift-detail.js'])assert.doesNotMatch(read(path), /href="shifts\//);
assert.match(read('vozy/index.html'), /assets\/shared\.js/);
console.log('PASS: statistics navigation and cross-link integrity');


}
if(selected('statistics')){
// F5 final regression: coverage, positive mileage minimum and leap alignment.
const auditRows=[{date:'2026-01-01',actualShift:'R',parts:[{partNo:1,km:0,start:'04:00',end:'12:00'}]},{date:'2026-01-02',actualShift:'R',parts:[{partNo:1,km:10,start:'20:00',end:'02:00'}]},{date:'2026-01-03',actualShift:'R',parts:[{partNo:1,km:null,start:'04:00',end:'12:00'}]},{date:'2026-01-04',actualShift:'R',parts:[{partNo:1,km:10,start:'04:00',end:'12:00'}]}];
const auditAg=stats.aggregate(auditRows),auditRecords=stats.recordAnalysis(auditAg,'2026-01-01','2026-01-15');
assert.equal(auditRecords.day.find(x=>x.label==='Nejnižší nájezd').value,10);
assert.equal(auditRecords.day.find(x=>x.label==='Nejnižší nájezd').entries.length,2);
assert.equal(auditRecords.timing.find(x=>x.key==='end').value,1560);
assert.equal(stats.withCoverage(auditAg,'2026-01-01','2026-01-05').missingDays,1);
assert.equal(stats.withCoverage(auditAg,'2026-01-01','2026-01-05').km.complete,false);
assert.equal(stats.withCoverage(stats.aggregate([{date:'2026-01-01',actualShift:'V',parts:[]}]),'2026-01-01','2026-01-01').km.value,0);
assert.equal(stats.series(auditAg,'2026-01-02','2026-01-02','month','km')[0].value,10);
assert.equal(stats.alignComparison([{key:'2024-02-28'},{key:'2024-02-29'},{key:'2024-03-01'}],[{key:'2023-02-28',value:1},{key:'2023-03-01',value:2}],'day',true).map(x=>x?.value).join(','),'1,,2');
assert.equal(stats.calendarDays({rows:[]},'2024-01-01','2024-12-31','2024','2025-01-01').length,366);
assert.doesNotMatch(read('assets/statistics-domain.js'),/function (milestones|careerProgress|familyHistory)\(/);
console.log('PASS: final statistics coverage, comparison, records and calendar regressions');

// Reserve combined with training and other work is not a driving departure.
const reserveAuditRows=[{"date":"2021-09-14","actualShift":"O","parts":[{"partNo":1,"line":"Z","start":"13:00","end":"16:00","km":null},{"partNo":2,"line":"Š","start":"16:00","end":"20:00","km":null},{"partNo":3,"line":"JP","start":"20:00","end":"21:00","km":null}]},{"date":"2021-09-15","actualShift":"R","parts":[{"partNo":1,"line":"Z","start":"06:00","end":"07:00","km":0},{"partNo":2,"line":"10","start":"07:00","end":"09:00","km":10}]},{"date":"2021-09-16","actualShift":"V","parts":[]},{"date":"2021-09-17","actualShift":"VVS","parts":[]},{"date":"2021-09-18","actualShift":"PN","parts":[]},{"date":"2021-09-19","actualShift":"SD","parts":[]},{"date":"2021-09-20","actualShift":"X","shiftType":{"category":"free","display_name":"Překážka – Covid-19"},"parts":[]},{"date":"2021-09-21","actualShift":"R","parts":[{"partNo":1,"line":"Z","start":"06:00","end":"07:00","km":0},{"partNo":2,"line":"10","start":"07:00","end":"09:00","km":null}]}];
const reserveAudit=stats.shiftAnalysis(stats.aggregate(reserveAuditRows));
assert.equal(reserveAudit.reserve.only,1);
assert.equal(reserveAudit.reserve.withDrive,1);
assert.equal(reserveAudit.reserve.unknown,1);
assert.equal(reserveAudit.reserve.minutes.reduce((a,b)=>a+b,0),300);
assert.equal(reserveAudit.types.get('Volno').count,2);
assert.equal(reserveAudit.types.get('Nemoc').count,2);
assert.equal(reserveAudit.types.get('Ostatní volno').count,1);

}

// Editor must use the current dictionary API, not the retired generic reader.
{const editorSource=read('assets/shift-form.js');assert.ok(editorSource.includes('action=dictionaries&entity='));assert.ok(!editorSource.includes('action=records&entity='));}

{const ctx=vm.createContext({window:{},URL});vm.runInContext(read('assets/return-route.js'),ctx);const f=ctx.window.TramStatsReturn.publicReturn,o='https://example.test';assert.equal(f(o+'/tramstats/smena/20261219/upravit/',o,'2026-12-27'),'/tramstats/smena/20261219/');for(const x of ['https://evil.test/','//evil.test/','/tramstats/sprava/','/tramstats/smena/20261228/'])assert.equal(f(x,o,'2026-12-27'),'/tramstats/smeny/');assert.equal(f(o+'/tramstats/statistiky/?year=2026',o,'2026-12-27'),'/tramstats/statistiky/?year=2026');}

{const login=read('backend/public/login.html');assert.ok(login.includes('id="login-back" class="ts-login-back"'));assert.ok(login.includes('TramStatsReturn.publicReturn'));assert.ok(login.includes('location.replace(returnTarget)'));}

{for(const base of ['/tramstats/','/']){const ctx=vm.createContext({window:{},URL});vm.runInContext(read('assets/return-route.js').replaceAll('/tramstats/',base),ctx);const f=ctx.window.TramStatsReturn.publicReturn,o='https://example.test',fallback=base+'smeny/';for(const p of ['smena/20261227/','smena/20261228/','sprava/','smena/nova/','vuz/%2e%2e/','%2f%2fevil.test/'])assert.equal(f(o+base+p,o,'2026-12-27'),fallback);for(const p of ['kalendar/','vozy/','vuz/9271/','smena/20261226/'])assert.equal(f(o+base+p,o,'2026-12-27'),base+p);assert.equal(f('https://evil.test'+base+'vozy/',o),fallback);}}
