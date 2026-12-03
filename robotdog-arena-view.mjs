import * as T from './vendor/three-0.160.1.module.js';
import {arenaSurface} from './robotdog-arena.mjs?v=dog37';
export function makeArena(kind,grassMap){const texture=grassMap.clone();texture.repeat.set(8,8);const group=new T.Group(),material=new T.MeshStandardMaterial({color:'#ffffff',map:texture,vertexColors:true,roughness:1,metalness:0,flatShading:true});
 {
  const x=0,z=0,lod=new T.LOD();lod.position.set(x,0,z);
  for(const [segments,distance] of [[80,0],[40,35]]){const geometry=new T.PlaneGeometry(8,8,segments,segments);geometry.rotateX(-Math.PI/2);const p=geometry.attributes.position;
   for(let i=0;i<p.count;i++)p.setY(i,arenaSurface(kind,x+p.getX(i),z+p.getZ(i)).height);
   const colors=new Float32Array(p.count*3),c=new T.Color();for(let i=0;i<p.count;i++){const h=p.getY(i);c.set('#819d59');const factor=.94+.06*Math.cos(h*20);c.multiplyScalar(factor);colors.set([c.r,c.g,c.b],i*3);}geometry.setAttribute('color',new T.BufferAttribute(colors,3));geometry.computeVertexNormals();const mesh=new T.Mesh(geometry,material);lod.addLevel(mesh,distance);
  }group.add(lod);
 }
 // Flat native border at physical y=0, with an open centre so descending stairs are not covered.
 for(const[x,z,width,depth]of[[-24,0,40,88],[24,0,40,88],[0,-24,8,40],[0,24,8,40]]){const geometry=new T.PlaneGeometry(width,depth);geometry.rotateX(-Math.PI/2);const borderMap=grassMap.clone();borderMap.repeat.set(width,depth);const border=new T.Mesh(geometry,new T.MeshStandardMaterial({color:'#819d59',map:borderMap,roughness:1}));border.position.set(x,0,z);group.add(border);}
 group.userData={tiles:1,material};return group;}
export function disposeArena(group){group.traverse(o=>o.geometry?.dispose());group.traverse(o=>{if(o.material&&o.material!==group.userData.material){o.material.map?.dispose();o.material.dispose();}});group.userData.material.map?.dispose();group.userData.material.dispose();}
