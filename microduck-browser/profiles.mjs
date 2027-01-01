// Explicit environment contracts. Legacy hashes must remain byte-for-byte compatible.
import {digest} from './assets.mjs';
export const LEGACY='legacy-smoke-v1',CONTINUOUS='continuous-v2',EXTENDED='extended-v3',DEFAULT_PROFILE=CONTINUOUS;
export const PROFILE_KEYS=[LEGACY,CONTINUOUS,EXTENDED];
export function profileKeyForSnapshot(snapshot){const identity=snapshot?.identity;if(typeof identity!=='string')throw Error('정책 프로필이 없습니다.');if(identity.startsWith('browser-smoke-v1:'))return LEGACY;if(identity.startsWith('browser-continuous-v2:'))return CONTINUOUS;if(identity.startsWith('browser-rewards-v3:'))return EXTENDED;throw Error('지원하지 않는 브라우저 정책 프로필입니다.');}
export function profileKeyForRun(run){const inferred=run.checkpoint?profileKeyForSnapshot(run.checkpoint):run.profileKey;if(!PROFILE_KEYS.includes(inferred)||(run.profileKey&&run.profileKey!==inferred))throw Error('저장 작업과 정책 프로필이 다릅니다.');return inferred;}
export function profileLabel(key){return key===LEGACY?'v1 짧은 실험':key===CONTINUOUS?'v2 연속 학습':'v3 확장 보상';}
export async function resolveProfile(baseRef,metadata,key=DEFAULT_PROFILE,rewards=null){
 if(!PROFILE_KEYS.includes(key))throw Error('지원하지 않는 학습 프로필입니다.');
 let contract=baseRef.smoke_contract;
 if(key!==LEGACY){if(metadata?.source_commit!==baseRef.source_commit||!Number.isFinite(metadata.official_episode_seconds)||metadata.official_episode_seconds<=0||metadata.official_episode_seconds>60)throw Error('공식 episode 설정 출처를 확인할 수 없습니다.');contract={...contract,label:'Continuous reduced-four-reward browser profile v2; not official full environment',episode_seconds:metadata.official_episode_seconds,rollout_reset:false,profile_version:CONTINUOUS};}
 if(key===EXTENDED){if(rewards?.source_commit!==baseRef.source_commit||rewards.model_sha256!==baseRef.binary_sha256||JSON.stringify(rewards.joint_names)!==JSON.stringify(baseRef.parameters.joints)||rewards.passive_backlash!==false||Object.keys(rewards.terms).length!==6)throw Error('보상 원본/모델 mapping이 일치하지 않습니다.');contract={...contract,label:'Extended-state-reward browser profile v3; 10 terms; not full official environment',profile_version:EXTENDED,reward_terms:{...contract.reward_terms,...rewards.terms},disabled_reward_terms:contract.disabled_reward_terms.filter(name=>!Object.hasOwn(rewards.terms,name)),extra_rewards:rewards};}
 const prefix=key===LEGACY?'browser-smoke-v1:':key===CONTINUOUS?'browser-continuous-v2:':'browser-rewards-v3:';
 const identity=prefix+baseRef.binary_sha256+':'+await digest(new TextEncoder().encode(JSON.stringify(contract)));
 return{key,identity,ref:{...baseRef,smoke_contract:contract},resetAtRollout:key===LEGACY};
}
// Copy only network weights and normalizer; keep the target's new optimizer, counters and RNG.
export function copyWarmStart(source,target,{copyCritic=true}={}){
 if(JSON.stringify(source.actor.sizes)!==JSON.stringify(target.actor.sizes)||JSON.stringify(source.critic.sizes)!==JSON.stringify(target.critic.sizes))throw Error('Warm start 신경망 구조가 다릅니다.');
 target.actor.w.set(source.actor.w);if(copyCritic)target.critic.w.set(source.critic.w);target.logStd.set(source.logStd);
 target.normalizer.count=source.normalizer.count;target.normalizer.mean.set(source.normalizer.mean);target.normalizer.m2.set(source.normalizer.m2);
}
