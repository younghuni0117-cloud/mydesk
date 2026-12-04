// Bounded playback of real Worker observations. Never loops or invents physics.
export class ObservationPlayback{
 constructor(){this.clear();}
 clear(){this.groups=[];this.time=null;this.received=0;this.phase='training';}
 push({stream,phase,frame}){this.received++;let group=this.groups.at(-1);if(!group||group.stream!==stream){if(this.groups.length>1)this.groups.splice(1);group={stream,phase,frames:[]};this.groups.push(group);}const last=group.frames.at(-1);if(!last||frame.time>last.time)group.frames.push(frame);
 }
 get bufferedSeconds(){return this.groups.reduce((sum,g,i)=>sum+Math.max(0,g.frames.at(-1).time-(i===0?(this.time??g.frames[0].time):g.frames[0].time)),0);}

 sample(dt){let g=this.groups[0];if(!g?.frames.length)return null;this.time=Math.max(this.time??g.frames[0].time,g.frames[0].time);let end=g.frames.at(-1).time;
 // A steady simulation-time clock avoids visible half-speed / fast-forward changes.
 this.time+=dt;
 while(this.time>=end&&this.groups.length>1){this.groups.shift();g=this.groups[0];this.time=g.frames[0].time;end=g.frames.at(-1).time;}
 this.time=Math.min(this.time,end);while(g.frames.length>2&&g.frames[1].time<this.time)g.frames.shift();const a=g.frames[0],b=g.frames[1]||a,t=b.time>a.time?Math.max(0,Math.min(1,(this.time-a.time)/(b.time-a.time))):0;this.phase=g.phase;return{a,b,t,phase:g.phase,waiting:this.time>=end,stream:g.stream};
 }
}
