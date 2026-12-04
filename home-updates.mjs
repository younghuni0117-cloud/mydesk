import {SHARED_MODEL_URL,SHARED_MODEL_KEY} from './robot-shared-config.mjs';
const storageKey = 'mydesk.home.read.v1';
let read = new Set();
try { read = new Set(JSON.parse(localStorage.getItem(storageKey) || '[]')); } catch {}
const groups = new Map();
const errors = new Set();
function render() {
 const list = document.getElementById('home-updates-list');
 list.replaceChildren();
 const items = [...groups.values()].flat().filter(item => !read.has(item.key)).sort((a,b) => b.date.localeCompare(a.date) || a.key.localeCompare(b.key));
 for (const item of items) {
  const row = document.createElement('li');
  const link = document.createElement('a');
  link.href = item.url;
  link.textContent = '[' + item.kind + '] ' + item.displayDate + ', ' + item.title;
  link.addEventListener('click', () => {
   read.add(item.key);
   try { localStorage.setItem(storageKey, JSON.stringify([...read])); } catch {}
   setTimeout(render, 0);
  });
  row.append(link);
  list.append(row);
 }
 if (!items.length || errors.size) {
  const message = document.createElement('li');
  message.textContent = errors.size ? '일부 글을 불러오지 못했습니다. 잠시 후 다시 확인해 주세요.' : '새 글이 없습니다.';
  list.append(message);
 }
}
async function loadGroup(id, load) {
 try { groups.set(id, await load()); errors.delete(id); }
 catch { errors.add(id); }
 render();
}
function jobDate(post) {
 const date = post.id.match(/^career-jobs-(?:initial-)?(\d{4})(\d{2})(\d{2})/);
 if (date) return date.slice(1).join('-');
 const parts = new Intl.DateTimeFormat('en-CA', {timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date(post.created_at));
 return ['year','month','day'].map(type => parts.find(part => part.type === type).value).join('-');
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
    return {key:'news:' + (article.storyKey || url.href), kind:'뉴스', displayDate:article.publishedDate, title:article.title, date:article.publishedDate, url:url.href};
   });
  }),
  loadGroup('home-job-updates', async () => {
   const endpoint = SHARED_MODEL_URL.replace(/robot_shared_model$/, 'blog_posts');
   const response = await fetch(endpoint + '?select=id,title,created_at&menu_id=in.(experienced-jobs,social-hourly-jobs)&order=created_at.desc,id.asc', {cache:'no-store',headers:{apikey:SHARED_MODEL_KEY}});
   if (!response.ok) throw Error('Unavailable');
   return (await response.json()).map(post => ({key:'job:' + post.id,kind:'채용',displayDate:jobDate(post),title:post.title,date:post.created_at,url:'blog.html?post=' + encodeURIComponent(post.id)}));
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
