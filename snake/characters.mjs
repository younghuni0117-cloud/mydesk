export const CHARACTER_KEY='mydesk.snake.character.v1';
export const CHARACTERS=Object.freeze([
 {id:'sprout',name:'새싹이',score:0,outline:'#5d9561',body:'#88b575',segment:'#9ac481',head:'#72a75e',pattern:'plain'},
 {id:'peach',name:'복숭아',score:50,outline:'#bc697d',body:'#ed9bae',segment:'#f5b9c8',head:'#df879b',pattern:'cheeks'},
 {id:'ocean',name:'바다친구',score:100,outline:'#3e83a2',body:'#80bfd0',segment:'#b3e0e8',head:'#5aa7c0',pattern:'spots'},
 {id:'bee',name:'꿀벌이',score:200,outline:'#a18038',body:'#eac55f',segment:'#695840',head:'#e2b744',pattern:'antenna'},
 {id:'galaxy',name:'별빛이',score:350,outline:'#7762aa',body:'#a594d3',segment:'#cec1ef',head:'#907cc3',pattern:'stars'},
 {id:'royal',name:'황금왕',score:500,outline:'#a67f30',body:'#e5bd59',segment:'#ffe5a0',head:'#d8aa41',pattern:'crown'}
].map(c=>Object.freeze(c)));
export const unlockedCharacters=score=>CHARACTERS.filter(c=>c.score<=score);
export function characterFor(id,score){return CHARACTERS.find(c=>c.id===id&&c.score<=score)||CHARACTERS[0];}
export function readCharacter(storage,score){try{return characterFor(storage.getItem(CHARACTER_KEY),score);}catch{return CHARACTERS[0];}}
export function saveCharacter(storage,id,score){const c=CHARACTERS.find(c=>c.id===id&&c.score<=score);if(!c)return{selected:null,saved:false};try{storage.setItem(CHARACTER_KEY,c.id);return{selected:c,saved:true};}catch{return{selected:c,saved:false};}}
