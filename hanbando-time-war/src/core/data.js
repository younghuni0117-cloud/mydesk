const files=['eras','chapters','missions','weapons','enemies','upgrades'];
export async function loadGameData(){
 const values=await Promise.all(files.map(async name=>{const response=await fetch(new URL(`../../data/${name}.json`,import.meta.url));if(!response.ok)throw Error(`${name}.json을 불러오지 못했습니다.`);return response.json()}));
 const data=Object.fromEntries(files.map((name,i)=>[name,values[i]]));
 for(const mission of data.missions){if(!data.chapters.some(chapter=>chapter.id===mission.chapterId))throw Error(`미션 ${mission.id}의 챕터가 없습니다.`);for(const wave of mission.waves)for(const entry of wave.enemies)if(!data.enemies.some(enemy=>enemy.id===entry.enemyId))throw Error(`적 ${entry.enemyId} 정보가 없습니다.`)}
 return data;
}
export const byId=(items,id)=>items.find(item=>item.id===id);
export function formatYear(year){if(!Number.isInteger(year)||year===0)throw Error('역사 연도에는 0년이 없습니다.');return year<0?`BC ${Math.abs(year)}`:`AD ${year}`}
export function advanceYear(year,step=1){if(!Number.isInteger(year)||year===0||!Number.isInteger(step))throw Error('올바르지 않은 연도입니다.');let astronomical=year<0?year+1:year;astronomical+=step;return astronomical<=0?astronomical-1:astronomical}
