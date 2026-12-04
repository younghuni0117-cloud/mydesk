import {HEIGHTMAPS} from './assets/terrain/heightmaps.mjs?v=dog42';
export const PUBLIC_TERRAINS={
 barkour:{label:'공개 · Barkour 지형',map:'barkour',span:40.2,depth:40,amplitude:.05,ground:'#808080',soil:'#808080',grass:0,public:true},
 barkourEasy:{label:'공개 · Barkour 완만형',map:'barkour',span:40.2,depth:40,amplitude:.02,ground:'#808080',soil:'#808080',grass:0,public:true},
 mujoco:{label:'공개 · MuJoCo 높이맵',map:'mujoco',span:1,depth:1,amplitude:.05,ground:'#808080',soil:'#808080',grass:0,public:true}
};
// Mirror at tile edges instead of wrapping from the highest to lowest sample.
// Cubic interpolation gives continuous heights AND normals at cell/tile boundaries.
function axis(value,span,count){const period=2*span,t=((value+span/2)%period+period)%period,sign=t<span?1:-1,u=(t<span?t:period-t)*(count-1)/span,i=Math.min(count-2,Math.floor(u)),f=u-i;return{i,w:f*f*(3-2*f),d:6*f*(1-f)*sign*(count-1)/span};}
export function publicSurface(kind,x,z){const spec=PUBLIC_TERRAINS[kind];if(!spec)return null;const m=HEIGHTMAPS[spec.map],a=axis(x,spec.span,m.width),b=axis(z,spec.depth||spec.span*m.height/m.width,m.height),at=(i,j)=>m.values[j*m.width+i],h00=at(a.i,b.i),h10=at(a.i+1,b.i),h01=at(a.i,b.i+1),h11=at(a.i+1,b.i+1),lo=h00+(h10-h00)*a.w,hi=h01+(h11-h01)*a.w;
 return{height:spec.amplitude*(lo+(hi-lo)*b.w),dx:spec.amplitude*((h10-h00)*(1-b.w)+(h11-h01)*b.w)*a.d,dz:spec.amplitude*(hi-lo)*b.d};}

// Neutral earth/stone colours follow elevation and slope, never the diagnostic PNG RGB.
export function publicColor(kind,x,z){const spec=PUBLIC_TERRAINS[kind];if(!spec)return null;const g=publicSurface(kind,x,z),t=Math.max(0,Math.min(1,g.height/spec.amplitude)),slope=Math.min(1,Math.hypot(g.dx,g.dz)*2),grain=.015*Math.sin(31*x+17*z)*Math.cos(23*z-11*x),low=[.33,.39,.37],high=[.72,.68,.56];return '#'+low.map((v,i)=>Math.round(255*Math.max(0,Math.min(1,v+(high[i]-v)*t-.06*slope+grain))).toString(16).padStart(2,'0')).join('');}
