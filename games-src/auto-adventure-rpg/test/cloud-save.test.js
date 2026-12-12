import { test } from 'node:test';
import assert from 'node:assert/strict';
import { connectCloudSave } from '../src/cloud-save.js';
import { newProfile } from '../src/profile.js';

function storage(){
  const map=new Map();
  return {getItem:key=>map.get(key)??null,setItem:(key,value)=>map.set(key,value),removeItem:key=>map.delete(key)};
}

function server(){
  const accounts=new Map();
  const calls=[];
  let offline=false, loseResponse=false;
  const fetchFor=account=>async (_url,options)=>{
    if(!account)return new Response(null,{status:401});
    if(!accounts.has(account))accounts.set(account,{account,revision:0,snapshot:null});
    const head=accounts.get(account);
    if(!options.method)return Response.json(head);
    const data=JSON.parse(options.body);
    calls.push(data);
    if(offline)throw new Error('network');
    if(account!==data.account)return new Response(null,{status:403});
    if(head.operationId===data.operationId)
      return Response.json({account,revision:head.revision,operationId:head.operationId});
    if(data.baseRevision!==head.revision)return new Response(null,{status:409});
    const next={account,revision:head.revision+1,operationId:data.operationId,snapshot:data.snapshot};
    accounts.set(account,next);
    if(loseResponse){loseResponse=false;throw new Error('response lost');}
    return Response.json({account,revision:next.revision,operationId:data.operationId});
  };
  return {fetchFor,accounts,calls,setOffline:flag=>{offline=flag;},loseNext:()=>{loseResponse=true;}};
}
const settings=(server,account,cache)=>({path:'/api/game',fetcher:server.fetchFor(account),storage:cache,syncDelay:60000,retryDelay:60000});
test('계정별 기기 캐시를 격리하고 새 기기에서는 서버 스냅샷을 읽는다',async()=>{
  const service=server(),cache=storage();
  const a=await connectCloudSave(settings(service,'A',cache));
  const p=newProfile();p.gold=60;
  assert.ok(a.save(p));assert.equal(a.state,'pending');
  assert.ok(await a.flush());assert.equal(a.state,'saved');
  a.close();
  const second=await connectCloudSave(settings(service,'A',storage()));
  assert.equal(second.profile.gold,60);
  second.close();
  const b=await connectCloudSave(settings(service,'B',cache));
  assert.equal(b.profile,null);
  assert.notEqual(b.key,a.key);
  b.close();
  await assert.rejects(connectCloudSave(settings(service,null,cache)),/session/);
});
test('오프라인 저장을 복원하고 응답이 유실돼도 같은 저장 ID를 다시 보내 중복 커밋을 피한다',async()=>{
  const service=server(),cache=storage(),p=newProfile();
  const a=await connectCloudSave(settings(service,'A',cache));
  p.gold=25;service.setOffline(true);
  assert.ok(a.save(p));
  assert.equal(await a.flush(),false);assert.equal(a.state,'offline');
  a.close();
  service.setOffline(false);
  const b=await connectCloudSave(settings(service,'A',cache));
  assert.equal(b.profile.gold,25);
  service.loseNext();
  assert.equal(await b.flush(),false);
  assert.ok(await b.flush());
  assert.equal(service.accounts.get('A').revision,1);
  assert.equal(service.calls[0].operationId,service.calls[1].operationId);
  assert.equal(service.calls[1].operationId,service.calls[2].operationId);
  b.close();
});
test('동시 저장에서 오래된 기기는 서버 데이터를 덮어쓰지 않으며 명시적으로 최신 상태를 읽는다',async()=>{
  const service=server(),first=storage(),second=storage();
  const a=await connectCloudSave(settings(service,'A',first));
  const b=await connectCloudSave(settings(service,'A',second));
  const p=newProfile();p.gold=100;
  a.save(p);await a.flush();a.close();
  p.gold=13;b.save(p);await b.flush();
  assert.equal(b.state,'conflict');
  assert.equal(b.save(p),false);
  assert.equal(service.accounts.get('A').snapshot.gold,100);
  assert.ok(second.getItem(b.key));
  assert.ok(await b.discardLocal());
  b.close();
  const current=await connectCloudSave(settings(service,'A',second));
  assert.equal(current.profile.gold,100);
  current.close();
});
test('저장 중에는 더 최근 스냅샷을 큐에 보관하여 새 버전에 이어서 보낸다',async()=>{
  const service=server(),cache=storage(),p=newProfile();
  const real=service.fetchFor('A');
  let release;
  const client=await connectCloudSave({...settings(service,'A',cache),fetcher:async (path,opts)=>{
    if(opts.method&&!release)await new Promise(resolve=>{release=resolve;});
    return real(path,opts);
  }});
  p.gold=20;client.save(p);
  const pending=client.flush();
  p.gold=40;client.save(p);release();
  assert.ok(await pending);
  assert.equal(client.state,'pending');
  assert.ok(await client.flush());
  assert.equal(service.accounts.get('A').snapshot.gold,40);
  assert.equal(service.accounts.get('A').revision,2);
  client.close();
});
