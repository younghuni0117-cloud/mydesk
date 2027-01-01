// Developer-only numeric mapping and constant-HOME physical experiment. No policy learning here.
import load from '../../assets/microduck-browser/mujoco.mjs';
import {json,unpack} from '../../microduck-browser/assets.mjs';
import {createEnvironment} from '../../microduck-browser/environment.mjs';
import {resolveProfile,EXTENDED} from '../../microduck-browser/profiles.mjs';
import {stateRewards} from '../../microduck-browser/state-rewards.mjs';
onmessage=async()=>{let env;try{
 const[manifest,ref,meta,rewards,fixtures]=await Promise.all([json('manifest.json'),json('contract.json'),json('training-profiles.json'),json('reward-profile.json'),fetch('../../tests/fixtures/microduck-reward-reference.json').then(r=>r.json())]);
 const mj=await load({wasmBinary:new Uint8Array(await unpack(manifest.files['mujoco.wasm']))}),profile=await resolveProfile(ref,meta,EXTENDED,rewards);
 env=createEnvironment(mj,profile.ref,await unpack(manifest.files['model.mjb']));
 let bodyError=0,momentumError=0,rewardError=0;
 for(const row of fixtures.physical_states){env.data.qpos.set(row.qpos);env.data.qvel.set(row.qvel);mj.mj_forward(env.model,env.data);const angular=Array.from(env.data.cvel.slice(rewards.trunk_body_id*6,rewards.trunk_body_id*6+3)),adr=rewards.angular_momentum_sensor.address,momentum=Array.from(env.data.sensordata.slice(adr,adr+3));for(let i=0;i<3;i++){bodyError=Math.max(bodyError,Math.abs(angular[i]-row.body_angular_velocity_world[i]));momentumError=Math.max(momentumError,Math.abs(momentum[i]-row.angular_momentum[i]));}const raw=stateRewards(rewards,{positions:ref.qpos_addresses.map(id=>env.data.qpos[id]),twist:[ref.smoke_contract.target_speed,0,0],head_command:[0,0,0,0],mouth_command:ref.smoke_contract.mouth_command,body_angular_velocity_world:angular,angular_momentum:momentum});for(const name of Object.keys(raw))rewardError=Math.max(rewardError,Math.abs(raw[name]-row.expected[name]));}
 if(bodyError>1e-10||momentumError>1e-10||rewardError>1e-10)throw Error('Native/WASM reward mapping mismatch');
 env.reset();let firstFall=null,finite=true;const samples=[];
 for(let i=0;i<150;i++){const tr=env.step(Array(15).fill(0));if(tr.terminated&&firstFall===null)firstFall=(i+1)*env.dt;if(i%25===24){const q=env.data.qpos,tilt=Math.acos(Math.max(-1,Math.min(1,1-2*(q[4]**2+q[5]**2))));samples.push({seconds:(i+1)*env.dt,height:q[2],tiltRadians:tilt,reward:tr.reward,reason:tr.reason});}finite&&=Array.from(env.data.qpos).every(Number.isFinite);}
 postMessage({status:'passed',scope:'Numeric field parity and 3-second constant HOME physical fixture; not learned walking',physicalStates:fixtures.physical_states.length,bodyWorldAngularMaxError:bodyError,angularMomentumMaxError:momentumError,rewardMaxError:rewardError,homeHold:{seconds:3,firstFallSeconds:firstFall,finite,samples}});
 }catch(error){postMessage({status:'failed',error:String(error.message)});}finally{env?.dispose();}};
