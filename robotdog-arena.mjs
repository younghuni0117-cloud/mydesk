import {ARENA_HEIGHTS} from './assets/training-terrain/arena.mjs?v=dog34';
export const ARENA={rows:10,columns:20,tile:8,scale:.1,vertical:.005,minX:-4,minZ:-76,maxX:76,maxZ:84};
export const ARENA_KINDS={gym:'legged_gym · 전체 훈련장',gymStairs:'legged_gym · 계단 구역',gymSlope:'legged_gym · 경사 구역',gymObstacles:'legged_gym · 장애물 구역'};
export const arenaOffset=kind=>kind==='gymSlope'?[8,-64]:kind==='gymObstacles'?[8,64]:kind==='gymStairs'?[8,0]:[0,0];
export function arenaSurface(kind,x,z){if(!Object.hasOwn(ARENA_KINDS,kind))return null;const o=arenaOffset(kind);x+=o[0];z+=o[1];if(x< -4||x>=75.9||z< -76||z>=83.9)return {height:0,dx:0,dz:0};const a=(x+4)*10,b=(z+76)*10,i=Math.floor(a),j=Math.floor(b),u=a-i,v=b-j,at=(r,c)=>ARENA_HEIGHTS[r*1600+c]*.005,h00=at(i,j),h10=at(i+1,j),h01=at(i,j+1),h11=at(i+1,j+1);
// Same triangle diagonal as THREE.PlaneGeometry (after coordinate rotation).
if(u+v<=1)return{height:h00+u*(h10-h00)+v*(h01-h00),dx:10*(h10-h00),dz:10*(h01-h00)};
return{height:h11+(1-u)*(h01-h11)+(1-v)*(h10-h11),dx:10*(h11-h01),dz:10*(h11-h10)};}
