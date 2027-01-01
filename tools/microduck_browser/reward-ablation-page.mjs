const w=new Worker(new URL('./reward-ablation-worker.mjs',import.meta.url),{type:'module'});
w.onmessage=async({data})=>{if(data.archive){try{await window.storeRewardArchive(data.archive);w.postMessage({archiveSaved:data.archive.name});}catch(e){window.rewardAblationResult={status:'failed',error:e.stack};w.terminate();}return;}if(data.progress){console.log('REWARD-ABLATION',data.progress,JSON.stringify(data.summary));return;}window.rewardAblationResult=data;w.terminate();};
w.onerror=e=>{window.rewardAblationResult={status:'failed',error:e.message};w.terminate();};w.postMessage({});
