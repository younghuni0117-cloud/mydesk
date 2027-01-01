// Test-only 4-step shortened timeout. Not copied to the hosted trial or used for PPO.
import load from '../../assets/microduck-browser/mujoco.mjs';
import {json,unpack} from '../../microduck-browser/assets.mjs';
import {createEnvironment} from '../../microduck-browser/environment.mjs';
onmessage=async()=>{let env;try{
 const manifest=await json('manifest.json'),ref=await json('contract.json'),mj=await load({wasmBinary:new Uint8Array(await unpack(manifest.files['mujoco.wasm']))});
 ref.smoke_contract={...ref.smoke_contract,episode_seconds:.08};
 env=createEnvironment(mj,ref,await unpack(manifest.files['model.mjb']));const transitions=[];
 for(let i=0;i<4;i++)transitions.push(env.step(Array(15).fill(0)));
 const controlSteps=env.controlSteps;env.reset();
 postMessage({status:'passed',scope:'Real MuJoCo shortened-timeout fixture; no PPO; production v2 remains 20 seconds',transitions,controlSteps,afterReset:env.controlSteps,physicsTimeAfterReset:env.data.time});
 }catch(error){postMessage({status:'failed',error:String(error.message)});}finally{env?.dispose();}};
