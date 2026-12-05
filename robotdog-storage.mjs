// Lossless, JSON-compatible history packing. Neural weights and optimizer state stay untouched.
export function packModel(model){
 const keys=[],strings=[],keyIndex=new Map(),stringIndex=new Map();
 const encode=value=>{if(typeof value==='string'){if(!stringIndex.has(value)){stringIndex.set(value,strings.length);strings.push(value);}return[stringIndex.get(value)];}return value&&typeof value==='object'?{raw:value}:value;};
 const rows=(model.history||[]).map(row=>{const cells=[];for(const[key,value]of Object.entries(row)){if(value===undefined)continue;if(!keyIndex.has(key)){keyIndex.set(key,keys.length);keys.push(key);}cells.push(keyIndex.get(key),encode(value));}return cells;});
 return{...model,history:[],historyPack:{version:1,keys,strings,rows}};
}
export function unpackModel(model){
 if(!model?.historyPack)return model;
 const{historyPack:pack,...rest}=model;if(pack.version!==1||!Array.isArray(pack.keys)||!Array.isArray(pack.strings)||!Array.isArray(pack.rows)||pack.rows.length>20000)throw Error('저장된 학습 기록 형식 오류');
 const decode=value=>Array.isArray(value)?pack.strings[value[0]]:value&&typeof value==='object'&&Object.hasOwn(value,'raw')?value.raw:value;
 const rows=pack.rows.map(cells=>{if(!Array.isArray(cells)||cells.length%2)throw Error('학습 기록 형식 오류');const entries=[];for(let i=0;i<cells.length;i+=2){const key=pack.keys[cells[i]];if(typeof key!=='string')throw Error('학습 기록 열 오류');entries.push([key,decode(cells[i+1])]);}return Object.fromEntries(entries);});
 // Older tabs may append ordinary records to an existing packed checkpoint.
 const combined=new Map();for(const row of [...rows,...(rest.history||[])])combined.set(row.attempt,row);
 return{...rest,history:[...combined.values()].slice(-10000)};
}
