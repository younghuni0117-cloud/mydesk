// Bounded playback of real Worker observations. Never loops or invents physics.
export class ObservationPlayback{
 constructor(){this.clear();}
 clear(){this.groups=[];this.time=null;this.received=0;this.phase='training';}
 push({stream,phase,frame}){this.received++;let group=this.groups.at(-1);if(!group||group.stream!==stream){group={stream,phase,frames:[]};this.groups.push(group);}const last=group.frames.at(-1);if(!last||frame.time>last.time)group.frames.push(frame);
 // Prefer recent real observations to accumulating minutes of stale playback.
 while(this.groups.length>3){this.groups.shift();this.time=null;}
 if(group.frames.length>120){group.frames.splice(0,group.frames.length-120);if(this.groups[0]===group)this.time=Math.max(this.time??0,group.frames[0].time);}
 }
 sample(dt){let g=this.groups[0];if(!g?.frames.length)return null;this.time=Math.max(this.time??g.frames[0].time,g.frames[0].time);let end=g.frames.at(-1).time,buffer=end-this.time;
 // Slow modestly for a slow producer; catch up when queued observations grow.
 const rate=buffer<.12?.5:buffer>1?Math.min(3,buffer):1;this.time+=dt*rate;
 while(this.time>=end&&this.groups.length>1){this.groups.shift();g=this.groups[0];this.time=g.frames[0].time;end=g.frames.at(-1).time;}
 this.time=Math.min(this.time,end);while(g.frames.length>2&&g.frames[1].time<this.time)g.frames.shift();const a=g.frames[0],b=g.frames[1]||a,t=b.time>a.time?Math.max(0,Math.min(1,(this.time-a.time)/(b.time-a.time))):0;this.phase=g.phase;return{a,b,t,phase:g.phase,waiting:this.time>=end,stream:g.stream};
 }
}
