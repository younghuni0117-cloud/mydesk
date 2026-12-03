import {HEIGHTMAPS} from './assets/terrain/heightmaps.mjs?v=dog33';
export const PUBLIC_TERRAINS={
 barkour:{label:'공개 · Barkour 지형',map:'barkour',span:28,amplitude:.65,ground:'#8c9474',soil:'#8d8673',grass:180},
 barkourEasy:{label:'공개 · Barkour 완만형',map:'barkour',span:28,amplitude:.22,ground:'#809861',soil:'#a99b7a',grass:550},
 mujoco:{label:'공개 · MuJoCo 높이맵',map:'mujoco',span:16,amplitude:.45,ground:'#9a9684',soil:'#8c8779',grass:160}
};
// Mirror at tile edges instead of wrapping from the highest to lowest sample.
// Cubic interpolation gives continuous heights AND normals at cell/tile boundaries.
function axis(value,span,count){const period=2*span,t=((value+span/2)%period+period)%period,sign=t<span?1:-1,u=(t<span?t:period-t)*(count-1)/span,i=Math.min(count-2,Math.floor(u)),f=u-i;return{i,w:f*f*(3-2*f),d:6*f*(1-f)*sign*(count-1)/span};}
export function publicSurface(kind,x,z){const spec=PUBLIC_TERRAINS[kind];if(!spec)return null;const m=HEIGHTMAPS[spec.map],a=axis(x,spec.span,m.width),b=axis(z,spec.span*m.height/m.width,m.height),at=(i,j)=>m.values[j*m.width+i],h00=at(a.i,b.i),h10=at(a.i+1,b.i),h01=at(a.i,b.i+1),h11=at(a.i+1,b.i+1),lo=h00+(h10-h00)*a.w,hi=h01+(h11-h01)*a.w;
 return{height:spec.amplitude*((lo+(hi-lo)*b.w)-.5),dx:spec.amplitude*((h10-h00)*(1-b.w)+(h11-h01)*b.w)*a.d,dz:spec.amplitude*(hi-lo)*b.d};}
