import test from 'node:test';
import assert from 'node:assert/strict';
import {DeviceAPI} from '../microduck-api.mjs';
const storage=()=>{const values=new Map();return {getItem:k=>values.get(k)||null,setItem:(k,v)=>values.set(k,v),removeItem:k=>values.delete(k)};};
test('homepage transport is restricted to loopback and rejects path or port escapes',()=>{
 const api=new DeviceAPI({location:{protocol:'https:',hostname:'homepage.example'},storage:storage()});
 assert.equal(api.url('runs'),'http://127.0.0.1:8765/api/runs');
 for(const path of ['../access-code','https://evil.example','runs?token=secret'])assert.throws(()=>api.url(path));
 for(const port of [80,65536,'http://evil.example',3.5])assert.throws(()=>api.setPort(port));
 assert.throws(()=>new DeviceAPI({location:{protocol:'http:',hostname:'public.example'},storage:storage()}));
});
test('same origin retains cookie transport and discards expired pairing state',()=>{
 const cache=storage();cache.setItem('mydesk.microduck.pair.v1',JSON.stringify({token:'expired',expires_at:1}));
 const api=new DeviceAPI({location:{protocol:'http:',hostname:'127.0.0.1'},storage:cache});
 assert.equal(api.url('runs'),'/api/runs');assert.equal(api.session,null);
 assert.equal(cache.getItem('mydesk.microduck.pair.v1'),null);
});
