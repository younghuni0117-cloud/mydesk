const worker=new Worker(new URL('./reward-physics-worker.mjs',import.meta.url),{type:'module'});
worker.onmessage=({data})=>{window.rewardPhysicsResult=data;worker.terminate();};
worker.onerror=event=>{window.rewardPhysicsResult={status:'failed',error:event.message};worker.terminate();};worker.postMessage({type:'verify'});
