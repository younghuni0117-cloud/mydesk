import * as THREE from './vendor/three-0.160.1.module.js';

// Displays actual recorded or live MuJoCo poses only. This module has no policy or physics engine.
export class MicroduckReplay {
 constructor(container,onFrame=()=>{},{lowPower=false}={}){
  this.container=container;this.onFrame=onFrame;this.frame=0;this.playing=false;this.speed=1;this.az=-.8;this.el=.35;this.radius=.7;
  this.scene=new THREE.Scene();this.scene.background=new THREE.Color('#edf2f6');
  this.camera=new THREE.PerspectiveCamera(42,1,.005,40);this.camera.up.set(0,0,1);this.target=new THREE.Vector3(0,0,.12);
  this.renderer=new THREE.WebGLRenderer({antialias:!lowPower,powerPreference:'low-power'});this.renderer.setPixelRatio(Math.min(devicePixelRatio||1,lowPower?1:1.5));
  this.renderer.domElement.setAttribute('aria-label','선택 체크포인트의 실제 MuJoCo 평가 기록');this.renderer.domElement.style.touchAction='none';container.append(this.renderer.domElement);
  this.scene.add(new THREE.HemisphereLight(0xffffff,0x606570,2));const sun=new THREE.DirectionalLight(0xffffff,2);sun.position.set(1,-1,2);this.scene.add(sun);
  const grassCanvas=document.createElement('canvas');grassCanvas.width=128;grassCanvas.height=128;const grassContext=grassCanvas.getContext('2d');grassContext.fillStyle='#638743';grassContext.fillRect(0,0,128,128);let grassSeed=73;for(let i=0;i<3000;i++){grassSeed=(Math.imul(grassSeed,1664525)+1013904223)>>>0;const x=grassSeed%128;grassSeed=(Math.imul(grassSeed,1664525)+1013904223)>>>0;const y=grassSeed%128;grassContext.strokeStyle=['#78984e','#456b35','#8ba65c'][i%3];grassContext.beginPath();grassContext.moveTo(x,y);grassContext.lineTo(x+1,y-3);grassContext.stroke();}this.grassTexture=new THREE.CanvasTexture(grassCanvas);this.grassTexture.wrapS=this.grassTexture.wrapT=THREE.RepeatWrapping;this.grassTexture.repeat.set(200,200);
  this.floor=new THREE.Mesh(new THREE.PlaneGeometry(200,200),new THREE.MeshStandardMaterial({map:this.grassTexture,color:0xffffff,roughness:1,side:THREE.DoubleSide}));this.floor.position.z=-.001;this.scene.add(this.floor);this.grid=new THREE.GridHelper(200,400,0x8799aa,0xb8c5d0);this.grid.rotation.x=Math.PI/2;this.grid.position.z=.0001;this.grid.visible=false;this.scene.add(this.grid);this.root=new THREE.Group();this.scene.add(this.root);this.pointers=new Map();
  const canvas=this.renderer.domElement;
  canvas.addEventListener('pointerdown',event=>{event.preventDefault();canvas.setPointerCapture(event.pointerId);this.pointers.set(event.pointerId,[event.clientX,event.clientY]);});
  canvas.addEventListener('pointermove',event=>{if(!this.pointers.has(event.pointerId))return;event.preventDefault();const old=[...this.pointers.values()],previous=this.pointers.get(event.pointerId);this.pointers.set(event.pointerId,[event.clientX,event.clientY]);const next=[...this.pointers.values()];if(next.length===1){this.az-=(event.clientX-previous[0])/170;this.el=Math.max(.02,Math.min(1.45,this.el+(event.clientY-previous[1])/220));}else if(next.length===2){const dist=a=>Math.hypot(a[0][0]-a[1][0],a[0][1]-a[1][1]);if(dist(next)>1)this.radius=Math.max(.2,Math.min(5,this.radius*dist(old)/dist(next)));}this.cameraPosition();});
  for(const name of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(name,event=>this.pointers.delete(event.pointerId));
  canvas.addEventListener('wheel',event=>{event.preventDefault();this.radius=Math.max(.2,Math.min(5,this.radius*Math.exp(event.deltaY*.001)));this.cameraPosition();},{passive:false});
  this.resize=new ResizeObserver(()=>{const width=container.clientWidth,height=container.clientHeight;if(!width||!height)return;this.renderer.setSize(width,height);this.camera.aspect=width/height;this.camera.updateProjectionMatrix();this.dirty=true;});this.resize.observe(container);
  this.cameraPosition();this.lastRender=0;
  this.tick=now=>{this.raf=requestAnimationFrame(this.tick);if(document.hidden||!this.container.getClientRects().length||(!this.trace&&!this.live))return;this.lastRender=now;if(this.playing){const time=this.startTime+(now-this.playStart)/1000*this.speed;let index=this.frame;while(index+1<this.trace.times.length&&this.trace.times[index+1]<=time)index++;this.showFrame(index);if(time>=this.trace.times.at(-1))this.playing=false;}if(this.dirty||this.playing||this.live){this.renderer.render(this.scene,this.camera);this.dirty=false;}};this.raf=requestAnimationFrame(this.tick);
 }
 cameraPosition(){this.camera.position.set(this.target.x+this.radius*Math.cos(this.el)*Math.cos(this.az),this.target.y+this.radius*Math.cos(this.el)*Math.sin(this.az),this.target.z+this.radius*Math.sin(this.el));this.camera.lookAt(this.target);this.dirty=true;}
 clearModel(){const geometry=new Set(),materials=new Set();this.root.traverse(object=>{if(object.geometry)geometry.add(object.geometry);if(object.material)materials.add(object.material);});for(const item of geometry)item.dispose();for(const item of materials)item.dispose();this.root.clear();}
 setModel(model,binary){
  if(model.format!=='mujoco-visual-v1')throw Error('지원하지 않는 공식 모델 표시 형식입니다.');
  this.playing=false;this.trace=null;this.live=false;this.clearModel();this.model=model;this.groups=new Map();const meshes=new Map();
  for(const item of model.meshes){const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.BufferAttribute(new Float32Array(binary,item.vertex_offset,item.vertex_count*3),3));geometry.setIndex(new THREE.BufferAttribute(new Uint32Array(binary,item.face_offset,item.face_count*3),1));geometry.computeVertexNormals();meshes.set(item.id,geometry);}
  for(const item of model.bodies){const group=new THREE.Group();this.groups.set(item.id,group);this.root.add(group);}
  for(const geom of model.geoms){let geometry;
   if(geom.type===7)geometry=meshes.get(geom.mesh_id);
   else if(geom.type===0)geometry=new THREE.PlaneGeometry(20,20);
   else if(geom.type===2)geometry=new THREE.SphereGeometry(geom.size[0],16,12);
   else if(geom.type===6)geometry=new THREE.BoxGeometry(...geom.size.map(x=>2*x));
   else throw Error('지원하지 않는 공식 visual geom 형식: '+geom.type);
   const rgba=geom.rgba,material=new THREE.MeshStandardMaterial({color:new THREE.Color(rgba[0],rgba[1],rgba[2]),opacity:rgba[3],transparent:rgba[3]<1,roughness:.85,side:geom.type===0?THREE.DoubleSide:THREE.FrontSide});
   const mesh=new THREE.Mesh(geometry,material),q=geom.quaternion_wxyz;mesh.position.fromArray(geom.position);mesh.quaternion.set(q[1],q[2],q[3],q[0]);this.groups.get(geom.body_id).add(mesh);
  }
  this.trunkIndex=model.bodies.findIndex(body=>body.name.endsWith('/trunk_base'));this.renderer.domElement.dataset.modelTriangles=String(model.triangle_count);
 }
 setTrace(trace,binary){
  if(trace.format!=='mujoco-body-poses-v1')throw Error('지원하지 않는 물리 재생 형식입니다.');
  const data=new Float32Array(binary);if(data.length!==trace.frame_count*trace.pose_stride||trace.body_ids.length!==this.model.bodies.length||trace.body_ids.some((id,i)=>id!==this.model.bodies[i].id))throw Error('평가 pose와 모델 body mapping이 일치하지 않습니다.');
  if(!data.every(Number.isFinite))throw Error('비정상 pose 데이터입니다.');
  this.live=false;this.renderer.domElement.dataset.mode='evaluation';this.renderer.domElement.setAttribute('aria-label','선택 체크포인트의 실제 MuJoCo 평가 기록');this.trace=trace;this.poses=data;this.frame=0;this.playing=false;this.showFrame(0);
  const trunk=this.model.bodies.findIndex(body=>body.name.endsWith('/trunk_base'));if(trunk<0)throw Error('공식 trunk mapping을 찾지 못했습니다.');const offset=trunk*7;this.target.fromArray(data,offset);this.cameraPosition();
  this.renderer.domElement.dataset.checkpoint=trace.checkpoint;this.renderer.domElement.dataset.seed=String(trace.seed);
 }
 applyPose(data,offset,bodyIds){for(const id of bodyIds){const group=this.groups.get(id);group.position.fromArray(data,offset);group.quaternion.set(data[offset+4],data[offset+5],data[offset+6],data[offset+3]);offset+=7;}const trunk=offset-bodyIds.length*7+this.trunkIndex*7;this.renderer.domElement.dataset.trunkPose=JSON.stringify(Array.from(data.slice(trunk,trunk+7)));this.target.fromArray(data,trunk);this.cameraPosition();}
 showFrame(index){if(!this.trace)return;this.frame=Math.max(0,Math.min(this.trace.frame_count-1,index));this.applyPose(this.poses,this.frame*this.trace.pose_stride,this.trace.body_ids);this.renderer.domElement.dataset.frame=String(this.frame);this.onFrame(this.frame,this.trace.times[this.frame]);}
 setLiveFrame(frame){if(frame.format!=='mujoco-live-poses-v1'||!(frame.poses instanceof Float32Array)||frame.poses.length!==this.model.bodies.length*7||frame.body_ids.some((id,i)=>id!==this.model.bodies[i]?.id)||frame.body_ids.length!==this.model.bodies.length||!frame.poses.every(Number.isFinite))throw Error('학습 pose와 실제 모델 mapping이 일치하지 않습니다.');this.live=true;this.trace=null;this.playing=false;this.applyPose(frame.poses,0,frame.body_ids);const c=this.renderer.domElement;c.setAttribute('aria-label','실제 학습 환경의 현재 MuJoCo 상태');c.dataset.mode='live';c.dataset.liveSequence=String(frame.sequence);c.dataset.liveStep=String(frame.steps);c.dataset.liveSession=frame.sessionId;delete c.dataset.checkpoint;}
 reset(){if(this.live){this.az=-.8;this.el=.35;this.radius=.7;this.cameraPosition();}else{this.pause();this.showFrame(0);}}
 play(){if(!this.trace)return;if(this.frame===this.trace.frame_count-1)this.showFrame(0);this.startTime=this.trace.times[this.frame];this.playStart=performance.now();this.playing=true;}
 pause(){this.playing=false;}
 setSpeed(value){const was=this.playing;this.pause();this.speed=value;if(was)this.play();}
 dispose(){cancelAnimationFrame(this.raf);this.resize.disconnect();this.clearModel();this.grassTexture.dispose();this.floor.geometry.dispose();this.floor.material.dispose();this.grid.geometry.dispose();this.grid.material.dispose();this.renderer.dispose();this.renderer.domElement.remove();}
}
