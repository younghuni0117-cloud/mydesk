// Apache-2.0 observation ports: MjLab Developers / Pollen Robotics; see third-party NOTICE.
// Developer adapter for actual upstream critic-only blocks. See phase20 source oracle.
import {readBaseInputs} from '../../microduck-browser/base-rewards.mjs';
import {readContacts} from '../../microduck-browser/contact-rewards.mjs';
import {readHeight} from '../../microduck-browser/height-rewards.mjs';
const finite=x=>Number.isFinite(x)?x:0;
export function criticBlocks({linear,heights,air,found,force}){
 if(linear.length!==3||heights.length!==2||air.length!==2||found.length!==2||force.length!==2||force.some(x=>x.length!==3)||!linear.every(Number.isFinite)||!found.every(Number.isFinite))throw Error('Invalid critic sensor mapping');
 return [...linear,...heights.map(finite),...air.map(finite),...found.map(x=>Number(x>0)),...force.flat().map(x=>finite(Math.sign(x)*Math.log1p(Math.abs(x))))];
}
export function criticEnvironment(mj,env,ref){const reset=env.reset.bind(env),step=env.step.bind(env);let air=[0,0];return Object.assign(Object.create(env),{reset(){reset();air=[0,0];},step(action){const t=step(action);air=[...t.contactDiagnostics.air];return t;},criticObservation(raw=env.observation()){const p=ref.smoke_contract,contact=readContacts(mj,env.model,env.data,p.contact_rewards),base=readBaseInputs(env.model,env.data,p.base_rewards,[],[],[p.target_speed,0,0]),height=readHeight(mj,env.model,env.data,p.height_rewards);return [...raw,...criticBlocks({linear:base.linear_b,heights:height.heights,air,found:contact.found,force:contact.force})];}});}
