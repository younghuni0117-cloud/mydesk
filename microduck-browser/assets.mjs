const base=new URL('../assets/microduck-browser/',import.meta.url);
export async function digest(bytes){return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),v=>v.toString(16).padStart(2,'0')).join('');}
export async function json(name){const response=await fetch(new URL(name,base));if(!response.ok)throw Error(`Asset ${name}: HTTP ${response.status}`);return response.json();}
export async function unpack(entry,progress=()=>{}){
 const url=new URL(entry.url,base),cache=await caches.open('mydesk.microduck.assets.v1');
 let response=await cache.match(url);
 if(!response){response=await fetch(url);if(!response.ok)throw Error(`Asset download HTTP ${response.status}`);await cache.put(url,response.clone());}
 progress('압축 해제 · 무결성 확인');
 const bytes=await new Response(response.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
 if(bytes.byteLength!==entry.bytes||await digest(bytes)!==entry.sha256){await cache.delete(url);throw Error('자산 무결성 불일치. 다시 다운로드하세요.');}
 return bytes;
}
