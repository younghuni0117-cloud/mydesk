// Analytic platform motion in simulation seconds; no RNG or robot forces.
export function shakeMotion(config={},time=0){
 const axis=config.axis==='x'?'x':'y',amplitude=Math.max(0,Math.min(.2,Number(config.amplitude)||0));
 if(!config.enabled||!amplitude)return{x:0,vx:0,height:0,velocity:0,amplitude:0,period:2,axis};
 const t=Math.max(0,time),u=Math.min(1,t),ramp=u*u*(3-2*u),rampRate=t<1?6*u*(1-u):0,phase=Math.PI*t,position=amplitude*ramp*Math.sin(phase),speed=amplitude*(rampRate*Math.sin(phase)+ramp*Math.PI*Math.cos(phase));
 return{x:axis==='x'?position:0,vx:axis==='x'?speed:0,height:axis==='y'?position:0,velocity:axis==='y'?speed:0,amplitude,period:2,axis};
}
export function movingSurface(sample,motion){return motion.height||motion.velocity||motion.vx?{...sample,height:sample.height+motion.height,velocity:[motion.vx||0,motion.velocity,0]}:sample;}
export const relativeGroundVelocity=(velocity,motion)=>[velocity[0]-(motion.vx||0),velocity[1]-(motion.velocity||0),velocity[2]];
export const groundPosition=(position,motion)=>[position[0]-(motion.x||0),position[1],position[2]];
