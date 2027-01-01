// Apache-2.0: ports of mjlab 1.3.0 contact tracking/rewards, The MjLab Developers.
// Modified for one browser environment. Sources/parameters: contact-profile.json; NOTICE.md.
export class ContactClock{
 constructor(){this.reset();}
 reset(){this.time=0;this.air=[0,0];this.contact=[0,0];}
 update(found,dt){const next=Math.fround(this.time+Math.fround(dt)),elapsed=Math.fround(next-this.time);this.time=next;for(let i=0;i<2;i++){this.air[i]=found[i]>0?0:Math.fround(this.air[i]+elapsed);this.contact[i]=found[i]>0?Math.fround(this.contact[i]+elapsed):0;}}
 values(){return[this.time,...this.air,...this.contact];}
}
export function contactRewards(p,state){
 const cfg=p.terms,active=name=>Math.hypot(state.command[0],state.command[1])+Math.abs(state.command[2])>cfg[name].parameters.command_threshold;
 return{air_time:active('air_time')?state.air.reduce((sum,t)=>sum+Number(t>cfg.air_time.parameters.threshold_min&&t<cfg.air_time.parameters.threshold_max),0):0,foot_slip:active('foot_slip')?state.velocities.reduce((sum,v,i)=>sum+(state.found[i]>0?v[0]**2+v[1]**2:0),0):0,self_collisions:state.selfFound};
}
export function readContacts(mj,model,data,p){
 const velocities=p.site_ids.map(id=>{const body=model.site_bodyid[id],root=model.body_rootid[body],v=data.cvel.slice(body*6,body*6+6),r=[0,1,2].map(k=>data.site_xpos[id*3+k]-data.subtree_com[root*3+k]);return[v[3]+v[1]*r[2]-v[2]*r[1],v[4]+v[2]*r[0]-v[0]*r[2],v[5]+v[0]*r[1]-v[1]*r[0]];});
 return{found:p.found.map(s=>data.sensordata[s.address]),force:p.force.map(s=>Array.from(data.sensordata.slice(s.address,s.address+3))),selfFound:data.sensordata[p.self_found.address],velocities};
}
