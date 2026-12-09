// Analytic vertical platform motion in simulation seconds; no RNG or robot forces.
export function shakeMotion(config={},time=0){
 const amplitude=Math.max(0,Math.min(.2,Number(config.amplitude)||0));if(!config.enabled||!amplitude)return{height:0,velocity:0,amplitude:0,period:2};
 const t=Math.max(0,time),u=Math.min(1,t),ramp=u*u*(3-2*u),rampRate=t<1?6*u*(1-u):0,phase=Math.PI*t;
 return{height:amplitude*ramp*Math.sin(phase),velocity:amplitude*(rampRate*Math.sin(phase)+ramp*Math.PI*Math.cos(phase)),amplitude,period:2};
}
export function movingSurface(sample,motion){return motion.height||motion.velocity?{...sample,height:sample.height+motion.height,velocity:[0,motion.velocity,0]}:sample;}
