import { gems, pets, runes, slots, tactics } from './content.js';
import { journal } from './journal.js';
import { getWord, stats } from './profile.js';

export const presetNameLimit=28;
export const presetEntries=profile=>Object.entries(profile.presets??{});

export function savePreset(profile,name,replaceId){
  if(profile.active)return null;
  const existing=profile.presets??{};
  if(replaceId&&!Object.hasOwn(existing,replaceId))return null;
  const label=String(replaceId?existing[replaceId].name:name??'').trim();
  if(!label||label.length>presetNameLimit||presetEntries(profile).some(([id,p])=>id!==replaceId&&p.name===label))return null;
  const id=replaceId??crypto.randomUUID();
  const sockets=Object.fromEntries(Object.values(profile.gear).map(itemId=>[
    itemId,structuredClone(profile.loot.find(item=>item.id===itemId)?.sockets??[]),
  ]));
  return {...profile,presets:{...existing,[id]:{name:label,gear:{...profile.gear},sockets,pet:profile.pet,tactic:profile.tactic}}};
}

export function removePreset(profile,id){
  if(profile.active||!Object.hasOwn(profile.presets??{},id))return null;
  const presets={...profile.presets};
  delete presets[id];
  return {...profile,presets};
}

const socketKinds={gems,runes};
const validSocket=entry=>entry&&Object.hasOwn(socketKinds,entry.type)&&Object.hasOwn(socketKinds[entry.type],entry.id);
const fail=reason=>({reason});

export function planPreset(profile,id){
  if(profile.active)return fail('전투 중에는 프리셋을 불러올 수 없습니다.');
  if(!Object.hasOwn(profile.presets??{},id))return fail('저장된 프리셋을 찾을 수 없습니다.');
  const preset=profile.presets[id];
  if(!preset.gear?.weapon||!Object.hasOwn(tactics,preset.tactic))return fail('저장된 장비 또는 전투 성향을 확인하세요.');
  if(preset.pet&&(!Object.hasOwn(pets,preset.pet)||!Object.hasOwn(profile.pets,preset.pet)))return fail('저장된 동료를 보유하고 있어야 합니다.');

  const owned=new Map(profile.loot.map(item=>[item.id,item]));
  const planned=new Map();
  const stock={gems:{...profile.gems},runes:{...profile.runes}};
  for(const [slot,itemId] of Object.entries(preset.gear)){
    const item=owned.get(itemId);
    if(!Object.hasOwn(slots,slot)||item?.slot!==slot)return fail('분해되었거나 장착할 수 없는 장비가 있습니다.');
    if(item.unidentified)return fail('미감정 장비를 먼저 감정하세요.');
    if(slot==='offhand'&&profile.unlocked<2)return fail('보조무기 슬롯을 먼저 해금하세요.');
    const sockets=preset.sockets?.[itemId];
    if(!Array.isArray(sockets)||sockets.length>item.capacity||!sockets.every(validSocket)||!item.sockets.every(validSocket))
      return fail('저장된 소켓 구성을 사용할 수 없습니다.');
    for(const {type,id} of item.sockets)stock[type][id]=(stock[type][id]??0)+1;
    planned.set(itemId,{...item,sockets:structuredClone(sockets)});
  }
  for(const item of planned.values()){
    for(const {type,id} of item.sockets){
      if(!(stock[type][id]>0))return fail(socketKinds[type][id][0]+' 보유 수량이 부족합니다.');
      stock[type][id]--;
    }
  }
  const next={...profile,...stock,gear:{...preset.gear},pet:preset.pet,tactic:preset.tactic,
    loot:profile.loot.map(item=>planned.get(item.id)??item),discoveries:profile.discoveries.slice()};
  const attributes=stats(next);
  if([...planned.values()].some(item=>item.str>attributes.STR)||attributes.weight>attributes.maxWeight)
    return fail('장비의 필요 힘 또는 전체 무게 제한을 확인하세요.');
  for(const item of planned.values()){
    const word=getWord(item);
    if(word&&!next.discoveries.includes(word.name))next.discoveries.push(word.name);
  }
  if(attributes.dragon>=5){
    next.journal={...journal({...profile}),dragon:true};
  }
  return {profile:next};
}
