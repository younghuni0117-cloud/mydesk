const worker=new Worker(new URL('./profile-physics-worker.mjs',import.meta.url),{type:'module'});
worker.onmessage=({data})=>{window.profilePhysicsResult=data;worker.terminate();};
worker.onerror=event=>{window.profilePhysicsResult={status:'failed',error:event.message};worker.terminate();};
worker.postMessage({type:'verify-short-timeout'});
