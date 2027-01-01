const w=new Worker(new URL('./critic-ablation-worker.mjs',import.meta.url),{type:'module'});
w.onmessage=async({data})=>{if(data.archive){try{await window.storeCriticArchive(data.archive);w.postMessage({archiveSaved:data.archive.name});}catch(e){window.criticAblationResult={status:'failed',error:e.stack};w.terminate();}return;}if(data.progress){console.log('CRITIC-ABLATION',data.progress,JSON.stringify(data.summary));return;}window.criticAblationResult=data;w.terminate();};
w.onerror=e=>{window.criticAblationResult={status:'failed',error:e.message};w.terminate();};w.postMessage({});
