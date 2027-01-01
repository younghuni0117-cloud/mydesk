const name='mydesk.microduck.browser.v1';
async function database(){return new Promise((resolve,reject)=>{const r=indexedDB.open(name,1);r.onupgradeneeded=()=>{r.result.createObjectStore('runs',{keyPath:'id'});};r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});}
async function transaction(mode,action){const db=await database();try{return await new Promise((resolve,reject)=>{const tx=db.transaction('runs',mode),r=action(tx.objectStore('runs'));let result;r.onsuccess=()=>result=r.result;tx.oncomplete=()=>resolve(result);tx.onabort=tx.onerror=()=>reject(tx.error||Error('저장 실패'));});}finally{db.close();}}
export const saveRun=run=>transaction('readwrite',store=>store.put(run));
export const getRun=id=>transaction('readonly',store=>store.get(id));
export const listRuns=async()=> (await transaction('readonly',store=>store.getAll())).sort((a,b)=>b.savedAt-a.savedAt);
export const removeRun=id=>transaction('readwrite',store=>store.delete(id));
// The transfer format preserves Float64Array exactly; it is not PT/ONNX/SB3 compatible.
export function encodeRun(run){return JSON.stringify(run,(_,v)=>v instanceof Float64Array?{$f64:Array.from(v)}:v instanceof Float32Array?{$f32:Array.from(v)}:v);}
export function decodeRun(text){return JSON.parse(text,(_,v)=>v&&Object.keys(v).length===1&&Array.isArray(v.$f64)?Float64Array.from(v.$f64):v&&Object.keys(v).length===1&&Array.isArray(v.$f32)?Float32Array.from(v.$f32):v);}
