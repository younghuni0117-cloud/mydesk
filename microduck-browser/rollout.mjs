// Episode accounting spans PPO rollouts. Timeouts bootstrap from the terminal observation.
export class RolloutCollector{
 constructor(env,policy,{resetAtRollout=false}={}){this.env=env;this.policy=policy;this.resetAtRollout=resetAtRollout;this.episodeReward=0;this.episodeSteps=0;this.completed=0;this.rewardSum=0;this.lengthSum=0;this.falls=0;this.outOfBounds=0;this.timeouts=0;}
 async collect(length,yieldTask=async()=>{}){
  const env=this.env,p=this.policy;
  if(this.resetAtRollout){env.reset();this.episodeReward=0;this.episodeSteps=0;}
  const start=await env.fingerprint(),startTime=env.data.time,startResets=env.resetCount,rows=[],endings=[];
  for(let i=0;i<length;i++){
   const sample=p.action(env.observation()),transition=env.step(sample.action);
   // Must precede reset: a timeout uses this terminal state's value, not the new episode's value.
   rows.push({...sample,...transition,nextValue:p.value(env.observation())});
   this.episodeReward+=transition.reward;this.episodeSteps++;
   if(transition.terminated||transition.truncated){this.completed++;this.rewardSum+=this.episodeReward;this.lengthSum+=this.episodeSteps;if(transition.reason==='fell_over')this.falls++;if(transition.reason==='out_of_bounds')this.outOfBounds++;if(transition.truncated)this.timeouts++;endings.push({reason:transition.reason,steps:this.episodeSteps,reward:this.episodeReward});this.episodeReward=0;this.episodeSteps=0;env.reset();}
   if(i%4===3)await yieldTask();
  }
  return{rows,diagnostic:{startStateSha256:start,endStateSha256:await env.fingerprint(),startPhysicsTime:startTime,endPhysicsTime:env.data.time,resetsStart:startResets,resetsEnd:env.resetCount,activeEpisodeSteps:this.episodeSteps,endings},statistics:{meanEpisodeReward:this.completed?this.rewardSum/this.completed:null,meanEpisodeLength:this.completed?this.lengthSum/this.completed:null,completedEpisodes:this.completed,falls:this.falls,outOfBounds:this.outOfBounds,timeouts:this.timeouts}};
 }
}
