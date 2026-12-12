export function recordImpact(run, impact){
  const {source,type,element,prevented,absorbed,lost,blockedByShield}=impact;
  const defense=run.log.defense??={prevented:0,absorbed:0,largest:0,byEnemy:{},byElement:{}};
  defense.prevented+=prevented;
  defense.absorbed+=absorbed;
  if(blockedByShield)defense.blocks=(defense.blocks??0)+1;
  defense.largest=Math.max(defense.largest,lost);
  if(lost>0){
    if(source) defense.byEnemy[source]=(defense.byEnemy[source]??0)+lost;
    if(element) defense.byElement[element]=(defense.byElement[element]??0)+lost;
    if(run.p.hp<=0&&!defense.fatal)defense.fatal={source:source??null,type,element:element??null,damage:lost,room:run.room,time:run.t};
  }
}

export function recordRecovery(log,source,amount){
  if(amount<=0)return;
  const values=log.recovery??={};
  values[source]=(values[source]??0)+amount;
}

export function breakdown(values){
  const rows=Object.entries(values??{}).filter(([,amount])=>Number.isFinite(amount)&&amount>0).sort((a,b)=>b[1]-a[1]);
  const total=rows.reduce((sum,[,amount])=>sum+amount,0);
  return rows.map(([name,amount])=>({name,amount,share:amount/total}));
}
