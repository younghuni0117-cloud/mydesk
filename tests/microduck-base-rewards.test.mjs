import test from'node:test';import assert from'node:assert/strict';import fs from'node:fs';import{baseRewards}from'../microduck-browser/base-rewards.mjs';
const ref=JSON.parse(fs.readFileSync('tests/fixtures/microduck-base-reference.json'));
test('four formulas match actual source on128 identical numeric states',()=>{const errors={};for(const row of ref.cases){const actual=baseRewards(ref.parameters,row);for(const name of Object.keys(actual)){const e=Math.abs(actual[name]-row.expected[name]);errors[name]=Math.max(errors[name]??0,e);assert.ok(e<1e-12);}}console.log(errors);});
