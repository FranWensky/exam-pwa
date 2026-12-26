"use strict";

// Each account has an independent cache and a durable outbox. The guest lists
// never leave this browser unless the signed-in reader requests an import.
function listKey(type, session = accountSession) {
  return "sessia." + type + "." + (session ? "user." + session.profile.login : "guest");
}
function savedIds(type, session = accountSession) {
  const ids = readLocal(listKey(type, session), []);
  return Array.isArray(ids) ? [...new Set(ids.filter(id => topicIndex.has(id)))] : [];
}
function libraryOutbox() {
  const pending = readLocal(listKey("pending.v2"), []);
  return Array.isArray(pending) ? pending.filter(e => Array.isArray(e) && topicIndex.has(e[1])) : [];
}

let serverOffset = 0;
let lastChange = 0;
let syncingToken = null;
let syncState = "";
let lastSync = 0;
let needsSync = false;

function syncMessage() {
  if (!accountSession) return "На этом устройстве";
  if (syncState) return syncState;
  if (libraryOutbox().length) return "Ожидает отправки";
  if (!lastSync) return "Проверяем обновления…";
  return "Синхронизировано в " + new Date(lastSync).toLocaleTimeString("ru", {hour:"2-digit",minute:"2-digit"});
}
function showSync(state = "") {
  syncState = state;
  for (const status of document.querySelectorAll(".sync-status")) status.textContent = syncMessage();
  for (const b of document.querySelectorAll(".sync-now")) b.disabled = !!syncingToken;
}
function syncRow() {
  const node = element("div","sync-row");
  const status = element("span","muted sync-status",syncMessage());
  status.setAttribute("role","status");
  const refresh = button("Обновить","text-button sync-now",async()=>{await syncLibrary(true);if(accountSession) loadCampus().then(()=>{if(app.dataset.page==="profile") render(true);}).catch(e=>flash(e.message,true));});
  refresh.disabled = !!syncingToken;
  node.append(status,refresh);
  return node;
}
function prepareLibrary() {
  if (!accountSession) return;
  const key = listKey("migrated.v2");
  if (readLocal(key,false)) return;
  // Old clients stored only the order. Give old entries lower priority than
  // any actual edits, even when a second device first connects much later.
  const entries = ["saved","recent"].flatMap(kind => {
    const ids = savedIds(kind);
    return ids.map((id,i)=>[kind,id,ids.length-i,true]);
  });
  const queued = libraryOutbox();
  for (const e of entries) if (!queued.some(q=>q[0]===e[0] && q[1]===e[1])) queued.push(e);
  storeLocal(listKey("pending.v2"), queued);
  storeLocal(key,true);
}
function changeLists(edits) {
  if (!edits.length) return;
  const lists = { saved:savedIds("saved"), recent:savedIds("recent") };
  let queued = accountSession ? libraryOutbox() : [];
  const time = Date.now()+serverOffset;
  edits.forEach(([kind,id,active], i) => {
    lists[kind] = lists[kind].filter(item=>item!==id);
    if (active) lists[kind].unshift(id);
    if (accountSession) {
      lastChange = Math.max(lastChange+1,time-edits.length+i+1);
      queued = queued.filter(q=>q[0]!==kind || q[1]!==id);
      queued.push([kind,id,lastChange,active]);
    }
  });
  if (accountSession && !storeLocal(listKey("pending.v2"),queued)) {
    showSync("Нет места для изменений на устройстве.");
    return;
  }
  storeLocal(listKey("saved"), lists.saved);
  storeLocal(listKey("recent"), lists.recent.slice(0,12));
  if (accountSession) syncLibrary();
}
function remember(topic) { trackOpening(topic);changeLists([["recent",topic.id,true]]); }

function useSnapshot(snapshot) {
  if (!snapshot || !Array.isArray(snapshot.saved) || !Array.isArray(snapshot.recent)) {
    throw new Error("Сервис обновляется.");
  }
  if (Number.isFinite(snapshot.serverTime)) {
    const offset = snapshot.serverTime-Date.now();
    serverOffset = Math.abs(offset) > 5000 ? offset : 0;
  }
  let changed = false;
  for (const kind of ["saved","recent"]) {
    const before = savedIds(kind);
    const after = snapshot[kind].filter(id=>topicIndex.has(id));
    if (before.join()!==after.join()) {
      storeLocal(listKey(kind), after);
      changed = true;
    }
  }
  return changed;
}

function refreshLibraryUI() {
  const page = app.dataset.page;
  if (page === "theory" || page === "exam" || page === "practice") {
    // Don't reset search highlights, the countdown or the reader's scroll.
    for (const b of app.querySelectorAll(".bookmark, .learned-button, .exam-setup")) b.dispatchEvent(new Event("sync"));
  } else if (["home","saved","history","subject","profile","progress"].includes(page) ||
             (page === "settings" && (!adminVerified || !app.querySelector(".admin-toggle"))) ||
             (page === "admin" && (!adminVerified || !app.querySelector(".admin-workspace")))) {
    const focus = document.activeElement;
    const input = focus?.matches(".library-search input");
    const start = input && focus.selectionStart;
    const choice = app.querySelector(".draw select")?.value;
    render(true);
    if (choice && app.querySelector(".draw select")) app.querySelector(".draw select").value=choice;
    if (input) {
      const current = document.querySelector(".library-search input");
      current?.focus({preventScroll:true});
      current?.setSelectionRange(start,start);
    }
  }
}

async function syncLibrary(refresh = false, initial = null) {
  const active = accountSession;
  if (!active || !accountApi) return;
  if (syncingToken === active.token) { needsSync = true; return; }
  prepareLibrary();
  if (!navigator.onLine) { showSync("Нет сети. Обновим после подключения."); return; }
  const token = active.token;
  syncingToken = token;
  needsSync = false;
  showSync("Синхронизация…");
  let updated = false;
  try {
    let snapshot = initial;
    if (refresh) {
      const data = await requestAccount("/me",{token});
      if (accountSession?.token !== token) return;
      snapshot = data.library;
      if (accountSession === active && (adminVerified !== data.profile.admin ||
          JSON.stringify(data.profile) !== JSON.stringify(active.profile) ||
          [...data.learned].sort().join() !== [...active.learned].sort().join())) {
        adminVerified = data.profile.admin;
        setAccount({token, profile:data.profile, learned:data.learned});
        updated = true;
      }
    }
    while (accountSession?.token === token) {
      const batch = libraryOutbox().slice(0,40);
      if (!batch.length) break;
      snapshot = await requestAccount("/library",{method:"PUT",token,data:{changes:batch}});
      if (accountSession?.token !== token) return;
      const sent = new Set(batch.map(change=>JSON.stringify(change)));
      const remaining = libraryOutbox().filter(change=>!sent.has(JSON.stringify(change)));
      if (!storeLocal(listKey("pending.v2"),remaining)) throw new Error("storage");
    }
    if (snapshot) updated = useSnapshot(snapshot) || updated;
    lastSync = Date.now();
    syncState = "";
    if (updated) refreshLibraryUI();
  } catch (error) {
    if (accountSession?.token !== token) return;
    if (error.status === 401) {
      setAccount(null);
      if(typeof campusRoute==="function") render(true);else refreshLibraryUI();
    } else {
      syncState = "Нет связи с сервером. Повторим позже.";
    }
  } finally {
    if (syncingToken === token) {
      syncingToken = null;
      showSync(syncState);
      if (needsSync && accountSession?.token===token && !syncState) syncLibrary(true);
    }
  }
}

function importGuestButton() {
  const guest = ["saved","recent"].flatMap(kind =>
    savedIds(kind,null).reverse().filter(id=>!savedIds(kind).includes(id)).map(id=>[kind,id,true])
  );
  if (!guest.length) return null;
  const panel = element("div","guest-import");
  panel.append(element("p","muted","На устройстве есть гостевые закладки или история. Можно добавить их в этот аккаунт."),
    button("Добавить из гостевого режима","secondary",()=>{
      changeLists(guest);
      panel.replaceChildren(element("p","muted","Гостевые записи добавлены в профиль."));
    }));
  return panel;
}
