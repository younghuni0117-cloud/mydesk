// Episode accounting spans PPO rollouts. Timeouts bootstrap from the terminal observation.
export class RolloutCollector{
 constructor(env,policy,{resetAtRollout=false}={}){this.env=env;this.policy=policy;this.resetAtRollout=resetAtRollout;this.episodeReward=0;this.episodeSteps=0;this.completed=0;this.rewardSum=0;this.lengthSum=0;this.falls=0;this.outOfBounds=0;this.timeouts=0;this.episodeTerms={};this.completedTerms={};}
 async collect(length,yieldTask=async()=>{},observer=null,shouldStop=null){
  const env=this.env,p=this.policy;
  if(this.resetAtRollout){env.reset();this.episodeReward=0;this.episodeSteps=0;this.episodeTerms={};}
  const termSums={},rawTermSums={};
  const start=await env.fingerprint(),startTime=env.data.time,startResets=env.resetCount,rows=[],endings=[];
  for(let i=0;i<length;i++){
   const sample=p.action(env.observation()),transition=env.step(sample.action);
   // Must precede reset: a timeout uses this terminal state's value, not the new episode's value.
   rows.push({...sample,...transition,nextValue:p.value(env.observation())});
   // Observer may inspect terminal settling only after the training row is frozen; reset follows.
   if(observer)await observer(transition,env,sample.action);
   this.episodeReward+=transition.reward;this.episodeSteps++;
   for(const[name,value]of Object.entries(transition.weightedRewardTerms??{})){termSums[name]=(termSums[name]??0)+value;this.episodeTerms[name]=(this.episodeTerms[name]??0)+value;}
   for(const[name,value]of Object.entries(transition.rawRewardTerms??{}))rawTermSums[name]=(rawTermSums[name]??0)+value;
   if(transition.terminated||transition.truncated){this.completed++;this.rewardSum+=this.episodeReward;this.lengthSum+=this.episodeSteps;if(transition.reason==='fell_over')this.falls++;if(transition.reason==='out_of_bounds')this.outOfBounds++;if(transition.truncated)this.timeouts++;endings.push({reason:transition.reason,steps:this.episodeSteps,reward:this.episodeReward});for(const[name,value]of Object.entries(this.episodeTerms))this.completedTerms[name]=(this.completedTerms[name]??0)+value;this.episodeTerms={};this.episodeReward=0;this.episodeSteps=0;env.reset();}
   if(shouldStop?.())break;
   if(i%4===3)await yieldTask();
  }
  return{rows,diagnostic:{startStateSha256:start,endStateSha256:await env.fingerprint(),startPhysicsTime:startTime,endPhysicsTime:env.data.time,resetsStart:startResets,resetsEnd:env.resetCount,activeEpisodeSteps:this.episodeSteps,endings},statistics:{baseRewardDiagnostics:rows.at(-1)?.baseRewardDiagnostics??null,contactDiagnostics:rows.at(-1)?.contactDiagnostics??null,meanRewardTerms:Object.fromEntries(Object.entries(termSums).map(([name,value])=>[name,value/length])),meanRawRewardTerms:Object.fromEntries(Object.entries(rawTermSums).map(([name,value])=>[name,value/length])),meanEpisodeRewardTerms:this.completed?Object.fromEntries(Object.entries(this.completedTerms).map(([name,value])=>[name,value/this.completed])):null,meanEpisodeReward:this.completed?this.rewardSum/this.completed:null,meanEpisodeLength:this.completed?this.lengthSum/this.completed:null,completedEpisodes:this.completed,falls:this.falls,outOfBounds:this.outOfBounds,timeouts:this.timeouts}};
 }
}
