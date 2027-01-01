// This registration controls only microduck-browser.html, never the rest of MyDesk.
const core='mydesk.microduck.shell.v6';
const paths=['microduck-browser.html','style.css','microduck-rl.css','header-shortcuts.css','shell.js?v=microduck1','site-navigation.mjs?v=microduck1','robot-shared-config.mjs','navigation-data.mjs?v=microduck1','microduck-browser/ui.css','microduck-browser/ui.mjs','microduck-browser/storage.mjs','microduck-browser/backups.mjs','microduck-browser/github-target.json','microduck-browser/assets.mjs','microduck-browser/ppo.mjs','microduck-browser/profiles.mjs','microduck-browser/rollout.mjs','microduck-browser/state-rewards.mjs','microduck-browser/bam-m6.mjs','microduck-browser/environment.mjs','microduck-browser.html.worker.mjs','microduck-replay.mjs','vendor/three-0.160.1.module.js','assets/microduck-browser/mujoco.mjs','assets/microduck-browser/manifest.json','assets/microduck-browser/contract.json','assets/microduck-browser/training-profiles.json','assets/microduck-browser/reward-profile.json','assets/microduck-browser/model.json','assets/microduck-browser/LICENSE-MODELS.md'];
// Complete versioned shell: never reload a running learner; legacy contracts remain available.
self.addEventListener('install',event=>event.waitUntil(caches.open(core).then(cache=>cache.addAll(paths)).then(()=>self.skipWaiting())));
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));
self.addEventListener('fetch',event=>{if(event.request.method!=='GET'||new URL(event.request.url).origin!==self.location.origin)return;
 event.respondWith((async()=>{const cache=await caches.open(core),saved=await cache.match(event.request,{ignoreSearch:true});if(saved)return saved;return fetch(event.request);})());
});
