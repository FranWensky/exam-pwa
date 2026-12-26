"use strict";

const localPreview = location.hostname==="127.0.0.1" && document.querySelector('meta[name="local-preview"]');
const accountApi = localPreview ? location.origin+"/" : ["franwensky.github.io","sessia-study.humoroustapioca64.chatgpt.site"].includes(location.hostname) && document.querySelector('meta[name="sessia-api"]')?.content.trim();
const accountKey = "sessia.session.v1";
const guestKey = "sessia.guest-progress.v1";
const appearanceKey = "sessia.appearance.v1";

function readLocal(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
}

function storeLocal(key, value) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch { return false; }
}

const savedGuest = readLocal(guestKey, []);
const guestLearned = new Set(Array.isArray(savedGuest) ? savedGuest : []);
const storedAccount = readLocal(accountKey, null);
let accountSession = typeof storedAccount?.token === "string" && Array.isArray(storedAccount.learned) &&
  storedAccount.profile ? storedAccount : null;
let adminVerified = false;
let appearance = readLocal(appearanceKey, { snow: false, announcement: "" });
let appearanceRevision = 0;
let accountMode = "login";

function learnedTickets() {
  return accountSession ? new Set(accountSession.learned) : guestLearned;
}

function setAccount(session) {
  if (accountSession?.token !== session?.token) {
    if(typeof clearCampus==="function") clearCampus();
    resetTutor();
    clearAdminState();
    lastSync = 0;
    syncState = "";
    serverOffset = lastChange = 0;
    syncingToken = null;
    needsSync = false;
  }
  accountSession = session;
  schedulePresence();
  if (!session) adminVerified = false;
  storeLocal(accountKey, session);
}

async function requestAccount(path, { method = "GET", data, token } = {}) {
  if (!navigator.onLine) throw new Error("Нет подключения к интернету.");
  if (!accountApi) throw new Error("Сервис аккаунтов ещё не подключён.");
  const headers = { Accept: "application/json" };
  if (data !== undefined) headers["Content-Type"] = "application/json";
  if (token) headers.Authorization = `Bearer ${token}`;
  let response;
  try {
    response = await fetch(new URL(localPreview?"/local-api"+path:path, accountApi), {
      method, headers, body: data === undefined ? undefined : JSON.stringify(data),
      signal: AbortSignal.timeout(["/assistant","/upload","/oral"].includes(path) ? 45000 : 9000),
    });
  } catch {
    throw new Error("Сервис недоступен. Проверьте подключение к интернету.");
  }
  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(result.error || "Запрос не выполнен. Попробуйте ещё раз.");
    error.status = response.status;
    throw error;
  }
  return result;
}

function studyStats(topics, learned = learnedTickets()) {
  return { total: topics.length, count: topics.filter(topic => learned.has(topic.id)).length };
}

function progressText(topics, learned) {
  const { count, total } = studyStats(topics, learned);
  return `Выучено ${count} из ${total}`;
}

function ticketProgressButton(topic) {
  const group = element("div", "ticket-progress");
  const feedback = element("p", "muted");
  feedback.setAttribute("role", "status");
  const repeat = button("Повторить","secondary repeat-button",()=>save(false));
  const control = button("", "secondary learned-button",()=>save(!learnedTickets().has(topic.id)));
  async function save(learned){
    const session = accountSession;
    trackOpening(topic);
    if(learned===learnedTickets().has(topic.id)){update();return;}
    repeat.disabled = control.disabled = true;
    feedback.textContent = "";
    try {
      if (session) {
        await requestAccount("/progress", { method: "PUT", data: { topic: topic.id, learned }, token: session.token });
        if (accountSession?.token !== session.token) return;
      }
      const current = learnedTickets();
      if (learned) current.add(topic.id);
      else current.delete(topic.id);
      if (session) setAccount({ ...accountSession, learned: [...current] });
      else storeLocal(guestKey, [...current]);
      update();
      if (learned) unlockPet();
      if(session && learned) document.documentElement.classList.add("camp-happy");
    } catch (error) {
      feedback.textContent = error.message;
      if (error.status === 401 && accountSession?.token === session?.token) {
        setAccount(null);
        location.hash = "/profile";
      }
    } finally {
      repeat.disabled = control.disabled = false;
    }
  }
  function update() {
    const marked = learnedTickets().has(topic.id);
    control.textContent = "Выучено";
    repeat.setAttribute("aria-pressed",String(!marked));
    control.prepend(icon("check"));
    control.title = marked ? "Снять отметку" : "Отметить как выученный";
    control.setAttribute("aria-pressed", String(marked));
  }
  control.addEventListener("sync",update);
  update();
  group.append(repeat,control, feedback);
  return group;
}

function accountField(form, title, name, type, autocomplete) {
  const label = element("label", "", title);
  const input = element("input");
  input.type = type;
  input.name = name;
  input.autocomplete = autocomplete;
  input.required = name !== "name";
  label.htmlFor = input.id = `account-${name}`;
  form.append(label, input);
  return input;
}

function credentialsForm() {
  const register = accountMode === "register";
  const panel = element("section", "panel account-panel");
  panel.append(element("h2", "", register ? "Создать аккаунт" : "Войти"));
  const form = element("form", "form");
  const login = accountField(form, "Логин", "login", "text", "username");
  login.minLength = 3;
  login.maxLength = 24;
  login.pattern = "[A-Za-z0-9_\\-]{3,24}";
  login.autocapitalize = "none";
  login.spellcheck = false;
  if (register) form.append(element("p", "muted", "Латиница, цифры, дефис или подчёркивание."));
  const name = register ? accountField(form, "Имя в профиле (необязательно)", "name", "text", "nickname") : null;
  if (name) name.maxLength = 40;
  const password = accountField(form, "Пароль", "password", "password", register ? "new-password" : "current-password");
  password.minLength = 8;
  password.maxLength = 128;
  if (register) form.append(element("p", "muted", "Минимум 8 символов."));
  const submit = element("button", "primary", register ? "Зарегистрироваться" : "Войти");
  submit.type = "submit";
  const message = element("p", "notice error");
  message.setAttribute("role", "status");
  form.addEventListener("submit", async event => {
    event.preventDefault();
    submit.disabled = true;
    message.textContent = "";
    try {
      const session = await requestAccount(register ? "/register" : "/login", {
        method: "POST",
        data: { login: login.value, password: password.value, ...(name ? { name: name.value } : {}) },
      });
      adminVerified = session.profile.admin;
      const { library, ...account } = session;
      setAccount(account);
      prepareLibrary();
      syncLibrary(false,library);
      if(pendingRoom){ location.hash="/duel/"+pendingRoom; pendingRoom=""; }
      else if(location.hash==="#/profile"){ await loadCampus().catch(()=>{});render(); }
    } catch (error) {
      message.textContent = error.message;
    } finally {
      submit.disabled = false;
    }
  });
  const switchMode = button(register ? "Уже есть аккаунт" : "Создать аккаунт", "secondary", () => {
    accountMode = register ? "login" : "register";
    render();
    document.getElementById("account-login")?.focus();
  });
  form.append(submit, switchMode, message);
  panel.append(element("p","muted","Войдите, чтобы синхронизировать прогресс, конспекты, планы, экзамены и чаты с Фкадиком."),form);
  return panel;
}

function profilePage() {
  const session = accountSession;
  heading("Профиль", "/", "Предметы", session?.profile.name || "Гость");
  const accountPane=box("account-view");
  if (session) {
    const account = element("section","panel account-panel");
    account.append(element("h2","","Мой аккаунт"),element("p","muted","Прогресс, планы, экзамены, плейлисты, записи, закладки и чаты доступны на всех устройствах."),syncRow());
    const transfer = importGuestButton();
    if (transfer) account.append(transfer);
    const actions = element("div", "actions");
    const logout = button("Выйти", "secondary", async () => {
      logout.disabled = true;
      try { await requestAccount("/logout", { method: "POST", token: session.token }); } catch {}
      if (accountSession?.token !== session.token) return;
      setAccount(null);
      accountMode = "login";
      if (location.hash === "#/profile") render();
    });
    actions.append(link("Мой день","secondary","/campus"));
    if (adminVerified&&session.profile.role==="owner") actions.append(link("Рассылка уведомлений","primary","/news"));
    if (adminVerified) actions.append(link("Редакция","secondary","/studio"),link("Аккаунты и доступ","primary","/admin"),link("Настройки администратора", "secondary", "/settings"));
    else if(session.profile.role==="editor") actions.append(link("Оформление сайта","primary","/settings"));
    actions.append(logout);
    account.append(actions,element("p","muted","Уровень доступа · "+(accountRoles[session.profile.role] || "Студент")));
    accountPane.append(account);
  } else if (accountApi) {
    accountPane.append(credentialsForm());
  } else {
    const notice = element("section", "panel account-panel");
    const login = element("a", "primary", "Войти на основном сайте");
    login.href = "https://franwensky.github.io/exam-pwa/#/profile";
    notice.append(element("p", "", "Здесь прогресс сохраняется на устройстве. Для синхронизации используйте основной сайт."), login);
    accountPane.append(notice);
  }
  if(accountApi) accountPane.append(element("p","muted account-privacy","Администрация видит профиль, текущий раздел сайта, прогресс, закладки, недавние билеты и действия в аккаунте за 30 дней. Для чатов видны количество и время обращений. Переписка, личные заметки и тексты ответов на экзаменах закрыты для панели администратора."));
  const progress = element("section", "panel profile-progress");
  progress.append(element("h2", "", session ? "Мой прогресс" : "Прогресс на этом устройстве"));
  const learned = learnedTickets();
  for (const subject of subjects) {
    const { total, count } = studyStats(subject.topics, learned);
    const row = link("", "profile-subject subject-" + subject.id, `/subject/${subject.id}`);
    const meter = element("progress");
    meter.max = total || 1;
    meter.value = count;
    meter.setAttribute("aria-label", `Прогресс по предмету «${subject.title}»`);
    const percent = total ? Math.round(count / total * 100) : 0;
    row.append(element("strong", "", subjectName(subject)), meter,
      element("span", "muted", `Выучено ${count} из ${total} · ${percent}%`));
    progress.append(row);
  }
  const offline = element("p", "muted", offlineMessage);
  offline.id = "offline-status";
  progress.append(offline,profileExtras());
  app.append(paneGroup(["Аккаунт","Прогресс","Фкадик","Чтение"],[accountPane,progress,petSettings(),readingPreferences()],"profileTab"));
}

function applyAppearance() {
  const snow = document.getElementById("site-snow");
  const visibleSnow = appearance.snow && !readerPrefs.noSnow;
  if (visibleSnow && !snow) {
    const layer = element("div", "site-snow");
    layer.id = "site-snow";
    layer.setAttribute("aria-hidden", "true");
    for (let index = 0; index < 24; index += 1) {
      const flake = element("span", "site-snowflake", index % 4 === 0 ? "❄" : "•");
      flake.style.setProperty("--flake-left", `${Math.random() * 100}%`);
      flake.style.setProperty("--flake-time", `${10 + Math.random() * 12}s`);
      flake.style.setProperty("--flake-delay", `${-Math.random() * 22}s`);
      flake.style.setProperty("--flake-size", `${9 + Math.random() * 11}px`);
      layer.append(flake);
    }
    document.body.append(layer);
  } else if (!visibleSnow) snow?.remove();
  const banner = document.getElementById("site-announcement");
  banner.hidden = !appearance.announcement;
  banner.textContent = appearance.announcement;
}

function setAppearance(value) {
  appearance = value;
  appearanceRevision += 1;
  storeLocal(appearanceKey, value);
  applyAppearance();
}

function adminAppearancePanel() {
  const panel = element("section", "panel");
  panel.append(element("h2", "settings-title", "Оформление для всех посетителей"));
  const form = element("form", "form");
  const snow = element("input");
  snow.type = "checkbox";
  snow.checked = appearance.snow;
  const checkbox = element("label", "admin-toggle");
  checkbox.append(snow, document.createTextNode(" Снег на сайте"));
  const announcement = accountField(form, "Объявление над материалами", "announcement", "text", "off");
  announcement.required = false;
  announcement.maxLength = 160;
  announcement.value = appearance.announcement;
  const submit = element("button", "primary", "Сохранить для всех");
  submit.type = "submit";
  const feedback = element("p", "notice muted");
  feedback.setAttribute("role", "status");
  form.prepend(checkbox);
  form.append(submit, feedback);
  form.addEventListener("submit", async event => {
    event.preventDefault();
    submit.disabled = true;
    feedback.textContent = "";
    try {
      setAppearance(await requestAccount("/admin/config", {
        method: "PUT", data: { snow: snow.checked, announcement: announcement.value }, token: accountSession?.token,
      }));
      feedback.textContent = "Настройки сохранены для всех посетителей.";
    } catch (error) {
      feedback.textContent = error.message;
      if (error.status === 401) {
        setAccount(null);
        location.hash = "/profile";
      }
    } finally {
      submit.disabled = false;
    }
  });
  panel.append(form);
  return panel;
}

function startAccounts() {
  applyAppearance();
  schedulePresence();
  if (!accountApi) return;
  const refreshAppearance = () => {
    if (document.hidden) return;
    const revision = appearanceRevision;
    requestAccount("/config").then(value => {
      if (appearanceRevision === revision) setAppearance(value);
    }).catch(() => {});
  };
  const refresh = () => {
    if (document.hidden) return;
    refreshAppearance();
    syncLibrary(true);
  };
  refresh();
  document.addEventListener("visibilitychange", refresh);
  window.addEventListener("online", refresh);
  window.addEventListener("offline", () => { if (accountSession) showSync("Нет сети. Обновим после подключения."); });
  window.addEventListener("storage", event => {
    if (event.key === accountKey && readLocal(accountKey,null)?.token !== accountSession?.token) {
      location.reload();
    } else if (event.key === listKey("saved") || event.key === listKey("recent")) {
      refreshLibraryUI();
    }
  });
  setInterval(() => { if (accountSession && !document.hidden) syncLibrary(true); }, 45_000);
  setInterval(refreshAppearance, 120_000);
}
