export const CHART_RANGES=['1000','2000','5000','10000','all'];
export const chartRange=value=>CHART_RANGES.includes(String(value))?String(value):'all';
export function chartWindow(history,policy,protocol,range){const records=history.filter(r=>r.policy===policy&&(policy!=='recovery'||r.protocol===protocol)),end=Math.max(1,records.at(-1)?.policyAttempt||0),selected=chartRange(range),start=selected==='all'?(records[0]?.policyAttempt||0):Math.max(0,end-Number(selected));return{rows:records.filter(r=>r.policyAttempt>=start),start,end:Math.max(start+1,end)};}
