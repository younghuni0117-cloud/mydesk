import {DOG} from './robotdog-rig.mjs?v=dog59';
// Real reward accounting. Display thresholds never alter rewards used by PPO.
export function supportAssessment(support,feet,potential,up,goal){const foot=Math.max(0,support?.foot||0),other=Math.max(0,support?.other||0),sum=foot+other,fraction=sum>1?foot/sum:0,count=feet.filter(Boolean).length,recovering=goal==='recover'&&(potential<.55||up<.55),gate=recovering?1:.15+.85*fraction;return{fraction,count,gate,quality:fraction*Math.min(1,count/2),bonus:potential*fraction,penalty:recovering?0:4*Math.min(1,other/(DOG.mass*DOG.gravity))};}
export class RewardLedger{
 constructor(episode){this.episode=episode;this.total=0;this.positive=0;this.negative=0;this.pending=new Map();this.events=[];this.sequence=0;this.lastFlush=0;}
 add(key,label,delta,point,time){if(!Number.isFinite(delta)||!delta)return;this.total+=delta;if(delta>0)this.positive+=delta;else this.negative+=delta;const id=key+(delta>0?'+':'-'),entry=this.pending.get(id)||{key,label,value:0,point:[...point]};entry.value+=delta;entry.point=[...point];this.pending.set(id,entry);}
 flush(time,force=false){this.events=this.events.filter(e=>time-e.time<1.2);if(!force&&time-this.lastFlush<.5)return;this.lastFlush=time;const qualifying=[...this.pending.values()].filter(e=>e.value>=1||e.value< -1).sort((a,b)=>Math.abs(b.value)-Math.abs(a.value)).slice(0,3);for(const event of qualifying)this.events.push({...event,id:this.episode+':'+(++this.sequence),time});this.events=this.events.slice(-6);this.pending.clear();}
}

// Pitch is measured from physical front/rear shoulder centres, relative to the underlying terrain grade.
export function levelAssessment({front,rear,groundFront=0,groundRear=0,goal='stand',potential=1,up=1,supported=1,speed=0,target=.4,rate=0}){
 const travel=goal==='move'||goal==='backward',span=Math.max(.001,Math.hypot(front[0]-rear[0],front[2]-rear[2])),heightDifference=front[1]-rear[1],pitch=Math.atan2(heightDifference,span),terrainPitch=Math.atan2(groundFront-groundRear,span),error=pitch-terrainPitch,angle=Math.abs(error);
 const quality=Math.exp(-((Math.max(0,angle-(travel?10:0)*Math.PI/180)/(10*Math.PI/180))**2)),enabled=goal==='recover'?potential>.72&&up>.8:potential>.45&&up>.55,motion=travel?Math.max(0,Math.min(1,speed*(goal==='backward'?-1:1)/Math.max(.05,target))):1,excess=Math.max(0,Math.min(1,(angle-(travel?10:5)*Math.PI/180)/(25*Math.PI/180)));
 // Travel has an explicit tilt cost, without additionally suppressing task and progress rewards.
 return{heightDifference,pitch,terrainPitch,error,quality,enabled,gate:enabled&&!travel?.2+.8*quality:1,bonus:enabled?2*potential*supported*motion*quality:0,penalty:enabled?6*excess**2:0,ratePenalty:enabled?.10*Math.min(9,rate*rate):0};
}

// A soft task objective, never a controller: stepping and bending remain available to the policy.
export function standAssessment({goal,q,referenceQ,height,referenceHeight,kneeGaps,referenceKneeGaps,kneeForce=0,footFraction=0,footCount=0,potential=0,up=0}){
 if(goal!=='stand')return{enabled:false,gate:1,bonus:0,posePenalty:0,kneePenalty:0,contactPenalty:0,safe:true};
 const jointRMS=Math.sqrt(q.reduce((sum,v,i)=>sum+(v-referenceQ[i])**2,0)/q.length),heightError=height-referenceHeight,quality=Math.exp(-((jointRMS/.45)**2)-((heightError/.12)**2)),clearances=kneeGaps.map((gap,i)=>({gap,margin:Math.max(.035,Math.min(.12,referenceKneeGaps[i]*.45))})),near=clearances.map(({gap,margin})=>Math.max(0,Math.min(1,(margin-gap)/margin))),lowest=clearances.reduce((a,v,i)=>v.gap<clearances[a].gap?i:a,0),posePenalty=2*Math.min(4,(Math.max(0,jointRMS-.15)/.55)**2)+3*Math.min(4,(Math.max(0,Math.abs(heightError)-.035)/.15)**2),kneePenalty=5*near.reduce((s,v)=>s+v*v,0)/4,contactPenalty=8*Math.min(2,Math.max(0,kneeForce)/(DOG.mass*DOG.gravity));
 return{enabled:true,jointRMS,heightError,quality,lowest,kneeGaps:[...kneeGaps],gate:.1+.9*quality,bonus:3*quality*potential*footFraction,posePenalty,kneePenalty,contactPenalty,safe:jointRMS<.35&&Math.abs(heightError)<.085&&kneeGaps.every(g=>g>.02)&&kneeForce<1&&footCount>=3&&footFraction>.9&&potential>.72&&up>.9};
}

// Travel rewards distinguish a stopped robot even for slow commands. No physical controller.
export const TRAVEL_REWARD_VERSION='travel-rewards-v3';
export function travelAssessment(speed,lateral,target){
 const command=Math.max(.05,Math.abs(target)),forward=speed*Math.sign(target||1),width=Math.max(.08,Math.min(.5,command*.5));
 return{tracking:Math.exp(-(((speed-target)/width)**2)-lateral*lateral),idle:2*Math.max(0,Math.min(2,1-forward/(command*.5)))};
}
// Only sustained foot contacts count; touchdown and swing motion are not slipping.
export function footSlipCost(before,after,previousContacts,contacts,normals,dt){
 let cost=0;for(let i=0;i<4;i++)if(previousContacts[i]&&contacts[i]){const v=after[i].map((x,j)=>(x-before[i][j])/dt),n=normals[i],vn=v.reduce((s,x,j)=>s+x*n[j],0),tangent=v.map((x,j)=>x-vn*n[j]);cost+=Math.min(1,tangent.reduce((s,x)=>s+x*x,0));}return .5*cost/4;
}
// 80 N·m is a reward reference, not a change to the imported actuator limit.
export function travelEffortCost(torques){return .02*torques.reduce((s,t)=>s+Math.min(4,(t/80)**2),0)/torques.length;}

// Excess speed must not buy unlimited progress reward at the expense of command tracking.
export function travelProgress(displacement,target,dt){const limit=Math.max(.05,Math.abs(target))*dt;return 3*Math.max(-limit,Math.min(limit,displacement*Math.sign(target||1)));}
