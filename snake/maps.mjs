export const MAPS=Object.freeze([
 {id:1,name:'기본 정원',hazard:null,count:0,background:['#f1f7ef','#e4efdf'],ground:'#f9fcf6',line:'#9eb99e',hint:'100점 · 보스 처치'},
 {id:2,name:'풀밭',hazard:'grass',count:5,background:['#eaf5d8','#d7e9bd'],ground:'#edf7dc',line:'#99b776',hint:'풀에 닿으면 목숨 감소'},
 {id:3,name:'바닷가',hazard:'crab',count:5,background:['#def5f8','#d4eaf2'],ground:'#f8edcc',line:'#bdac7c',hint:'꽃게에 닿으면 목숨 감소'},
 {id:4,name:'돌밭',hazard:'rock',count:5,background:['#edf0ec','#d9dfd8'],ground:'#f2f2e8',line:'#a6aea1',hint:'돌에 닿으면 목숨 감소'},
 {id:5,name:'거대 지렁이',hazard:null,count:0,background:['#efe9f6','#e0d7eb'],ground:'#f7f1fb',line:'#b4a0c5',hint:'폭탄 30회 명중 · 최종 보스'}
].map(m=>Object.freeze(m)));
export const mapFor=id=>MAPS.find(m=>m.id===id)||MAPS[0];
export function mapObstacles(id,columns,rows,random=Math.random){
 const map=mapFor(id),candidates=[],cy=Math.floor(rows/2);
 // Isolated hazards keep open lanes connected and leave the respawn corridor clear.
 for(let y=2;y<rows-2;y+=3)for(let x=2;x<columns-2;x+=3)if(Math.abs(y-cy)>2)candidates.push({x,y,kind:map.hazard});
 const result=[];while(result.length<map.count&&candidates.length){
  // Spread hazards across the board, with random choices between equally distant cells.
  const distances=candidates.map(p=>result.length?Math.min(...result.map(q=>(p.x-q.x)**2+(p.y-q.y)**2)):0),furthest=Math.max(...distances),choices=distances.flatMap((d,i)=>d===furthest?[i]:[]),i=choices[Math.floor(Math.max(0,Math.min(.999999,random()))*choices.length)];
  result.push(candidates.splice(i,1)[0]);
 }return result;
}
