"use strict";

const scope = self.registration.scope;
const prefix = `sessia:${scope}:`;
const cacheName = `${prefix}58`;
const paths = [
  "./dates.js",
  "./", "./index.html", "./style.css", "./identity.css", "./workspace.css", "./workspace.js", "./sessia.svg", "./accounts.js", "./library.js", "./study.js", "./threads.js", "./chat.js", "./guide.js", "./katex.min.js", "./admin.js", "./app.js", "./campus.css", "./campus.js", "./sessions.js", "./studio.js", "./notices.js", "./desk.js", "./catalog.js", "./data.json",
  "./matan-cards-a4.pdf", "./subjects.webp", "./fonts/cyrillic.woff2", "./fonts/latin.woff2",
  "./glass.css", "./building.js", "./focus.js", "./figures/bsuir.svg", "./design.css", "./recall.js", "./figures/study.svg", "./figures/course-1.svg", "./figures/course-2.svg", "./figures/course-3.svg", "./figures/course-4.svg",
  "./fonts/inter-cyrillic-wght-normal.woff2", "./fonts/inter-latin-wght-normal.woff2", "./fonts/jetbrains-mono-cyrillic-wght-normal.woff2", "./fonts/jetbrains-mono-latin-wght-normal.woff2",
  "./manifest.json", "./icon-180.png", "./icon-192.png", "./icon-512.png",
];
const assets = new Set(paths.map(path => new URL(path, scope).href));
const dataUrl = new URL("./data.json", scope).href;
const figurePath = /^\.\/figures\/[a-z0-9-]+\.(?:png|svg)$/;

self.addEventListener("install", event => {
  event.waitUntil((async () => {
    const cache = await caches.open(cacheName);
    await cache.addAll(paths.map(path => new Request(new URL(path, scope), { cache: "reload" })));
    const data = await (await cache.match(dataUrl)).json();
    const figures = new Set(data.subjects.flatMap(subject => subject.topics)
      .flatMap(topic => topic.blocks)
      .filter(block => block.kind === "figure" && figurePath.test(block.src))
      .map(block => block.src));
    await cache.addAll([...figures].map(path => new Request(new URL(path, scope), { cache: "reload" })));
    await self.skipWaiting();
  })());
});

self.addEventListener("message",event=>{
 if(event.data!=="refresh"||!event.ports[0])return;
 event.waitUntil((async()=>{
  try{
   const cache=await caches.open(cacheName);
   const get=path=>new Request(new URL(path,scope),{cache:"reload"});
   const data=await (await fetch(get("./data.json"))).json();
   const pictures=data.subjects.flatMap(s=>s.topics.flatMap(t=>t.blocks.filter(b=>b.kind==="figure"&&figurePath.test(b.src)).map(b=>b.src)));
   await cache.addAll([...new Set([...paths,...pictures])].map(get));
   event.ports[0].postMessage(true);
  }catch{event.ports[0].postMessage(false);}
 })());
});
self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith(prefix) && key !== cacheName) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", event => {
  const request = event.request;
  if (request.method !== "GET" || !request.url.startsWith(scope)) return;
  const url = new URL(request.url);
  url.search = "";
  const key = request.mode === "navigate" ? scope : url.href;
  if (!assets.has(key) && !figurePath.test("./" + key.slice(scope.length))) return;
  event.respondWith((async () => {
    const cache = await caches.open(cacheName);
    try {
      const response = await fetch(request, { cache: "no-cache" });
      if (response.ok && !response.redirected) {
        await cache.put(key, response.clone());
        return response;
      }
      return (await cache.match(key)) || response;
    } catch {
      return (await cache.match(key)) || Response.error();
    }
  })());
});

self.addEventListener("push",event=>event.waitUntil((async()=>{
  let notice;
  try{
    const response=await fetch("https://sessia-exam-accounts.bsuir-telegram-bot.workers.dev/latest",{cache:"no-store",signal:AbortSignal.timeout(4500)});
    if(response.ok)notice=(await response.json()).notice;
  }catch{}
  const path=notice?.target;
  const target=/^\/(?:(?:theory|subject)\/[a-zA-Z0-9_-]+|campus|practice|duel|plan|listen|oral|notebook|awards|news)$/.test(path)?path:"/news";
  await self.registration.showNotification("Сессия",{
    body:notice?.text||"Новое уведомление на сайте",icon:new URL("icon-192.png",scope).href,
    tag:"sessia-news-"+(notice?.id||0),data:{target}
  });
  for(const client of await self.clients.matchAll({type:"window"})) client.postMessage("news");
})()));
self.addEventListener("notificationclick",event=>{
  event.notification.close();
  event.waitUntil(self.clients.openWindow(scope+"#"+(event.notification.data?.target||"/news")));
});
