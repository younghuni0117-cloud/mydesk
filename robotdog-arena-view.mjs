import * as T from './vendor/three-0.160.1.module.js';
import {arenaOffset,arenaSurface} from './robotdog-arena.mjs?v=dog34';
export function makeArena(kind){const group=new T.Group(),offset=arenaOffset(kind),material=new T.MeshStandardMaterial({color:'#999999',roughness:1,metalness:0,flatShading:true});
 for(let row=0;row<10;row++)for(let col=0;col<20;col++){
  const x=row*8-offset[0],z=col*8-72-offset[1],lod=new T.LOD();lod.position.set(x,0,z);
  for(const [segments,distance] of [[80,0],[40,35]]){const geometry=new T.PlaneGeometry(8,8,segments,segments);geometry.rotateX(-Math.PI/2);const p=geometry.attributes.position;
   for(let i=0;i<p.count;i++)p.setY(i,arenaSurface(kind,x+p.getX(i),z+p.getZ(i)).height);
   geometry.computeVertexNormals();const mesh=new T.Mesh(geometry,material);lod.addLevel(mesh,distance);
  }group.add(lod);
 }
 // Flat native border at physical y=0, with an open centre so descending stairs are not covered.
 for(const[x,z,width,depth]of[[-54,4,100,360],[126,4,100,360],[36,-126,80,100],[36,134,80,100]]){const geometry=new T.PlaneGeometry(width,depth);geometry.rotateX(-Math.PI/2);const border=new T.Mesh(geometry,material);border.position.set(x-offset[0],0,z-offset[1]);group.add(border);}
 group.userData={tiles:200,material};return group;}
export function disposeArena(group){group.traverse(o=>o.geometry?.dispose());group.userData.material.dispose();}
