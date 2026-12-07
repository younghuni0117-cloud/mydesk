const database=new Promise((resolve,reject)=>{
  const request=indexedDB.open('mydesk.rl-mesh',1);
  request.onupgradeneeded=()=>request.result.createObjectStore('studio');
  request.onsuccess=()=>resolve(request.result);
  request.onerror=()=>reject(request.error);
});
async function transact(mode,operation){
  const db=await database;
  return new Promise((resolve,reject)=>{
    const transaction=db.transaction('studio',mode);
    const request=operation(transaction.objectStore('studio'));
    transaction.oncomplete=()=>resolve(request.result);
    transaction.onabort=()=>reject(transaction.error);
    transaction.onerror=()=>reject(transaction.error);
  });
}
export const restore=async()=>await transact('readonly',store=>store.get('session-v2'))??await transact('readonly',store=>store.get('session'));
export const persist=session=>transact('readwrite',store=>store.put(session,'session-v2'));
