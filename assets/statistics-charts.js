(()=> {
'use strict';
const instances=new Map();
const reduced=()=>window.matchMedia('(prefers-reduced-motion: reduce)').matches;
function dispose(){
 for(const [el,item] of instances){item.observer?.disconnect();item.chart.dispose();}
 instances.clear();
}
function mount(el,option,onClick){
 if(!el||!window.echarts)return null;
 const old=instances.get(el);
 if(old){old.chart.off('click');old.chart.setOption({...option,animation:!reduced()},{notMerge:true});if(onClick)old.chart.on('click',onClick);return old.chart;}
 const chart=window.echarts.init(el,null,{renderer:'canvas'});
 const observer=typeof ResizeObserver==='function'?new ResizeObserver(()=>{if(!chart.isDisposed())chart.resize()}):null;
 observer?.observe(el);
 try{chart.setOption({animationDuration:400,animationDurationUpdate:300,...option,animation:!reduced()});}catch(error){observer?.disconnect();chart.dispose();throw error;}
 if(onClick)chart.on('click',onClick);
 instances.set(el,{chart,observer});
 return chart;
}
window.TramStatsStatisticsCharts={mount,dispose};
window.addEventListener('pagehide',dispose);
})();
