// Optional training-only domain randomization, SI units. No action controller is injected.
export const RANDOM_DEFAULTS={enabled:false,terrains:false,external:true,kind:'load',intervalMin:2,intervalMax:5,forceMin:5,forceMax:35,durationMin:.2,durationMax:1,friction:true,frictionMin:.4,frictionMax:1.2,frictionInterval:3};
export function randomConfig(value={}){const c={...RANDOM_DEFAULTS,...value},number=(k,low,high)=>c[k]=Math.max(low,Math.min(high,Number.isFinite(Number(c[k]))?Number(c[k]):RANDOM_DEFAULTS[k]));for(const k of ['enabled','terrains','external','friction'])c[k]=c[k]===true;c.kind=c.kind==='impulse'?'impulse':'load';for(const k of ['intervalMin','intervalMax','frictionInterval'])number(k,.2,120);for(const k of ['forceMin','forceMax'])number(k,0,c.kind==='load'?1000:100);for(const k of ['durationMin','durationMax'])number(k,.05,20);for(const k of ['frictionMin','frictionMax'])number(k,0,2);for(const [a,b]of [['intervalMin','intervalMax'],['forceMin','forceMax'],['durationMin','durationMax'],['frictionMin','frictionMax']])if(c[a]>c[b])[c[a],c[b]]=[c[b],c[a]];return c;}

export function frictionRange(value){if(!value||!Number.isFinite(Number(value.min))||!Number.isFinite(Number(value.max)))return null;const a=Math.max(0,Math.min(2,Number(value.min))),b=Math.max(0,Math.min(2,Number(value.max)));return{min:Math.min(a,b),max:Math.max(a,b)};}

export function episodeSeconds(value,fallback=6){const n=Number(value);return Number.isFinite(n)&&n>0?Math.max(1,Math.min(60,n)):fallback;}
export function fallGraceSeconds(value){const n=Number(value);return Number.isFinite(n)?Math.max(0,Math.min(5,n)):0;}
export function fallTimer(previous,eligible,dt,grace){const elapsed=eligible?previous+dt:0;return{elapsed,terminate:eligible&&elapsed+1e-9>=fallGraceSeconds(grace)};}

export function hammerConfig(value={}){const c=value||{},interval=Number(c.interval??3),strength=Number(c.strength??4.5);return{enabled:c.enabled===true,interval:Number.isFinite(interval)?Math.max(.5,Math.min(60,interval)):3,strength:Number.isFinite(strength)?Math.max(0,Math.min(100,strength)):4.5};}

export function shakeConfig(value={}){const c=value||{},amplitude=Number(c.amplitude??.05),frequency=Number(c.frequency??.5);return{enabled:c.enabled===true,axis:['x','y','z'].includes(c.axis)?c.axis:'y',amplitude:Number.isFinite(amplitude)?Math.max(0,Math.min(.2,amplitude)):.05,frequency:Number.isFinite(frequency)?Math.max(.1,Math.min(1,frequency)):.5};}
