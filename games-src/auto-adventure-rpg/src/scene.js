import { roomTerrain } from './room-layout.js';
import { eliteColors, signatureEnemies } from './combat-content.js';
import * as T from 'three';
import { balance, stages } from './content.js';
import { armorModel, shieldModel, weaponModel } from './gear-models.js';
import { regions } from './regions.js';

const colors = { slime:0x7bb76a, archer:0xd98c57, wolf:0x87a5aa, golem:0x809b7b, healer:0x9a84cc, boss:0x719c65, hero:0x519d8f, fairy:0x9debc6, drone:0x7ce4df };
const stone = 0x52645b;
const shapes = {
  box:new T.BoxGeometry(1,1,1), rock:new T.IcosahedronGeometry(1,0), gem:new T.OctahedronGeometry(1),
  sphere:new T.SphereGeometry(1,10,7), branch:new T.CylinderGeometry(.63,.96,1,7),
  cone:new T.ConeGeometry(1,1,7), ring:new T.RingGeometry(.92,1,44),
  torus:new T.TorusGeometry(1,.055,6,44), tile:new T.CylinderGeometry(1,1,1,8),
};
const materials = new Map();
function mesh(parent,kind,color,x,y,z,sx,sy,sz) {
  if (!materials.has(color)) materials.set(color,new T.MeshStandardMaterial({color,roughness:.86, flatShading:true}));
  const m=new T.Mesh(shapes[kind],materials.get(color));
  m.position.set(x,y,z); m.scale.set(sx,sy,sz); parent.add(m);
  return m;
}
function tree(parent,x,z,size,seed,stage) {
  const g=new T.Group(); g.position.set(x,0,z); g.scale.setScalar(size); parent.add(g);
  if ([2,6].includes(stage)) {
    for(let i=0;i<4;i++){
      const angle=i*1.8+seed; const crystal=mesh(g,'gem',i%2?0x6c9fbd:stage===2?0xa085d5:0x59b3a5,Math.cos(angle)*.6,.6+i*.19,Math.sin(angle)*.6,.38,1+i*.22,.41);
      crystal.rotation.z=.14*i-.22;
    }
    return;
  }
  if ([3,5].includes(stage)) {
    for(let i=0;i<3;i++) mesh(g,'rock',stage===3?0xb38a62:0x965751,Math.cos(i*2.2)*.65,.35+i*.29,Math.sin(i*2.2)*.55,1,.7+i*.52,.84);
    return;
  }
  mesh(g,'branch',0x564a37,0,.75,0,.24,1.55,.24);
  const shades=stage===4?[0x487476,0x70a2a7,0xb2cbd0]:[0x264e3f,0x3b6c50,0x578363];
  for(let i=0;i<3;i++){
    const crown=mesh(g,'cone',shades[(i+seed)%3],0,1.35+i*.54,0,1.3-i*.28,1.51-i*.12,1.3-i*.28); crown.rotation.y=seed*.66+i;
  }
}
function arena(scene,stage,room) {
  const field=new T.Group(); scene.add(field);
  const {ground,dark}=stages[stage-1];
  mesh(field,'box',dark,0,-.11,0,110,.12,110);
  const length=balance.rear-balance.front+2;
  const center=balance.rear-length/2;
  mesh(field,'box',dark,0,-.58,center,balance.bounds*2+1.6,1.05,length);
  mesh(field,'box',ground,0,-.12,center,balance.bounds*2+.5,.23,length);
  let seed=714+stage*317+room*991;
  const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  const shades=[0x7b8770,0x666f58,0x9a9777,0x526855,0x93916e];
  for(let i=0;i<52;i++){
    const x=(random()-.5)*27,z=(random()-.5)*27;
    if(Math.abs(x*.67+z*.5)>11) continue;
    const path=Math.abs(x+z*.48)<3.35 || Math.abs(z+1)<1.6;
    const tile=mesh(field,path?'box':'rock',path?shades[i%5]:ground,x,-.02,z,.27+random()*.82,.07,.35+random()*.62);
    tile.rotation.y=random()*6.3;
  }
  for(let i=0;i<14;i++){
    const z=balance.rear-2-i*2.55;
    for(const x of [-1,1])tree(field,x*(balance.bounds+.8+random()*1.7),z,.70+random()*.60,i,stage);
  }
  for(const o of roomTerrain(stage,room)){
    for(let i=0;i<4;i++){
      const rock=mesh(field,'rock',i%2 ? stone : 0x748477,o.x+Math.cos(i*1.75)*.5,.38+i*.09,o.z+Math.sin(i*1.75)*.43,o.r*.72,.55+i*.13,o.r*.61); rock.rotation.y=i;
    }
    tree(field,o.x-.3,o.z+.1,.68,3,stage);
  }
  for(let i=0;i<70;i++){
    const x=(random()-.5)*30,z=(random()-.5)*30;
    if(Math.hypot(x,z)>15.4 || Math.abs(x+z*.48)<3.4) continue;
    const sprout=mesh(field,'cone',i%5===0?0xb49259:0x65805b,x,.13,z,.16,.32+random()*.24,.13); sprout.rotation.z=.23;
  }
  const accents=[0xb2d272,0x9c8cf0,0xd2a76a,0x87d9eb,0xff8051,0x48dcc4];
  const prop=accents[(stage+room-1)%accents.length];
  for(const x of [-7.6,7.6]){
    const z=-4-((room*3+Math.round(x)*stage+100)%12);
    if((stage+room)%3===0){
      for(let i=0;i<3;i++)mesh(field,'gem',prop,x+(i-1)*.38,.52,z+i*.21,.28,1+i*.22,.27).rotation.z=(i-1)*.23;
    }else if((stage+room)%3===1){
      mesh(field,'branch',stone,x,.55,z,.54,1.1,.55);
      mesh(field,'cone',prop,x,1.37,z,.36,.64,.36);
    }else{
      for(let i=0;i<3;i++)mesh(field,'box',i===2?prop:stone,x,.15+i*.32,z,.81-i*.17,.26,.81-i*.17).rotation.y=i*.37;
    }
  }
  const gate=new T.Group();gate.position.z=balance.front+.35;field.add(gate);
  for(const x of [-1.3,1.3]){
    mesh(gate,'box',stone,x,1.25,0,.52,2.5,.66);
    mesh(gate,'box',0x9caa99,x,2.37,0,.70,.25,.77);
  }
  mesh(gate,'box',stone,0,2.65,0,3.2,.42,.69);
  mesh(gate,'gem',0xe0c285,0,2.76,.42,.21,.28,.13);
  const gateAccent=accents[(stage-1)%accents.length];
  for(const side of [-1,1]){
    const x=side*3.4,z=balance.front+1.45;
    mesh(field,'box',stone,x,.16,z,.95,.32,.81);
    mesh(field,'branch',0x9eaaa0,x,.75,z,.41,1.06,.41);
    mesh(field,'gem',gateAccent,x,1.61,z,.32,.56,.32);
    tree(field,side*6.7,balance.front+1.8,.88,stage+room,stage);
    mesh(field,'rock',stone,side*5.5,.27,balance.front+3.1,.65,.50,.48);
  }
  gate.userData.leaves=[-1,1].map(sign=>{
    const hinge=new T.Group();hinge.position.x=sign*1.02;gate.add(hinge);
    mesh(hinge,'box',0x76573e,-sign*.51,1.13,0,1.02,2.26,.16);
    for(const y of [.55,1.62])mesh(hinge,'box',0xb39b65,-sign*.51,y,.11,1,.10,.08);
    return hinge;
  });
  field.userData.gate=gate;
  return field;
}
function actor(type,style={}) {
  const g=new T.Group(); const shadow=mesh(g,'sphere',0x21382e,0,.024,0,.56,.024,.39);
  const rig = new T.Group(); g.add(rig);
  const tint=style.color ?? colors[type] ?? colors.wolf;
  const limbs=[];
  if(type==='slime'){
    mesh(rig,'sphere',tint,0,.4,0,.62,.48,.55);
    mesh(rig,'gem',0xb6d789,0,.63,.04,.34,.23,.33);
    for(const x of [-.18,.18])mesh(rig,'sphere',0x20332f,x,.49,.47,.063,.087,.05);
  } else if(type==='wolf'){
    mesh(rig,'rock',tint,0,.62,0,.48,.43,.81);
    mesh(rig,'rock',0xb4c1b6,0,.72,.65,.34,.32,.43);
    for(const x of [-.21,.21]){
      mesh(rig,'cone',tint,x,1.03,.56,.14,.39,.14);
      for(const z of [-.36,.35])limbs.push(mesh(rig,'box',0x556967,x,.29,z,.16,.44,.16));
    }
    const tail=mesh(rig,'cone',tint,0,.77,-.63,.16,.66,.16); tail.rotation.x=-.90;
  } else if(type==='gold'){
    mesh(rig,'sphere',0xe6bd59,0,.36,0,.43,.38,.42);
    mesh(rig,'gem',0xffe3a0,0,.57,.01,.24,.20,.22);
  } else if(type==='golem-pet'){
    mesh(rig,'rock',0x8e9f81,0,.40,0,.48,.46,.40);
    mesh(rig,'gem',0xb6e6c3,0,.56,.302,.18,.23,.10);
    for(const x of [-.38,.38])mesh(rig,'rock',0x758b74,x,.29,.035,.20,.26,.21);
  } else if(type==='dragon-pet'){
    mesh(rig,'rock',0xe08d61,0,.55,0,.35,.30,.42);
    mesh(rig,'rock',0xf2a66a,0,.69,.33,.25,.22,.27);
    for(const x of [-.36,.36])limbs.push(mesh(rig,'gem',0xf8c38b,x,.64,-.1,.36,.085,.28));
  } else if(type==='storm'||type==='frost'){
    mesh(rig,'gem',type==='storm'?0xffcc6b:0x94e8ff,0,.64,0,.24,.41,.23);
    for(const x of [-.3,.3])limbs.push(mesh(rig,'gem',0xf0fbff,x,.76,0,.12,.21,.12));
  } else if(type==='fairy'||type==='drone'){
    mesh(rig,'gem',tint,0,.83,0,.27,.36,.27);
    for(const x of [-.3,.3])limbs.push(mesh(rig,'gem',0xccecd5,x,.93,0,.29,.095,.16));
  } else {
    const heavy=type==='boss'||type==='golem';
    const skin=heavy?0x839780:0xd3a77a;
    for(const x of [-.19,.19]){
      limbs.push(mesh(rig,'box',heavy?stone:0x3b4f49,x,.32,0,.29,.60,.34));
      mesh(rig,'box',heavy?0x526951:0x59483b,x,.09,.12,.30,.18,.42);
    }
    mesh(rig,heavy?'rock':'box',tint,0,.85,0,heavy?.83:.68,heavy?.72:.60,.47);
    for(const x of [-.48,.48]){
      const arm=mesh(rig,heavy?'rock':'box',tint,x,.86,.03,heavy?.42:.24,heavy?.78:.55,.29); arm.rotation.z=x*.40;
      limbs.push(arm);
      mesh(rig,'sphere',skin,x,.68,.14,.13,.14,.13);
    }
    mesh(rig,heavy?'rock':'box',skin,0,1.41,.025,.58,.52,.55);
    mesh(rig,heavy?'rock':'sphere',type==='hero'?0x425b51:tint,0,1.60,-.02,.37,.26,.35);
    for(const x of [-.14,.14]){
      mesh(rig,'box',heavy?0xf1c77a:0x33322c,x,1.43,.317,.08,.07,.032);
      if(heavy)mesh(rig,'cone',0xadba91,x*2,1.78,0,.15,.49,.17);
    }
    if (type==='hero') {
      armorModel(rig,style.armorKind,tint,style.helm);
      weaponModel(rig,style.kind ?? 'bow',.54,.89,.31,style.awakeningColor??(style.awake?0xff9260:style.weaponAccent));
      if(style.awakeningColor){
        mesh(rig,'gem',style.awakeningColor,.54,1.16,.46,.12,.19,.12);
        mesh(rig,'gem',style.awakeningColor,.54,.70,.46,.075,.11,.075);
      }
      if(style.offhand==='shield'){
        shieldModel(rig,-.54,.90,.34,style.supportColor);
      } else if(style.offhand&&!['drone','turret'].includes(style.offhand))weaponModel(rig,style.offhand,-.53,.86,.22,0x80aba3);
    }
    if (type==='archer') weaponModel(rig,'bow',.49,.85,.30,0xb79d72);
    if (type==='healer') weaponModel(rig,'wand',.50,1,.21,0xab94c9);
    if(heavy) {
      mesh(rig,'gem',0xdfba73,0,.97,.39,.24,.29,.14);
      for(const x of [-.54,.54])mesh(rig,'rock',0x536b55,x,1.27,0,.37,.36,.35);
    }
  }
  if(style.region&&style.signature){
    const color=style.signature;
    if(style.region===2){
      for(const side of [-1,1])limbs.push(mesh(rig,'gem',color,side*.66,1.2,-.18,.53,.11,.35));
    } else if(style.region===3){
      const tail=mesh(rig,'branch',color,0,.75,-.48,.075,.77,.08);tail.rotation.x=-.68;
      mesh(rig,'gem',0xefc77b,0,1.04,-.77,.11,.19,.12);
    } else if(style.region===4){
      for(const side of [-1,1])mesh(rig,'gem',color,side*.43,1.36,.08,.28,.49,.27);
    } else if(style.region===5){
      for(const side of [-1,1])mesh(rig,'cone',color,side*.21,1.83,0,.13,.37,.15).rotation.z=side*.24;
    } else if(style.region===6){
      for(const side of [-1,1])mesh(rig,'box',color,side*.50,1.03,.06,.42,.19,.42);
      mesh(rig,'gem',0x8dfae6,0,1.43,.33,.17,.07,.04);
    }
  }
  if(style.eliteColor){
    const halo=mesh(g,'ring',style.eliteColor,0,.035,0,.78,.78,.78);halo.rotation.x=-Math.PI/2;
  }
  if(type==='boss'){
    g.scale.setScalar(style.hidden?1.65:2.08);
    for(const side of [-1,1]){
      if(['frost','meteor'].includes(style.pattern)){
        const wing=mesh(rig,'cone',tint,side*.95,1.07,-.38,.34,1.45,.38);
        wing.rotation.z=side*1.03;
      } else if(style.pattern==='battery'){
        mesh(rig,'box',0x344a4d,side*.72,1.34,.13,.34,.32,.9);
        mesh(rig,'gem',0xb4f4dc,side*.72,1.34,.62,.13,.13,.13);
      } else if(style.pattern==='rings'){
        const spike=mesh(rig,'gem',0xd9b4fa,side*.53,1.55,-.23,.24,.66,.24);
        spike.rotation.z=side*.51;
      } else if(style.pattern==='lanes'){
        mesh(rig,'box',0xf1cf81,side*.49,1.52,.21,.16,.51,.31);
      }
    }
  }
  g.userData={rig,limbs,shadow};
  return g;
}
function animate(model,data,t){
  const {rig,limbs}=model.userData;
  const running=Math.hypot(data.vx??0,data.vz??0)>.2;
  const wave=Math.sin(t*(running?12:4)+data.x);
  model.position.set(data.x,0,data.z);
  model.rotation.y=Math.PI*.5-(data.angle??0);
  rig.position.y=(running?.062:.025)*(1+wave);
  rig.rotation.z=data.hit>0?.12*wave:0;
  rig.rotation.x=data.wind>0?-.13:0;
  limbs.forEach((limb,i)=>{limb.rotation.x=wave*(i%2?1:-1)*(running?.47:.10);});
}
function visual(kind) {
  const g=new T.Group();
  if(kind==='shot') {
    mesh(g,'sphere',0xfbc47e,0,.30,0,.16,.135,.16);
    mesh(g,'cone',0xe78a55,0,.30,-.27,.135,.52,.135).rotation.x=-Math.PI/2;
  } else if(kind==='support-orb'||kind==='support-fire'||kind==='orbit-sphere'){
    mesh(g,'sphere',kind==='orbit-sphere'?0xd3affb:kind==='support-orb'?0x9fe8ff:0xf2a86d,0,.48,0,.17,.15,.17);
    mesh(g,'gem',kind==='support-orb'?0x6890dd:0xffd990,0,.48,-.15,.13,.12,.28);
  } else if(kind==='turret'){
    mesh(g,'tile',0x49676c,0,.11,0,.37,.16,.37);
    mesh(g,'box',0x83b1ab,0,.34,0,.42,.33,.32);
    mesh(g,'box',0xafddd1,0,.42,.24,.13,.11,.43);
  } else if(['plasma','absolute-ice','cataclysm'].includes(kind)){
    const color={plasma:0x65e4de,'absolute-ice':0xb0e6ff,cataclysm:0xd784f3}[kind];
    mesh(g,'gem',color,0,.44,0,.16,.15,kind==='absolute-ice'?.44:.28);
    mesh(g,'cone',0xeaf6ff,0,.44,-.28,.09,.30,.09).rotation.x=-Math.PI/2;
  } else if(kind==='impact-player'||kind==='impact-enemy'){
    const enemy=kind==='impact-enemy';
    const glow=new T.MeshBasicMaterial({color:enemy?0xffdc84:0xffaa8d,transparent:true,depthWrite:false});
    const core=new T.MeshBasicMaterial({color:0xfff3d5,transparent:true,depthWrite:false});
    g.userData.flash=[glow,core];
    const center=new T.Mesh(shapes.sphere,core);
    center.position.y=.82;center.scale.setScalar(.23);g.add(center);
    for(let i=0;i<6;i++){
      const theta=i*Math.PI/3;
      const spark=new T.Mesh(shapes.gem,glow);
      spark.position.set(Math.cos(theta)*.34,.82+Math.sin(theta)*.34,.06);
      spark.rotation.z=theta-Math.PI/2;spark.scale.set(.048,.31,.055);g.add(spark);
    }
  } else if(kind==='bullet'){
    mesh(g,'gem',0xffc678,0,.36,0,.085,.085,.38);
  } else if(kind==='boomerang'){
    for(const side of [-1,1])mesh(g,'box',0xffd38c,side*.16,.42,0,.40,.075,.14).rotation.y=side*.63;
  } else if(kind==='beam'||kind==='pet-lightning'){
    mesh(g,'box',kind==='beam'?0x7df4e5:0xffc969,0,.42,.5,.08,.085,1);
    mesh(g,'box',0xe7fff9,0,.43,.5,.03,.035,1);
  } else if(kind==='arrow') {
    mesh(g,'box',0xf6dca1,0,.42,0,.056,.055,.69);
    mesh(g,'gem',0xffedc1,0,.42,.36,.095,.073,.21);
  } else if(kind==='dragon') {
    const head=mesh(g,'rock',0xf7a562,0,.66,0,.36,.31,.44);
    head.rotation.y=.35;
    for(const side of [-1,1]){
      const wing=mesh(g,'cone',0xe67f54,side*.52,.58,-.15,.29,1,.28);
      wing.rotation.z=side*1.25;
      mesh(g,'cone',0xffd79c,side*.21,.94,.03,.14,.36,.14);
    }
  } else if(kind==='drop') {
    mesh(g,'gem',0xffcb72,0,.33,0,.18,.29,.16);
    mesh(g,'cone',0xc28e4b,0,.82,0,.055,.97,.055);
  } else {
    const ring=mesh(g,'ring',kind==='danger'?0xfb7867:kind==='blast'?0xfab26d:kind==='guard'?0x94e6f1:kind==='meteor-mark'?0xb575ec:kind==='toxic-field'?0x8dcb62:0xcce7ce,0,.068,0,1,1,1);
    ring.rotation.x=-Math.PI/2;
    if(kind==='danger'){
      const fill=new T.Mesh(shapes.tile,new T.MeshBasicMaterial({color:0x9e312b,transparent:true,opacity:.32,depthWrite:false}));
      fill.position.y=.035; fill.scale.set(.95,.008,.95); g.add(fill); g.userData.fill=fill;
    }
  }
  return g;
}

export function createScene(canvas,labels) {
  const renderer=new T.WebGLRenderer({canvas, antialias:true, alpha:false, powerPreference:'low-power'});
  renderer.outputColorSpace=T.SRGBColorSpace;
  renderer.toneMapping=T.ACESFilmicToneMapping; renderer.toneMappingExposure=1.37;
  const scene=new T.Scene();
  scene.background=new T.Color(0x132821);
  scene.fog=new T.Fog(0x132821,32,68);
  const camera=new T.OrthographicCamera(-14,14,10,-10,.1,120);
  scene.add(new T.HemisphereLight(0xe3f1e6,0x4a6658,2.30));
  const sun=new T.DirectionalLight(0xffe2b0,2.35); sun.position.set(-8,15,6); scene.add(sun);
  const fit=new ResizeObserver(()=>size());fit.observe(canvas);
  let field, level, player, styleKey, pet, petKey, supportDrone;
  const objects=new Map(), pool=new Map();
  const focal=new T.Vector3(), targetFocal=new T.Vector3(), world=new T.Vector3();
  const labelPool=[],healthPool=[];
  let pixelRatio=1;
  function size(){
    const w=canvas.clientWidth,h=canvas.clientHeight;
    if(!w||!h)return;
    renderer.setPixelRatio(Math.min(devicePixelRatio,pixelRatio));
    renderer.setSize(w,h,false);
    const aspect=w/h, half=Math.min(aspect<1.03?12.1:10.2,balance.entrance.cameraHalfWidth/aspect);
    camera.left=-half*aspect; camera.right=half*aspect; camera.top=half; camera.bottom=-half;
    camera.updateProjectionMatrix();
  }
  function clearObjects(){
    for(const {node,kind} of objects.values()){scene.remove(node); (pool.get(kind) ?? pool.set(kind,[]).get(kind)).push(node);}
    objects.clear();
  }
  function draw(profile,s,now,preview,rotation,selected,quality,portrait=false){
    const run=preview?null:profile.active, stage=run?.stage ?? selected;
    const t=now/1000;
    const room=run?.roomFlow?run.room:0, fieldKey=stage+'/'+room;
    if(level!==fieldKey){if(field)scene.remove(field);field=arena(scene,stage,room);level=fieldKey;}
    if(pixelRatio!==quality.pixelRatio){pixelRatio=quality.pixelRatio;size();}
    if(canvas.dataset.quality!==quality.name)canvas.dataset.quality=quality.name;
    const color={cloth:0x519787,leather:0xb28b60,chain:0x859e9f,iron:0x7995ac,magic:0x997ec0,mech:0x6baba6}[s.armorKind];
    const accents=[undefined,undefined,0x81b46d,0x7abce5,0xbc91e8,0xffcb6e,0xf97572];
    const helm=profile.loot.find(item=>item.id===profile.gear.head);
    const key=[s.main?.id,s.armorKind,color,s.dragon>=5,profile.gear.head,s.offhand?.id,s.supportAwakening?.name,s.awakening?.style,s.main?.awakened].join('/');
    if(key!==styleKey){
      if(player)scene.remove(player);
      if(supportDrone)scene.remove(supportDrone);
      supportDrone=s.offhand?.kind==='drone'?actor('drone',{color:s.supportAwakening?.color??0xf0be75}):null;
      if(supportDrone){supportDrone.scale.setScalar(.85);scene.add(supportDrone);}
      player=actor('hero',{color:s.dragon>=5?0xa64c43:color,kind:s.main?.kind, offhand:s.offhand?.kind, helm,armorKind:s.armorKind,weaponAccent:accents[s.main?.grade],awake:s.main?.awakened,awakeningColor:s.awakening?.color,supportColor:s.supportAwakening?.color});
      scene.add(player); styleKey=key;
    }
    const state=run?.p ?? {x:0,z:2.7,angle:1.4+rotation};
    animate(player,state,run?.t??t);
    if(supportDrone){
      const side=state.angle+Math.PI/2;
      animate(supportDrone,{x:state.x+Math.cos(side)*.78,z:state.z+Math.sin(side)*.78,angle:state.angle},run?.t??t);
    }
    player.scale.setScalar(run?1.18:1.85);
    const nextPetKey=profile.pet+'/'+Boolean(profile.evolvedPets?.[profile.pet]);
    if(petKey!==nextPetKey){
      if(pet)scene.remove(pet);
      pet=profile.pet?actor(['dragon','golem'].includes(profile.pet)?profile.pet+'-pet':profile.pet):null;
      if(pet){pet.scale.setScalar(profile.evolvedPets?.[profile.pet]?1.22:.9);scene.add(pet);}
      petKey=nextPetKey;
    }
    if(pet) animate(pet,{x:state.x+1.0+Math.sin(t*1.8)*.31,z:state.z+.89,angle:state.angle},run?.t??t);
    const full=Boolean(run?.roomFlow);
    const aspect=canvas.clientWidth/Math.max(1,canvas.clientHeight);
    const half=portrait?Math.max(2.15,1.8/aspect):full?Math.max(17.6,10.7/aspect):Math.min(aspect<1.03?12.1:10.2,balance.entrance.cameraHalfWidth/aspect);
    if(aspect>0){camera.left=-half*aspect;camera.right=half*aspect;camera.top=half;camera.bottom=-half;}
    camera.zoom=preview?1.06:1;
    const targetZ=full?(balance.front+balance.rear)/2:run?state.z-3.2:0;
    if(portrait){
      focal.set(0,1.50,state.z);
      camera.position.set(3.7,4.7,state.z+11);
    }else{
      focal.lerp(targetFocal.set(full?0:run?state.x*.16:0,0,targetZ),.16);
      camera.position.set(focal.x+(run?0:11),24,focal.z+20);
    }
    camera.lookAt(focal); camera.updateMatrixWorld();camera.updateProjectionMatrix();
    field.userData.gate.userData.leaves.forEach((hinge,i)=>{
      const target=run?.gateOpen?(i===0?-1:1)*1.32:0;
      hinge.rotation.y+=(target-hinge.rotation.y)*.22;
    });
    const used=new Set();
    function makeEnemy(kind){
      const [type,region,variant]=kind.split('/');
      const signature=signatureEnemies[Number(region)-1];
      const boss=regions[Number(region)-1].boss;
      if(type==='goblin')return actor('archer',{color:0xe1ac52});
      if(type==='boss'||type==='hidden')return actor('boss',{hidden:type==='hidden',color:type==='hidden'?0x9573ae:boss.color,pattern:boss.style});
      return actor(type,{region:Number(region),signature:signature.type===type?signature.color:null,
        eliteColor:eliteColors[variant],color:region==='1'?undefined:new T.Color(colors[type]).lerp(new T.Color(boss.color),.38).getHex()});
    }
    function attach(group,data,kind){
      const key=group+data.id; used.add(key);
      if(!objects.has(key)){
        const node=pool.get(kind)?.pop() ?? (group==='enemy'?makeEnemy(kind):visual(kind));
        scene.add(node); objects.set(key,{node,kind});
      }
      return objects.get(key).node;
    }
    if(run){
      for(const turret of [run.turret,run.abilityTurret]){
        if(!turret)continue;
        const gun=attach('support',turret,'turret');
        gun.position.set(turret.x,0,turret.z);
        gun.rotation.y=Math.PI*.5-turret.angle;
      }
      for(const e of run.enemies){
        animate(attach('enemy',e,e.type+'/'+run.stage+'/'+(e.variant??'')),e,run.t);
      }
      for(const a of run.shots){
        const kind=a.hostile?'shot': ['boomerang','plasma','absolute-ice','cataclysm'].includes(a.style)?a.style:
          a.style==='orb'?'support-orb':a.style==='spellbook'?'support-fire':
          ['pistol','revolver','machinegun','sniper','scatter','drone','turret'].includes(a.style)?'bullet':'arrow';
        const node=attach('shot',a,kind); node.position.set(a.x,0,a.z);node.rotation.y=Math.PI*.5-a.angle;
        node.scale.setScalar(a.style==='phoenix'?2.1:1);
        if(kind==='boomerang')node.rotation.y=run.t*16;
      }
      for(const d of run.drops){
        const node=attach('drop',d,'drop');node.position.set(d.x,Math.sin(d.t*8)*.09,d.z);node.rotation.y=d.t*3;
      }
      if(run.orbit){
        const orb=attach('orbit',{id:0},'orbit-sphere');
        orb.position.set(run.orbit.x,0,run.orbit.z);
      }
      for(const field of run.toxicFields??[]){
        const ring=attach('toxic',field,'toxic-field');
        ring.position.set(field.x,0,field.z);ring.scale.setScalar(field.r);
      }
      for(const meteor of run.meteors??[]){
        const marker=attach('meteor',meteor,'meteor-mark');
        marker.position.set(meteor.x,0,meteor.z);marker.scale.setScalar(meteor.r);
      }
      for(const zone of run.zones){
        const node=attach('zone',zone,'danger'); node.position.set(zone.x,0,zone.z); node.scale.setScalar(zone.r);
        node.userData.fill.material.opacity=.19+Math.max(0,.52-zone.t)*.49;
      }
      for(const e of run.effects) if(e.kind!=='hit') {
        const node=attach('effect',e,e.kind);node.position.set(e.x,0,e.z);if(e.kind==='beam'||e.kind==='pet-lightning'){
          node.rotation.y=Math.PI*.5-e.angle;
          node.scale.set(1,1,e.length);
        } else if(node.userData.flash){
          const fade=Math.min(1,e.t/.16);
          for(const material of node.userData.flash)material.opacity=fade;
          node.scale.setScalar((e.r??1)*(1.18-fade*.4));
          node.rotation.y=-.20;
        }else node.scale.setScalar((e.r??1.8)*(1.12-e.t*.65));
      }
    }
    for(const [k,{node,kind}] of objects) if(!used.has(k)){
      scene.remove(node);objects.delete(k);(pool.get(kind)??pool.set(kind,[]).get(kind)).push(node);
    }
    renderer.render(scene,camera);
    let healthShown=0;
    for(const enemy of run?.enemies??[]){
      if(enemy.hp<=0)continue;
      world.set(enemy.x,enemy.type==='boss'||enemy.type==='hidden'?3.88:enemy.type==='slime'?1.18:2.13,enemy.z).project(camera);
      if(Math.abs(world.x)>1||Math.abs(world.y)>1)continue;
      let bar=healthPool[healthShown++];
      if(!bar){
        bar=document.createElement('span');bar.className='enemy-health';bar.ariaHidden='true';
        bar.append(document.createElement('i'));labels.append(bar);healthPool.push(bar);
      }
      bar.hidden=false;
      bar.style.left=(world.x*.5+.5)*100+'%';
      bar.style.top=(.5-world.y*.5)*100+'%';
      bar.firstElementChild.style.transform='scaleX('+Math.min(1,enemy.hp/enemy.max)+')';
    }
    for(let i=healthShown;i<healthPool.length;i++)healthPool[i].hidden=true;
    let shown=0;
    if(run&&profile.settings.damage){
      const effects=run.effects;
      for(const priority of [2,1,0])for(let i=effects.length-1;i>=0&&shown<quality.labelLimit;i--){
        const e=effects[i];
        if(e.kind!=='hit'||(e.hostile?2:e.critical?1:0)!==priority)continue;
        world.set(e.x,1.6+(1-e.t)*1.2,e.z).project(camera);
        if(Math.abs(world.x)>1.08||Math.abs(world.y)>1.08)continue;
        let value=labelPool[shown++];
        if(!value){
          value=document.createElement('span');
          labelPool.push(value);
          labels.append(value);
        }
        value.hidden=false;
        value.className=e.hostile?'hit enemy-hit':e.critical?'hit crit':'hit';
        const content=String(e.value);
        if(value.textContent!==content)value.textContent=content;
        value.style.left=(world.x*.5+.5)*100+'%';
        value.style.top=(.5-world.y*.5)*100+'%';
      }
    }
    for(let i=shown;i<labelPool.length;i++)labelPool[i].hidden=true;

  }
  return { draw, resize:size, dispose(){
    labels.replaceChildren();labelPool.length=0;
    fit.disconnect(); clearObjects();
    for(const nodes of pool.values())for(const node of nodes)node.traverse(child=>{child.userData.fill?.material.dispose();child.userData.flash?.forEach(material=>material.dispose());});
    renderer.dispose(); renderer.forceContextLoss();
  } };
}
