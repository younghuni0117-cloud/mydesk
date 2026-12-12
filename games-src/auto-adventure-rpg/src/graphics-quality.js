const levels=[
  {name:'low',pixelRatio:.85,interval:1000/30,labelLimit:12},
  {name:'medium',pixelRatio:1.15,interval:1000/45,labelLimit:22},
  {name:'high',pixelRatio:1.45,interval:1000/60,labelLimit:32},
];
const manualHigh={...levels[2],pixelRatio:2,labelLimit:40};
const windowMs=950;

export function createGraphicsQuality(){
  let level=1,elapsed=0,slow=0,fastWindows=0;
  function reset(){
    elapsed=0;slow=0;fastWindows=0;
  }
  function sample(frameMs){
    if(!(frameMs>0)||frameMs>200)return;
    elapsed+=frameMs;
    if(frameMs>23)slow+=frameMs;
    if(elapsed<windowMs)return;
    const ratio=slow/elapsed;
    if(ratio>.40&&level>0){level--;fastWindows=0;}
    else if(ratio<.09&&level<2){
      if(++fastWindows>=3){level++;fastWindows=0;}
    } else fastWindows=0;
    elapsed=0;slow=0;
  }
  function options(setting){
    if(setting==='low')return levels[0];
    if(setting==='high')return manualHigh;
    return levels[level];
  }
  return {reset,sample,options};
}
