import { validateSave } from './save-data.js';
const keyPrefix='auto-adventure-rpg:cloud:v1:';
const validRevision=value=>Number.isSafeInteger(value)&&value>=0;
const validProfile=profile=>validateSave(profile).state==='ready';
const validHead=head=>typeof head?.account==='string'&&head.account.length>0&&head.account.length<=256
  &&validRevision(head.revision)&&(head.snapshot===null?head.revision===0:validProfile(head.snapshot));
const cacheKey=account=>keyPrefix+encodeURIComponent(account);

function readCache(storage,key){
  try {
    const raw=storage.getItem(key);
    if(raw===null)return null;
    const cache=JSON.parse(raw);
    return cache&&validRevision(cache.revision)&&(!cache.draft||validProfile(cache.draft))
      &&(!cache.inflight||(typeof cache.inflight.id==='string'&&validRevision(cache.inflight.baseRevision)
      &&validProfile(cache.inflight.snapshot)))?cache:{invalid:true};
  } catch {return {invalid:true};}
}
async function getHead(fetcher,path){
  const response=await fetcher(path,{credentials:'same-origin',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(8000),headers:{Accept:'application/json'}});
  if(response.status===401||response.status===403)throw new Error('session');
  if(!response.ok)throw new Error('connection');
  const head=await response.json();
  if(!validHead(head))throw new Error('invalid');
  return {...head,snapshot:head.snapshot===null?null:validateSave(head.snapshot).profile};
}

export async function connectCloudSave({path,storage=localStorage,fetcher=fetch,onStatus=()=>{},syncDelay=1200,retryDelay=4000}){
  const head=await getHead(fetcher,path);
  const key=cacheKey(head.account);
  const cache=readCache(storage,key);
  let revision=head.revision,inflight=cache?.inflight??null,draft=cache?.draft??null;
  let timer=null,running=false,closed=false,conflict=Boolean(cache?.invalid),sessionEnded=false,storageFailed=false;
  if(inflight&&head.operationId===inflight.id&&head.revision===inflight.baseRevision+1)inflight=null;
  else if(inflight&&inflight.baseRevision!==revision)conflict=true;
  else if(!inflight&&draft&&cache.revision!==revision)conflict=true;
  const pending=draft??inflight?.snapshot;
  const profile=!conflict&&pending?validateSave(pending).profile:head.snapshot;
  let state=conflict?'conflict':draft||inflight?'pending':head.snapshot?'saved':'new';
  function status(next){state=next;onStatus(next);}
  function persist(){
    try {
      if(draft||inflight)storage.setItem(key,JSON.stringify({revision,inflight,draft}));
      else storage.removeItem(key);
      storageFailed=false;
    } catch {storageFailed=true;}
    return !storageFailed;
  }
  function schedule(delay){
    if(timer!==null||running||closed||conflict||sessionEnded||(!draft&&!inflight))return;
    timer=setTimeout(()=>{timer=null;void flush();},delay);
  }
  async function flush(){
    if(timer!==null){clearTimeout(timer);timer=null;}
    if(running||closed||conflict||sessionEnded||(!draft&&!inflight))return false;
    if(!inflight){
      inflight={id:crypto.randomUUID(),baseRevision:revision,snapshot:draft};
      draft=null;
    }
    running=true;
    persist();
    status('saving');
    try {
      const response=await fetcher(path,{
        method:'PUT',credentials:'same-origin',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(8000),
        headers:{Accept:'application/json','Content-Type':'application/json'},
        body:JSON.stringify({account:head.account,operationId:inflight.id,baseRevision:inflight.baseRevision,snapshot:inflight.snapshot}),
      });
      if(closed)return false;
      if(response.status===409||response.status===412){conflict=true;status('conflict');return false;}
      if(response.status===401||response.status===403){sessionEnded=true;status('session');return false;}
      if(!response.ok)throw new Error('save');
      const ack=await response.json();
      if(closed)return false;
      if(ack?.account!==head.account||ack.operationId!==inflight.id||ack.revision!==inflight.baseRevision+1){
        conflict=true;status('conflict');return false;
      }
      revision=ack.revision;
      inflight=null;
      persist();
      status(draft?'pending':'saved');
      return true;
    } catch {
      if(!closed)status(storageFailed?'unprotected':'offline');
      return false;
    } finally {
      running=false;
      schedule(state==='offline'||state==='unprotected'?retryDelay:syncDelay);
    }
  }
  function save(snapshot){
    if(closed||conflict||sessionEnded)return false;
    const previous=draft;
    draft=structuredClone(snapshot);
    if(!persist()){
      draft=previous;
      status('unprotected');
      return false;
    }
    if(!running&&state!=='offline')status('pending');
    schedule(syncDelay);
    return true;
  }
  async function discardLocal(){
    if(!conflict&&!sessionEnded)return false;
    const remote=await getHead(fetcher,path);
    if(remote.account!==head.account)return false;
    storage.removeItem(key);
    return true;
  }
  function close(){
    closed=true;
    if(timer!==null){clearTimeout(timer);timer=null;}
  }
  if(!conflict&&cache&&(draft||inflight))schedule(syncDelay);
  return {profile,key,save,flush,discardLocal,close,get state(){return state;}};
}
