const w=new Worker(new URL('./std-ablation-worker.mjs',import.meta.url),{type:'module'});
w.onmessage=async({data})=>{if(data.archive){try{await window.storeStdArchive(data.archive);w.postMessage({archiveSaved:data.archive.name});}catch(e){window.stdAblationResult={status:'failed',error:e.stack};w.terminate();}return;}if(data.progress){console.log('STD-ABLATION',data.progress,JSON.stringify(data.summary));return;}window.stdAblationResult=data;w.terminate();};
w.onerror=e=>{window.stdAblationResult={status:'failed',error:e.message};w.terminate();};w.postMessage({});
