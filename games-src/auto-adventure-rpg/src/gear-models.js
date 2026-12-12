import * as T from 'three';

const geometryCache=new Map();
const materials=new Map();
const steel=0xabbac3, iron=0x354657, gold=0xc79856, wood=0x774526, hide=0x503525;
const silver=0xe3ebed, violet=0x9965dc;
const orb=new T.SphereGeometry(1,12,8);
function part(group,geometry,color,metalness=0){
  const key=color+'/'+metalness;
  if(!materials.has(key))materials.set(key,new T.MeshStandardMaterial({
    color,metalness,roughness:metalness?.32:.78,
  }));
  const mesh=new T.Mesh(geometry,materials.get(key));
  group.add(mesh);
  return mesh;
}
function cached(key,create){
  if(!geometryCache.has(key))geometryCache.set(key,create());
  return geometryCache.get(key);
}
function plate(group,outline,depth,color,metalness=0){
  const geometry=cached(JSON.stringify([outline,depth]),()=>{
    const shape=new T.Shape(outline.map(([x,y])=>new T.Vector2(x,y)));
    return new T.ExtrudeGeometry(shape,{depth,bevelEnabled:true,bevelThickness:.018,bevelSize:.018,bevelSegments:1,steps:1});
  });
  return part(group,geometry,color,metalness);
}
function curve(group,path,radius,color,metalness=0){
  const geometry=cached(JSON.stringify([path,radius]),()=>{
    const points=path.map(([x,y,z=0])=>new T.Vector3(x,y,z));
    const line=points.length===2?new T.LineCurve3(...points):new T.CatmullRomCurve3(points);
    return new T.TubeGeometry(line,points.length*4,radius,6,false);
  });
  return part(group,geometry,color,metalness);
}
function stud(group,color,x,y,z,size){
  const node=part(group,orb,color,.35);
  node.position.set(x,y,z);node.scale.setScalar(size);
  return node;
}
function mount(parent,x,y,z){
  const group=new T.Group();
  group.position.set(x,y,z);
  parent.add(group);
  return group;
}

const firearm={
  pistol:{length:.51,stock:0,accent:steel},
  revolver:{length:.61,stock:0,accent:gold},
  scatter:{length:.88,stock:.31,accent:wood},
  sniper:{length:1.17,stock:.40,accent:iron},
  machinegun:{length:.91,stock:.36,accent:0x687f65},
  laser:{length:1.03,stock:.26,accent:0x3faea5},
};
export function weaponModel(parent,kind,x,y,z,accent){
  const g=mount(parent,x,y,z);
  if(kind==='bow'||kind==='crossbow'){
    const limbs=[[-.04,-.65,.04],[.13,-.48,.04],[.20,-.22,.04],[.22,0,.04],[.20,.22,.04],[.13,.48,.04],[-.04,.65,.04]];
    const bow=mount(g,-.10,0,0);
    bow.rotation.y=.62;
    if(kind==='crossbow'){
      bow.rotation.z=Math.PI/2;bow.scale.setScalar(.66);bow.position.z=.39;
      curve(g,[[0,0,-.24],[0,.04,.60]],.073,wood);
      curve(g,[[0,.09,.12],[0,.09,.66]],.028,steel,.55);
    }
    curve(bow,limbs,.046,wood);
    curve(bow,limbs.map(([a,b,c])=>[a+.037,b,c+.013]),.017,accent??gold,.30);
    curve(bow,[limbs[0],limbs.at(-1)],.010,0xefe2bb);
    curve(bow,[[.22,-.105,.04],[.22,.105,.04]],.064,hide);
    for(const side of [-1,1])stud(bow,gold,-.04,side*.65,.04,.043);
  }else if(kind==='blade'||kind==='dagger'){
    const sword=kind==='blade', length=sword?.86:.47, width=sword?.105:.078;
    g.rotation.z=-.24;
    curve(g,[[0,-.28,.02],[0,.06,.02]],.057,hide);
    for(let y=-.22;y<.02;y+=.06)curve(g,[[-.054,y,.044],[-.003,y+.024,.077],[.058,y+.032,.043]],.012,gold);
    plate(g,[[-width,.08],[width,.08],[width*.88,length-.13],[0,length],[-width*.63,length-.14]],.042,steel,.66);
    plate(g,[[0,.09],[width*.44,.12],[0,length],[-.022,length-.12]],.050,silver,.65);
    curve(g,[[-width*1.75,.01],[0,.055],[width*1.75,.01]],.038,accent??gold,.44);
    stud(g,gold,0,-.275,.03,.071);
  }else if(kind==='wand'){
    curve(g,[[.04,-.40],[0,-.02],[.04,.33],[-.02,.58]],.049,wood);
    const color=accent??violet;
    for(const sign of [-1,1])curve(g,[[.04,.33],[sign*.13,.54],[sign*.11,.71],[sign*.035,.76]],.027,gold,.45);
    const crystal=stud(g,color,0,.61,.018,.115);crystal.scale.y=.185;
    stud(g,0xf4dcff,.028,.65,.112,.036);
  }else if(kind==='boomerang'){
    g.rotation.x=-.42;
    const wings=[[-.47,.30],[-.34,.37],[0,.10],[.35,.38],[.50,.29],[.12,-.03],[0,-.09],[-.14,-.035]];
    plate(g,wings,.062,wood);
    curve(g,[[-.39,.30,.09],[0,.04,.09],[.41,.30,.09]],.023,accent??gold,.46);
    for(const side of [-1,1])stud(g,steel,.33*side,.27,.1,.035);
  }else if(kind==='spellbook'){
    g.rotation.y=-.19;
    const cover=[[-.17,-.23],[.17,-.23],[.17,.24],[-.17,.24]];
    plate(g,cover,.12,0x5f3f80);
    plate(g,[[-.128,-.199],[.155,-.199],[.155,.207],[-.128,.207]],.146,0xe7d3a1);
    const lid=mount(g,0,0,.143);
    plate(lid,cover,.035,0x654588);
    curve(lid,[[-.105,0,.042],[0,.11,.042],[.105,0,.042],[0,-.11,.042],[-.105,0,.042]],.017,gold,.46);
  }else if(kind==='orb'){
    stud(g,0x81cbe7,0,.075,.10,.155);
    for(let i=0;i<3;i++){
      const ring=part(g,cached('orb-cage',()=>new T.TorusGeometry(.188,.018,5,18)),gold,.55);
      ring.position.set(0,.075,.10);ring.rotation.y=i*Math.PI/3;
    }
  }else if(firearm[kind]){
    const {length,stock,accent:finish}=firearm[kind];
    const gun=mount(g,0,0,.15);
    gun.rotation.y=-Math.PI/2;
    const barrel=accent??(kind==='laser'?0x85fbe1:steel);
    plate(g,[[-.13,.09],[.27,.09],[.29,.24],[-.10,.25],[-.19,.19]],.16,finish,.42);
    plate(g,[[-.06,.11],[.09,.10],[.008,-.23],[-.145,-.20]],.145,hide);
    if(stock)plate(g,[[-stock,.09],[-.08,.13],[-.07,.20],[-stock,.23],[-stock-.035,.16]],.135,finish,.26);
    const offsets=kind==='scatter'?[.035,.145]:[.09];
    for(const offset of offsets){
      curve(g,[[.14,.18,offset],[length-.12,.18,offset]],kind==='laser'?.060:.043,barrel,.58);
      curve(g,[[length-.17,.18,offset],[length-.10,.18,offset]],.056,iron,.45);
      stud(g,0x172025,length-.088,.18,offset,.028);
    }
    if(kind==='sniper')curve(g,[[.02,.33,.09],[.46,.33,.09]],.059,iron,.44);
    if(kind==='revolver'||kind==='machinegun'){
      const cylinder=stud(g,kind==='revolver'?gold:iron,.17,.105,.09,.105);
      cylinder.scale.y=kind==='machinegun'?.17:.088;
    }
    if(kind==='laser')for(const n of [0,1,2])curve(g,[[.27+n*.13,.12,.16],[.32+n*.13,.23,.16]],.029,0x77e9e3,.50);
    for(const n of [0,1,2])stud(g,gold,-.07+n*.095,.15,.177,.022);
  }
}

const breast=[[-.43,.17],[-.27,.32],[-.14,.34],[0,.24],[.14,.34],[.27,.32],[.43,.17],[.32,-.20],[.22,-.33],[-.22,-.33],[-.32,-.20]];
const armorStyles={
  cloth:{trim:0xe0c397,back:0x365952}, leather:{trim:gold,back:hide}, chain:{trim:silver,back:iron},
  iron:{trim:silver,back:iron}, magic:{trim:0xd1aff8,back:0x463761}, mech:{trim:0xffae58,back:0x263b44},
};
export function armorModel(parent,kind,color,helmet){
  const {trim,back}=armorStyles[kind]??armorStyles.cloth;
  const front=mount(parent,0,.88,.23);
  const hard=['iron','chain','mech'].includes(kind);
  plate(front,breast,.065,color,hard?.50:0);
  curve(front,[[-.27,.31,.086],[0,.24,.09],[.27,.31,.086]],.027,trim,hard?.40:0);
  curve(front,[[-.29,-.22,.085],[0,-.25,.10],[.29,-.22,.085]],.045,back);
  plate(front,[[-.08,-.31],[.08,-.31],[.08,-.18],[-.08,-.18]],.10,trim,.45);
  if(kind==='cloth'||kind==='magic'){
    const mantle=mount(parent,0,.87,-.25);mantle.rotation.x=-.14;
    plate(mantle,[[-.27,.38],[.24,.37],[.39,-.48],[.08,-.56],[-.37,-.43]],.046,back);
    curve(mantle,[[-.37,-.43,-.02],[.08,-.56,-.02],[.39,-.48,-.02]],.018,trim);
    if(kind==='magic'){
      curve(front,[[-.15,.02,.11],[0,.16,.11],[.15,.02,.11],[0,-.14,.11],[-.15,.02,.11]],.023,trim,.24);
      stud(front,0xb6ecf3,0,.01,.13,.081);
    }else curve(front,[[-.22,.18,.1],[-.09,.05,.10],[.16,-.19,.1]],.021,trim);
  }
  if(kind==='leather')for(const side of [-1,1]){
    curve(front,[[side*.29,.23,.092],[side*.22,.02,.10],[side*.32,-.18,.09]],.044,back);
    for(const y of [-.12,.02,.17])stud(front,trim,side*.25,y,.136,.029);
  }
  if(kind==='chain')for(let row=0;row<4;row++)for(let i=-2;i<=2;i++){
    const link=cached('chain',()=>new T.TorusGeometry(.041,.010,4,8));
    const ring=part(front,link,trim,.60);ring.position.set(i*.106+(row%2)*.041,.16-row*.092,.088);ring.rotation.y=i*.09;
  }
  if(kind==='iron'||kind==='mech')for(const side of [-1,1]){
    const guards=mount(parent,side*.44,1.11,.04);guards.rotation.z=-side*.30;
    plate(guards,[[-.14,-.18],[-.23,.05],[-.10,.17],[.16,.17],[.24,.03],[.15,-.16]],.28,back,.56);
    for(const y of [-.12,.01,.13])curve(guards,[[-.13,y,.31],[.12,y+.04,.31]],.030,trim,.5);
    curve(front,[[side*.28,.20,.12],[side*.09,.04,.12],[side*.18,-.13,.12]],.027,trim,.42);
    stud(front,kind==='mech'?0x7effed:gold,side*.18,-.13,.14,.037);
  }
  if(helmet){
    const helmetColor=helmet.kind==='iron'?steel:helmet.kind==='magic'?violet:color;
    const dome=stud(parent,helmetColor,0,1.61,.016,.32);dome.scale.set(.36,.225,.325);
    const brow=mount(parent,0,1.54,.30);
    curve(brow,[[-.32,-.06],[0,.035],[.32,-.06]],.048,trim,.50);
    for(const side of [-1,1]){
      plate(brow,[[side*.18,-.03],[side*.33,-.075],[side*.29,-.26],[side*.21,-.20]],.055,back,.36);
      stud(brow,trim,side*.28,-.095,.076,.025);
    }
  }
}

export function shieldModel(parent,x,y,z,accent){
  const g=mount(parent,x,y,z);
  g.rotation.y=-.24;
  const contour=[[-.24,.22],[0,.32],[.24,.22],[.20,-.10],[0,-.34],[-.20,-.10]];
  plate(g,contour,.10,wood);
  curve(g,[...contour,contour[0]].map(([x,y])=>[x,y,.11]),.033,steel,.58);
  for(const side of [-1,1])for(const y of [-.10,.16])stud(g,gold,side*.125,y,.128,.025);
  stud(g,accent??gold,0,.015,.125,.093);
}
