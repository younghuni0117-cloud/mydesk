export const SHOP_KEY='mydesk.snake.shop.v1';
export const SHOP_ITEMS=Object.freeze([
 {id:'bow',kind:'accessory',name:'빨간 리본',price:15,description:'머리에 달리는 작은 리본'},
 {id:'glasses',kind:'accessory',name:'선글라스',price:25,description:'멋쟁이 검정 선글라스'},
 {id:'wizard',kind:'accessory',name:'마법사 모자',price:35,description:'별이 달린 보라색 모자'},
 {id:'mint',kind:'character',name:'민트젤리',price:50,description:'민트빛 젤리 지렁이'},
 {id:'ember',kind:'character',name:'불꽃친구',price:80,description:'따뜻한 주황빛 불꽃 지렁이'}
].map(i=>Object.freeze(i)));
export const SHOP_CHARACTERS=Object.freeze([
 {id:'mint',name:'민트젤리',outline:'#388f84',body:'#89d5bd',segment:'#c1f0d6',head:'#57bba2',pattern:'spots'},
 {id:'ember',name:'불꽃친구',outline:'#bd6240',body:'#edaa61',segment:'#ffe3a3',head:'#df8452',pattern:'stars'}
].map(c=>Object.freeze(c)));
export function cleanWallet(value){const v=value&&typeof value==='object'?value:{},owned=[...new Set(Array.isArray(v.owned)?v.owned.filter(id=>SHOP_ITEMS.some(i=>i.id===id)):[])];const valid=(id,kind)=>owned.includes(id)&&SHOP_ITEMS.some(i=>i.id===id&&i.kind===kind)?id:null;return{version:1,coins:Number.isSafeInteger(v.coins)&&v.coins>=0?v.coins:0,owned,character:valid(v.character,'character'),accessory:valid(v.accessory,'accessory'),unlockedStage:Number.isInteger(v.unlockedStage)&&v.unlockedStage>=1&&v.unlockedStage<=5?v.unlockedStage:1};}
export function readWallet(storage){try{return cleanWallet(JSON.parse(storage.getItem(SHOP_KEY)||'null'));}catch{return cleanWallet(null);}}
function persist(storage,wallet){try{storage.setItem(SHOP_KEY,JSON.stringify(wallet));return{wallet,saved:true};}catch{return{wallet,saved:false};}}
export function earnCoins(storage,wallet,amount){const w=cleanWallet(wallet);if(!Number.isSafeInteger(amount)||amount<0||!Number.isSafeInteger(w.coins+amount))return{wallet:w,saved:false,error:'잘못된 코인 수량'};w.coins+=amount;return persist(storage,w);}
export function buyItem(storage,wallet,id){const w=cleanWallet(wallet),item=SHOP_ITEMS.find(i=>i.id===id);if(!item)return{wallet:w,saved:false,error:'없는 상품이에요.'};if(w.owned.includes(id))return{wallet:w,saved:true,error:'이미 구매했어요.'};if(w.coins<item.price)return{wallet:w,saved:true,error:'코인이 부족해요.'};w.coins-=item.price;w.owned.push(id);return persist(storage,w);}
export function equipItem(storage,wallet,id){const w=cleanWallet(wallet),item=SHOP_ITEMS.find(i=>i.id===id);if(!item||!w.owned.includes(id))return{wallet:w,saved:false,error:'구매 후 착용할 수 있어요.'};w[item.kind]=w[item.kind]===id?null:id;return persist(storage,w);}
export function clearShopCharacter(storage,wallet){const w=cleanWallet(wallet);w.character=null;return persist(storage,w);}
export function unlockMap(storage,wallet,stage){const w=cleanWallet(wallet);if(Number.isInteger(stage))w.unlockedStage=Math.max(w.unlockedStage,Math.min(5,stage));return persist(storage,w);}
