// Same-device loopback transport. Pairing secrets stay in this tab's sessionStorage.
const SESSION='mydesk.microduck.pair.v1';
export class DeviceAPI {
 constructor({location=globalThis.location,storage=globalThis.sessionStorage,fetcher=globalThis.fetch}={}){
  this.location=location;this.storage=storage;this.fetcher=fetcher.bind(globalThis);this.port=8765;this.session=null;
  this.local=['127.0.0.1','localhost'].includes(location.hostname)&&location.protocol==='http:';
  if(!this.local&&location.protocol!=='https:')throw Error('홈페이지 기기 연결에는 HTTPS가 필요합니다.');
  try{const saved=JSON.parse(storage.getItem(SESSION)||'null');if(saved&&saved.expires_at>Date.now()/1000&&typeof saved.token==='string'&&typeof saved.csrf==='string'){this.setPort(saved.port);this.session=saved;}else storage.removeItem(SESSION);}catch{this.session=null;}
 }
 setPort(value){const port=Number(value);if(!Number.isInteger(port)||port<1024||port>65535)throw Error('포트는 1024~65535 정수여야 합니다.');this.port=port;}
 url(path){if(!/^[a-zA-Z0-9_./-]+$/.test(path)||path.split('/').includes('..'))throw Error('잘못된 API 경로입니다.');return this.local?`/api/${path}`:`http://127.0.0.1:${this.port}/api/${path}`;}
 clear(){this.session=null;try{this.storage.removeItem(SESSION);}catch{}}
 async response(path,data,csrf='',timeout=30000){
  const headers={};if(!this.local&&this.session)headers.Authorization='Bearer '+this.session.token;
  if(data!==undefined){headers['Content-Type']='application/json';headers['X-Microduck-CSRF']=csrf;}
  let response;
  try{response=await this.fetcher(this.url(path),{method:data===undefined?'GET':'POST',credentials:this.local?'same-origin':'omit',headers,body:data===undefined?undefined:JSON.stringify(data),signal:AbortSignal.timeout(timeout),redirect:'error'});}
  catch{throw Error('이 기기의 학습 서비스에 연결하지 못했습니다. 서비스·포트와 브라우저의 로컬 네트워크 권한을 확인하세요. 차단된 경우 로컬 제어 화면을 여세요.');}
  if(response.status===401)this.clear();return response;
 }
 async request(path,data,csrf=''){
  const response=await this.response(path,data,csrf);let result;
  try{result=await response.json();}catch{throw Error('학습 서비스의 JSON 응답을 받지 못했습니다.');}
  if(!response.ok){const error=Error(result.error||'기기 요청에 실패했습니다.');error.status=response.status;throw error;}return result;
 }
 async connect(code,port){
  this.clear();if(!this.local)this.setPort(port);
  const result=await this.request(this.local?'connect':'pair',{code});
  if(!this.local){this.session={token:result.token,csrf:result.csrf,expires_at:result.expires_at,port:this.port};try{this.storage.setItem(SESSION,JSON.stringify(this.session));}catch{}}
  return result;
 }
 async download(path,filename){
  const response=await this.response(path);if(!response.ok)throw Error('파일 다운로드 인증 또는 요청을 확인하세요.');
  const blob=await response.blob(),url=URL.createObjectURL(blob),link=document.createElement('a');link.href=url;link.download=filename;link.click();setTimeout(()=>URL.revokeObjectURL(url),60000);
 }
}
