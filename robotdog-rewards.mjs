import {DOG} from './robotdog-rig.mjs?v=dog69';
export const visibleReward=value=>Number.isFinite(value)&&Math.abs(value)>=.05;
export const formatRewardValue=value=>(value>0?'+':'−')+Math.abs(value).toFixed(1);
// Real reward accounting. Display thresholds never alter rewards used by PPO.
export function supportAssessment(support,feet,potential,up,goal){const foot=Math.max(0,support?.foot||0),other=Math.max(0,support?.other||0),sum=foot+other,fraction=sum>1?foot/sum:0,count=feet.filter(Boolean).length,recovering=goal==='recover'&&(potential<.55||up<.55),gate=recovering?1:.15+.85*fraction;return{fraction,count,gate,quality:fraction*Math.min(1,count/2),bonus:potential*fraction,penalty:recovering?0:4*Math.min(1,other/(DOG.mass*DOG.gravity))};}
export class RewardLedger{
 constructor(episode){this.episode=episode;this.total=0;this.positive=0;this.negative=0;this.pending=new Map();this.events=[];this.sequence=0;this.lastFlush=0;}
 add(key,label,delta,point,time){if(!Number.isFinite(delta)||!delta)return;this.total+=delta;if(delta>0)this.positive+=delta;else this.negative+=delta;const id=key+(delta>0?'+':'-'),entry=this.pending.get(id)||{key,label,value:0,point:[...point]};entry.value+=delta;entry.point=[...point];this.pending.set(id,entry);}
 flush(time,force=false){this.events=this.events.filter(e=>time-e.time<1.2);if(!force&&time-this.lastFlush<.5)return;this.lastFlush=time;const qualifying=[...this.pending.values()].filter(e=>visibleReward(e.value)).sort((a,b)=>Math.abs(b.value)-Math.abs(a.value));const selected=[...new Set([qualifying.find(e=>e.value>0),qualifying.find(e=>e.value<0),...qualifying].filter(Boolean))].slice(0,3);for(const event of selected)this.events.push({...event,id:this.episode+':'+(++this.sequence),time});this.events=this.events.slice(-6);this.pending.clear();}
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
export const TRAVEL_REWARD_VERSION='terrain-posture-v8';
export function travelAssessment(speed,lateral,target){
 const command=Math.max(.05,Math.abs(target)),forward=speed*Math.sign(target||1),width=Math.max(.08,Math.min(.5,command*.5));
 return{tracking:Math.exp(-(((speed-target)/width)**2)-lateral*lateral),idle:2*Math.max(0,Math.min(2,1-forward/(command*.5)))};
}
// Only sustained foot contacts count; touchdown and swing motion are not slipping.
export function footSlipCost(before,after,previousContacts,contacts,normals,dt,groundVelocity=[0,0,0]){
 let cost=0;for(let i=0;i<4;i++)if(previousContacts[i]&&contacts[i]){const v=after[i].map((x,j)=>(x-before[i][j])/dt-groundVelocity[j]),n=normals[i],vn=v.reduce((s,x,j)=>s+x*n[j],0),tangent=v.map((x,j)=>x-vn*n[j]);cost+=Math.min(1,tangent.reduce((s,x)=>s+x*x,0));}return .5*cost/4;
}
// 80 N·m is a reward reference, not a change to the imported actuator limit.
export function travelEffortCost(torques){return .02*torques.reduce((s,t)=>s+Math.min(4,(t/80)**2),0)/torques.length;}

// Excess speed must not buy unlimited progress reward at the expense of command tracking.
export function travelProgress(displacement,target,dt){const limit=Math.max(.05,Math.abs(target))*dt;return (target>0?6:3)*Math.max(-limit,Math.min(limit,displacement*Math.sign(target||1)));}

// One-second impulse window: a normal swing never requires every foot to stay down.
export class TravelPosture{
 constructor(){this.window=[];this.clock=0;this.frontImpulse=0;this.totalImpulse=0;this.windowTime=0;this.tilt=0;this.low=0;this.front=0;this.totals={seconds:0,tiltSeconds:0,lowSeconds:0,frontDeficitSeconds:0,trackingError:0,torqueSaturation:0,jointLimit:0,frontTrackingError:0,frontTorqueSaturation:0,frontJointLimit:0};}
 step({dt,enabled,forces=[0,0,0,0],pitch=0,height=0,referenceHeight=0,trackingError=0,torqueSaturation=0,jointLimit=0,frontTrackingError=0,frontTorqueSaturation=0,frontJointLimit=0}){
  this.clock+=dt;
  if(!enabled){this.window=[];this.windowTime=0;this.frontImpulse=this.totalImpulse=0;this.tilt=this.low=this.front=0;return{enabled:false,frontFraction:null,tiltCost:0,heightCost:0,frontCost:0,totalCost:0,tiltDuration:0,lowDuration:0,frontDuration:0};}
  const front=(forces[0]+forces[1])*dt,total=forces.reduce((a,b)=>a+b,0)*dt;this.window.push({end:this.clock,front,total,dt});this.frontImpulse+=front;this.totalImpulse+=total;this.windowTime+=dt;
  while(this.window.length&&this.window[0].end<=this.clock-1+1e-9){const old=this.window.shift();this.frontImpulse-=old.front;this.totalImpulse-=old.total;this.windowTime-=old.dt;}
  const fraction=this.totalImpulse>1e-6?Math.max(0,Math.min(1,this.frontImpulse/this.totalImpulse)):null,frontBad=this.windowTime>=1-1e-8&&this.totalImpulse> DOG.mass*DOG.gravity*.2&&fraction<.2,tiltBad=Math.abs(pitch)>10*Math.PI/180+1e-9,drop=referenceHeight-height,lowBad=drop>.08+1e-9;
  this.tilt=tiltBad?this.tilt+dt:0;this.low=lowBad?this.low+dt:0;this.front=frontBad?this.front+dt:0;
  const ramp=t=>Math.max(0,Math.min(1,(t-.5)/.5)),tiltCost=.4*ramp(this.tilt)*Math.min(1,Math.max(0,(Math.abs(pitch)*180/Math.PI-10)/15)),heightCost=.3*ramp(this.low)*Math.min(1,Math.max(0,(drop-.08)/.12)),frontCost=.3*ramp(this.front)*Math.min(1,Math.max(0,(.2-(fraction??.2))/.2));
  const t=this.totals;t.seconds+=dt;t.tiltSeconds+=this.tilt>.5+1e-9?dt:0;t.lowSeconds+=this.low>.5+1e-9?dt:0;t.frontDeficitSeconds+=this.front>.5+1e-9?dt:0;t.trackingError+=trackingError*dt;t.torqueSaturation+=torqueSaturation*dt;t.jointLimit+=jointLimit*dt;t.frontTrackingError+=frontTrackingError*dt;t.frontTorqueSaturation+=frontTorqueSaturation*dt;t.frontJointLimit+=frontJointLimit*dt;
  return{enabled:true,frontFraction:fraction,tiltDuration:this.tilt,lowDuration:this.low,frontDuration:this.front,tiltCost,heightCost,frontCost,totalCost:Math.min(1,tiltCost+heightCost+frontCost)};
 }
 summary(){const t=this.totals,n=Math.max(1e-9,t.seconds);return{...t,tiltRate:t.tiltSeconds/n,lowRate:t.lowSeconds/n,frontDeficitRate:t.frontDeficitSeconds/n,trackingError:t.trackingError/n,torqueSaturation:t.torqueSaturation/n,jointLimit:t.jointLimit/n,frontTrackingError:t.frontTrackingError/n,frontTorqueSaturation:t.frontTorqueSaturation/n,frontJointLimit:t.frontJointLimit/n};}
}
export function averageGaitMetrics(results){
 const rows=results.map(r=>r.gait).filter(Boolean),seconds=rows.reduce((s,r)=>s+r.seconds,0);if(!seconds)return{seconds:0};
 const out={seconds:seconds/results.length};for(const key of ['tiltRate','lowRate','frontDeficitRate','trackingError','torqueSaturation','jointLimit','frontTrackingError','frontTorqueSaturation','frontJointLimit'])out[key]=rows.reduce((s,r)=>s+(r[key]||0)*r.seconds,0)/seconds;return out;
}
export function gaitDoesNotRegress(next,old){
 if(!old||old.seconds<1)return true;
 return !!next&&next.seconds>=old.seconds*.8&&['tiltRate','lowRate','frontDeficitRate'].every(key=>Number.isFinite(next[key])&&next[key]<=old[key]+.05);
}

// Integrate the commanded planar trajectory, not the direction a spinning body happens to face.
const wrapAngle=a=>Math.atan2(Math.sin(a),Math.cos(a));
export class CommandPath{
 constructor(position,heading){this.origin=[...position];this.reference=[...position];this.heading=heading;this.previousHeading=heading;this.actualYaw=0;this.desiredYaw=0;this.elapsed=0;this.badDuration=0;this.progress=0;this.totals={heading:0,bad:0,rate2:0,cross2:0,wrong:0};}
 step({position,previous,heading,speed,yawRate,dt}){
  const actualRate=wrapAngle(heading-this.previousHeading)/dt;this.previousHeading=heading;this.actualYaw+=actualRate*dt;const mid=this.heading+yawRate*dt/2,c=Math.cos(mid),s=Math.sin(mid);this.reference[0]+=speed*c*dt;this.reference[2]-=speed*s*dt;this.heading+=yawRate*dt;this.desiredYaw+=yawRate*dt;this.elapsed+=dt;
  const error=this.actualYaw-this.desiredYaw,excess=Math.max(0,Math.abs(error)-10*Math.PI/180),cross=(position[0]-this.reference[0])*Math.sin(this.heading)+(position[2]-this.reference[2])*Math.cos(this.heading),projected=(position[0]-previous[0])*c-(position[2]-previous[2])*s;
  this.progress+=projected;this.badDuration=excess>1e-9?this.badDuration+dt:0;const grace=Math.max(0,Math.min(1,(this.badDuration-.3)/.5)),rateError=actualRate-yawRate,width=Math.max(.25,Math.abs(yawRate)*.5);
  const t=this.totals;t.heading+=Math.abs(error)*dt;t.bad+=excess>1e-9?dt:0;t.rate2+=rateError**2*dt;t.cross2+=cross**2*dt;t.wrong+=Math.abs(yawRate)>.03&&actualRate*Math.sign(yawRate)<-.1?dt:0;
  return{error,actualRate,desiredRate:yawRate,crossTrack:cross,projected,gate:Math.exp(-((excess/(20*Math.PI/180))**2)),yawTracking:Math.exp(-((rateError/width)**2)),headingCost:.5*grace*Math.min(1,(excess/(30*Math.PI/180))**2),rateCost:.5*Math.min(4,(rateError/.5)**2),pathCost:.3*Math.min(4,(cross/.5)**2)};
 }
 summary(){const n=Math.max(1e-9,this.elapsed),t=this.totals;return{seconds:this.elapsed,headingError:t.heading/n,headingBadRate:t.bad/n,yawRateRMSE:Math.sqrt(t.rate2/n),crossTrackRMS:Math.sqrt(t.cross2/n),wrongTurnRate:t.wrong/n,actualYaw:this.actualYaw,desiredYaw:this.desiredYaw,endHeadingError:this.actualYaw-this.desiredYaw};}
}
export function directionSuccess(motion,target){return !motion||motion.seconds<.5||Math.abs(motion.endHeadingError)<=25*Math.PI/180&&motion.headingError<=25*Math.PI/180&&motion.crossTrackRMS<=Math.max(.25,Math.abs(target)*.5)&&motion.yawRateRMSE<=Math.max(.35,Math.abs(motion.desiredYaw/motion.seconds)*.75);}
export function averageMotionMetrics(results){
 const rows=results.map(r=>r.motion).filter(Boolean),n=rows.reduce((s,r)=>s+r.seconds,0);if(!n)return{seconds:0};const out={seconds:n/results.length};for(const key of ['headingError','headingBadRate','wrongTurnRate'])out[key]=rows.reduce((s,r)=>s+r[key]*r.seconds,0)/n;for(const key of ['yawRateRMSE','crossTrackRMS'])out[key]=Math.sqrt(rows.reduce((s,r)=>s+r[key]**2*r.seconds,0)/n);return out;
}
export function directionDoesNotRegress(next,old){return !old||old.seconds<1||!!next&&next.seconds>=old.seconds*.8&&next.headingError<=old.headingError+5*Math.PI/180&&next.yawRateRMSE<=old.yawRateRMSE+.1&&next.crossTrackRMS<=old.crossTrackRMS+.1&&next.wrongTurnRate<=old.wrongTurnRate+.05;}

// Credits are tied to intervals of net commanded progress. Retreat removes those exact
// credits, regardless of the current posture or speed, so a closed excursion earns zero.
export class NetProgressReward{
 constructor(target){this.scale=target>0?6:3;this.net=0;this.reward=0;this.intervals=[];}
 step({displacement,target,dt,quality=1}){
  const delta=displacement*Math.sign(target||1);if(!delta)return 0;let value=0,remaining=Math.abs(delta);
  if(delta>0){
   if(this.net<0){const recovered=Math.min(remaining,-this.net);value+=this.scale*recovered;remaining-=recovered;}
   if(remaining>1e-12){const limit=Math.max(.05,Math.abs(target))*dt,rate=this.scale*Math.max(0,Math.min(1,quality))*Math.min(1,limit/delta),last=this.intervals.at(-1);value+=rate*remaining;if(last&&Math.abs(last.rate-rate)<1e-12)last.distance+=remaining;else this.intervals.push({distance:remaining,rate});if(this.intervals.length>512){const [a,b]=this.intervals,distance=a.distance+b.distance;this.intervals.splice(0,2,{distance,rate:(a.distance*a.rate+b.distance*b.rate)/distance});}}
  }else{
   let undo=Math.min(remaining,Math.max(0,this.net));remaining-=undo;
   while(undo>1e-12&&this.intervals.length){const last=this.intervals.at(-1),distance=Math.min(undo,last.distance);value-=distance*last.rate;last.distance-=distance;undo-=distance;if(last.distance<1e-12)this.intervals.pop();}
   value-=remaining*this.scale;
  }
  this.net+=delta;if(Math.abs(this.net)<1e-10){this.net=0;this.intervals=[];value=-this.reward;}
  this.reward+=value;return value;
 }
}
