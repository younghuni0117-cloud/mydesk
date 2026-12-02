import {SHARED_MODEL_URL,SHARED_MODEL_KEY} from './robot-shared-config.mjs';
const storageKey = 'mydesk.home.read.v1';
let read = new Set();
try { read = new Set(JSON.parse(localStorage.getItem(storageKey) || '[]')); } catch {}
const groups = new Map();
function render() {
 for (const [id, items] of groups) {
  const list = document.getElementById(id);
  list.replaceChildren();
  for (const item of items.filter(item => !read.has(item.key))) {
   const row = document.createElement('li');
   const link = document.createElement('a');
   link.href = item.url;
   link.textContent = item.title;
   link.addEventListener('click', () => {
    read.add(item.key);
    try { localStorage.setItem(storageKey, JSON.stringify([...read])); } catch {}
    setTimeout(render, 0);
   });
   row.append(link);
   list.append(row);
  }
  if (!list.children.length) {
   const empty = document.createElement('li');
   empty.textContent = '새 글이 없습니다.';
   list.append(empty);
  }
 }
}
async function loadGroup(id, load) {
 try { groups.set(id, await load()); render(); }
 catch { document.getElementById(id).textContent = '목록을 불러오지 못했습니다. 잠시 후 다시 확인해 주세요.'; }
}
async function refresh() {
 await Promise.allSettled([
  loadGroup('home-news-updates', async () => {
   const response = await fetch('lg-display-news.json', {cache:'no-cache'});
   if (!response.ok) throw Error('Unavailable');
   const data = await response.json();
   return [...data.articles].sort((a,b) => b.publishedDate.localeCompare(a.publishedDate)).map(article => {
    const url = new URL(article.url);
    if (url.protocol !== 'https:') throw Error('Invalid URL');
    return {key:'news:' + (article.storyKey || url.href), title:article.title, url:url.href};
   });
  }),
  loadGroup('home-job-updates', async () => {
   const endpoint = SHARED_MODEL_URL.replace(/robot_shared_model$/, 'blog_posts');
   const response = await fetch(endpoint + '?select=id,title&menu_id=eq.experienced-jobs&order=created_at.desc,id.asc', {cache:'no-store',headers:{apikey:SHARED_MODEL_KEY}});
   if (!response.ok) throw Error('Unavailable');
   return (await response.json()).map(post => ({key:'job:' + post.id,title:post.title,url:'blog.html?post=' + encodeURIComponent(post.id)}));
  })
 ]);
}
window.addEventListener('storage', event => {
 if (event.key !== storageKey) return;
 try { read = new Set(JSON.parse(event.newValue || '[]')); render(); } catch {}
});
window.addEventListener('pageshow', () => {
 try { read = new Set(JSON.parse(localStorage.getItem(storageKey) || '[]')); } catch {}
 render();
});
document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
setInterval(() => { if (!document.hidden) refresh(); }, 60000);
refresh();
