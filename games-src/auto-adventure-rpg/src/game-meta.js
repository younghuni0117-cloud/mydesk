export const game = {
  id: 'auto-adventure-rpg',
  name: 'Auto Adventure RPG',
  version: 'v1.0',
  route: '/auto-adventure-rpg/',
  home: '/',
  cover: 'cover.webp',
  category: 'RPG / Roguelite',
  description: '자동으로 전투하는 캐릭터를 성장시키고, 다양한 무기와 장비를 수집하며 새로운 지역에 도전하는 로그라이트 액션 RPG.',
};

function localPath(value,fallback){
  if(value==null||value==='')return fallback;
  if(typeof value!=='string'||!value.startsWith('/')||value.startsWith('//')||/[\\?#<>"'\s]/u.test(value)
    || value.split('/').some(part=>part==='.'||part==='..'||part.toLowerCase().includes('%2e')))
    throw new Error('MyDesk 경로는 같은 사이트의 절대 경로여야 합니다.');
  return value;
}

export function gameDeployment(env={}){
  const route=localPath(env.VITE_MYDESK_GAME_PATH,game.route).replace(/\/+$/u,'')+'/';
  const home=localPath(env.VITE_MYDESK_HOME,game.home);
  return {
    ...game,route,home,cover:route+game.cover,
    ...(env.VITE_MYDESK_SAVE_PATH?{savePath:localPath(env.VITE_MYDESK_SAVE_PATH)}:{}),
  };
}
