// Developer-only one-factor variants. Never overwrite the pinned official contract.
import {digest} from '../../microduck-browser/assets.mjs';
export const REWARD_ARMS=Object.freeze([
 Object.freeze({name:'baseline',weight:2,std:Math.sqrt(.1)}),
 Object.freeze({name:'linear-weight-4',weight:4,std:Math.sqrt(.1)}),
 Object.freeze({name:'linear-width-sqrt0.02',weight:2,std:Math.sqrt(.02)})
]);
export async function rewardArm(profile,name){
 const arm=REWARD_ARMS.find(x=>x.name===name);if(!arm)throw Error('Unknown reward ablation');
 const ref=structuredClone(profile.ref),c=ref.smoke_contract;
 if(c.base_rewards?.terms.track_linear_velocity.weight!==2||c.base_rewards.terms.track_linear_velocity.std!==Math.sqrt(.1))throw Error('Unexpected source tracking contract');
 c.reward_terms.track_linear_velocity={...c.reward_terms.track_linear_velocity,weight:arm.weight,std:arm.std};
 c.base_rewards.terms.track_linear_velocity={...c.base_rewards.terms.track_linear_velocity,weight:arm.weight,std:arm.std};
 const identity=name==='baseline'?profile.identity:`browser-audit-v6:developer-reward-ablation-v1:${await digest(new TextEncoder().encode(JSON.stringify({sourceIdentity:profile.identity,arm})))}`;
 return{ref,identity,arm,sourceIdentity:profile.identity,scope:'Developer-only modified reward; not official defaults or a public UI profile'};
}
