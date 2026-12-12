import { regions } from './regions.js';

const layouts=[
  [[-6,-10,1.2],[6,-4,1.4],[-4,4,1.1]],
  [[6,-11,1.5],[-5,-5,1.2],[5,3,1.1],[-6,7,1.1]],
  [[-5,-13,1.3],[5,-11,1.2],[-6,0,1.1],[5,6,1.55]],
  [[-6,-8,1.4],[5,-2,1.6],[-5,5,1.45],[6,7,1.0]],
  [[5,-14,1.2],[-5,-8,1.5],[6,-1,1.0],[-6,5,1.35]],
  [[-6,-15,1.35],[6,-8,1.25],[-5,-3,1.3],[5,5,1.3]],
].map(layout=>layout.map(([x,z,r])=>({x,z,r})));

export function roomTerrain(stage,room){
  if(!room)return regions[stage-1].terrain;
  return layouts[((stage-1)*2+room-1)%layouts.length];
}
