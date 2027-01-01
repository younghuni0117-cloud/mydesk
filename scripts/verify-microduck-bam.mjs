import fs from 'node:fs';
import assert from 'node:assert/strict';
import {bamM6Step} from '../microduck-browser/bam-m6.mjs';
const fixture=JSON.parse(fs.readFileSync('.microduck-validation/browser/bam-reference.json','utf8'));
const errors={vin:0,duty:0,control:0,motor_torque:0,frictionloss:0,damping:0};
for(const row of fixture.cases){const actual=bamM6Step(fixture.parameters,row.input);for(const key of Object.keys(errors)){const a=Array.isArray(actual[key])?actual[key]:[actual[key]],b=Array.isArray(row.expected[key])?row.expected[key]:[row.expected[key]];assert.equal(a.length,b.length);for(let i=0;i<a.length;i++)errors[key]=Math.max(errors[key],Math.abs(a[i]-b[i]));}}
for(const [key,error]of Object.entries(errors))assert.ok(error<1e-10,key+': '+error);
const bad=structuredClone(fixture.cases[0].input);bad.velocity[0]=NaN;assert.throws(()=>bamM6Step(fixture.parameters,bad));
fs.mkdirSync('docs/microduck/evidence/phase-7',{recursive:true});
fs.writeFileSync('docs/microduck/evidence/phase-7/bam-math.json',JSON.stringify({status:'passed',scope:fixture.scope,cases:fixture.cases.length,joints:fixture.parameters.joints,motor_names:fixture.parameters.motor_names,source_sha256:fixture.source_sha256,max_abs_errors:errors,full_bam_environment_verified:false,ppo_verified:false},null,2)+'\n');
console.log('Actual BAM math parity passed:',JSON.stringify(errors));
