// Analytic platform motion in simulation seconds; no RNG or robot forces.
export function shakeMotion(config={},time=0){
 const axis=['x','y','z'].includes(config.axis)?config.axis:'y',amplitude=Math.max(0,Math.min(.2,Number(config.amplitude)||0)),raw=Number(config.frequency??.5),frequency=Number.isFinite(raw)?Math.max(.1,Math.min(1,raw)):.5,period=1/frequency;
 if(!config.enabled||!amplitude)return{x:0,vx:0,z:0,vz:0,height:0,velocity:0,amplitude:0,frequency,period,axis};
 const t=Math.max(0,time),u=Math.min(1,t),ramp=u*u*(3-2*u),rampRate=t<1?6*u*(1-u):0,omega=2*Math.PI*frequency,phase=omega*t,position=amplitude*ramp*Math.sin(phase),speed=amplitude*(rampRate*Math.sin(phase)+ramp*omega*Math.cos(phase));
 return{x:axis==='x'?position:0,vx:axis==='x'?speed:0,z:axis==='z'?position:0,vz:axis==='z'?speed:0,height:axis==='y'?position:0,velocity:axis==='y'?speed:0,amplitude,frequency,period,axis};
}
export function movingSurface(sample,motion){return motion.height||motion.velocity||motion.vx||motion.vz?{...sample,height:sample.height+motion.height,velocity:[motion.vx||0,motion.velocity,motion.vz||0]}:sample;}
export const relativeGroundVelocity=(velocity,motion)=>[velocity[0]-(motion.vx||0),velocity[1]-(motion.velocity||0),velocity[2]-(motion.vz||0)];
export const groundPosition=(position,motion)=>[position[0]-(motion.x||0),position[1],position[2]-(motion.z||0)];
