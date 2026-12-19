import { assist, validateInput } from "./tutor.mjs";
import materials from "../data.json" with { type: "json" };
import { digest, equalHash, passwordHash, randomHex } from "./password.mjs";

const topicIds = new Set(materials.subjects.flatMap(subject => subject.topics.map(topic => topic.id)));
const loginPattern = /^[a-z0-9_-]{3,24}$/;
const tokenPattern = /^[a-f0-9]{64}$/;
const adminLogin = "fran";
const sessionDuration = 30 * 24 * 60 * 60;

class RequestError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function statement(env, sql, ...values) {
  return env.DB.prepare(sql).bind(...values);
}

function now() {
  return Math.floor(Date.now() / 1000);
}

async function body(request) {
  if (!request.headers.get("content-type")?.startsWith("application/json") ||
      Number(request.headers.get("content-length")) > 4096) {
    throw new RequestError(400, "Некорректный запрос.");
  }
  const reader = request.body?.getReader();
  if (!reader) throw new RequestError(400, "Некорректный запрос.");
  const decoder = new TextDecoder();
  let size = 0;
  let text = "";
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > 4096) {
      await reader.cancel();
      throw new RequestError(413, "Слишком большой запрос.");
    }
    text += decoder.decode(value, { stream: true });
  }
  try {
    const data = JSON.parse(text + decoder.decode());
    if (data && typeof data === "object" && !Array.isArray(data)) return data;
  } catch {}
  throw new RequestError(400, "Некорректный запрос.");
}

async function limit(env, key, maximum, seconds) {
  const time = now();
  const result = await statement(env, `
    INSERT INTO auth_limits (key, attempts, expires_at) VALUES (?, 1, ?)
    ON CONFLICT(key) DO UPDATE SET
      attempts = CASE WHEN expires_at <= ? THEN 1 ELSE MIN(attempts + 1, ?) END,
      expires_at = CASE WHEN expires_at <= ? THEN excluded.expires_at ELSE expires_at END
    RETURNING attempts
  `, key, time + seconds, time, maximum + 1, time).first();
  if (result.attempts > maximum) throw new RequestError(429, "Слишком много попыток. Попробуйте позже.");
}

function profile(user) {
  return { login: user.is_admin ? "Fran" : user.login, name: user.display_name, admin: Boolean(user.is_admin) };
}

async function learnedTopics(env, userId) {
  const { results } = await statement(env, "SELECT topic_id FROM learned WHERE user_id = ?", userId).all();
  return results.map(row => row.topic_id).filter(id => topicIds.has(id));
}

async function library(env, userId) {
  const { results } = await statement(env, `
    SELECT topic_id, kind FROM ticket_library WHERE user_id = ? AND active = 1
    ORDER BY changed_at DESC, topic_id
  `, userId).all();
  const lists = { saved: [], recent: [], serverTime: Date.now() };
  for (const { kind, topic_id } of results) {
    if (topicIds.has(topic_id)) lists[kind].push(topic_id);
  }
  return lists;
}

async function updateLibrary(request, env, userId) {
  const { changes } = await body(request);
  if (!Array.isArray(changes) || !changes.length || changes.length > 40) {
    throw new RequestError(400, "Проверьте список изменений.");
  }
  const time = Date.now();
  const rows = changes.map(change => {
    if (!Array.isArray(change) || change.length !== 4) throw new RequestError(400, "Некорректная запись.");
    const [kind, id, stamp, active] = change;
    if (!["saved", "recent"].includes(kind) || !topicIds.has(id) ||
        !Number.isSafeInteger(stamp) || stamp < 1 || typeof active !== "boolean" ||
        (kind === "recent" && !active)) {
      throw new RequestError(400, "Проверьте данные билета.");
    }
    return [kind, id, Math.min(stamp, time), Number(active)];
  });
  // Apply individual events, never overwrite a whole list with a stale snapshot.
  await env.DB.batch([
    statement(env, `
      INSERT INTO ticket_library (user_id, kind, topic_id, changed_at, active)
      SELECT ?, json_extract(value, '$[0]'), json_extract(value, '$[1]'),
             json_extract(value, '$[2]'), json_extract(value, '$[3]')
      FROM json_each(?) WHERE 1
      ON CONFLICT(user_id, kind, topic_id) DO UPDATE SET
        changed_at = excluded.changed_at, active = excluded.active
      WHERE excluded.changed_at > ticket_library.changed_at
    `, userId, JSON.stringify(rows)),
    statement(env, `
      DELETE FROM ticket_library WHERE user_id = ? AND kind = 'recent' AND topic_id IN (
        SELECT topic_id FROM ticket_library WHERE user_id = ? AND kind = 'recent'
        ORDER BY changed_at DESC, topic_id LIMIT -1 OFFSET 12
      )
    `, userId, userId),
  ]);
  return library(env, userId);
}

async function accountData(env, user) {
  const [learned, lists] = await Promise.all([learnedTopics(env, user.id), library(env, user.id)]);
  return { profile: profile(user), learned, library: lists };
}

async function startSession(env, user, first=false) {
  const token = randomHex(32);
  const tokenHash = await digest(token);
  const time = now();
  await env.DB.batch([
    ...(first ? [statement(env, "INSERT OR IGNORE INTO tutor_chats(user_id,chat_id,created_at) VALUES (?,'main',?)",user.id,Date.now())] : []),
    statement(env, "DELETE FROM sessions WHERE expires_at <= ?", time),
    statement(env, "DELETE FROM auth_limits WHERE expires_at <= ?", time),
    statement(env, "INSERT INTO sessions VALUES (?, ?, ?)", tokenHash, user.id, time + sessionDuration),
  ]);
  return { token, ...await accountData(env, user) };
}

async function signIn(request, env, registration) {
  if (!env.PASSWORD_PEPPER) throw new RequestError(503, "Аккаунты пока недоступны.");
  const input = await body(request);
  const login = typeof input.login === "string" ? input.login.trim().toLowerCase() : "";
  const password = input.password;
  const name = typeof input.name === "string" ? input.name.trim() : "";
  if (!loginPattern.test(login) || typeof password !== "string" || password.length < 8 || password.length > 128) {
    throw new RequestError(400, "Проверьте логин и пароль.");
  }
  const ip = await digest(env.PASSWORD_PEPPER + "|" + (request.headers.get("CF-Connecting-IP") || "local"));
  await limit(env, `${registration ? "signup" : "signin"}:${ip}`, registration ? 8 : 35, 900);
  if (registration) {
    if (login === adminLogin) throw new RequestError(409, "Этот логин недоступен.");
    if (name.length > 40 || /[\p{Cc}]/u.test(name)) throw new RequestError(400, "Проверьте имя профиля.");
    const salt = randomHex(16);
    const hash = await passwordHash(password, salt, env.PASSWORD_PEPPER);
    const user = await statement(env, `
      INSERT INTO users (login, display_name, password_salt, password_hash) VALUES (?, ?, ?, ?)
      ON CONFLICT(login) DO NOTHING RETURNING *
    `, login, name || login, salt, hash).first();
    if (!user) throw new RequestError(409, "Этот логин недоступен.");
    return startSession(env, user, true);
  }

  await limit(env, `login:${login}`, 15, 900);
  let user = await statement(env, "SELECT * FROM users WHERE login = ?", login).first();
  const administrator = login === adminLogin;
  const salt = administrator ? env.ADMIN_SALT : user?.password_salt;
  const expected = administrator ? env.ADMIN_HASH : user?.password_hash;
  const actual = await passwordHash(password, salt || "missing-account", env.PASSWORD_PEPPER);
  if (!equalHash(actual, expected || "0".repeat(64)) || !expected) {
    throw new RequestError(401, "Неверный логин или пароль.");
  }
  const firstLogin = administrator && !user;
  if (firstLogin) {
    await statement(env, `
      INSERT INTO users (login, display_name, is_admin) VALUES (?, ?, 1)
      ON CONFLICT(login) DO NOTHING
    `, adminLogin, "Fran").run();
    user = await statement(env, "SELECT * FROM users WHERE login = ?", adminLogin).first();
  }
  return startSession(env, user, firstLogin);
}

async function currentSession(request, env) {
  const token = request.headers.get("Authorization")?.replace(/^Bearer /, "");
  if (!token || !tokenPattern.test(token)) throw new RequestError(401, "Войдите в аккаунт.");
  const hash = await digest(token);
  const user = await statement(env, `
    SELECT users.* FROM sessions JOIN users ON sessions.user_id = users.id
    WHERE token_hash = ? AND expires_at > ?
  `, hash, now()).first();
  if (!user) throw new RequestError(401, "Сеанс закончился. Войдите снова.");
  return { hash, user };
}

async function config(env) {
  const row = await statement(env, "SELECT snow, announcement FROM site_settings WHERE id = 1").first();
  return { snow: Boolean(row.snow), announcement: row.announcement };
}

const revisionSQL = "(SELECT revision FROM tutor_chats WHERE user_id=? AND chat_id=?)";
function chatKey(value="main") {
  if(typeof value!=="string" || !/^(?:main|[a-f0-9]{32})$/.test(value)) {
    throw new RequestError(400,"Проверьте выбранный чат.");
  }
  return value;
}

async function chatList(request,env,userId) {
  const offset=Number(new URL(request.url).searchParams.get("offset") || 0);
  if(!validCounter(offset)) throw new RequestError(400,"Некорректная страница.");
  const {results}=await statement(env,`
    SELECT c.chat_id AS id, c.version, c.revision,
      COALESCE(c.title, (SELECT substr(question,1,60) FROM tutor_messages
        WHERE user_id=c.user_id AND chat_id=c.chat_id ORDER BY id LIMIT 1), 'Новый чат') AS title,
      COALESCE(m.created_at,c.created_at) AS updated, COALESCE(m.id,0) AS lastId
    FROM tutor_chats c LEFT JOIN tutor_messages m ON m.id=(
      SELECT MAX(id) FROM tutor_messages WHERE user_id=c.user_id AND chat_id=c.chat_id
    ) WHERE c.user_id=? ORDER BY updated DESC,c.rowid DESC LIMIT 51 OFFSET ?
  `,userId,offset).all();
  return {chats:results.slice(0,50),more:results.length>50};
}

async function manageChat(request, env, userId) {
  const data=await body(request);
  if(request.method==="POST") {
    if(Object.keys(data).length) throw new RequestError(400,"Некорректный запрос.");
    const id=randomHex(16);
    await statement(env,"INSERT INTO tutor_chats (user_id,chat_id,created_at) VALUES (?,?,?)",
      userId,id,Date.now()).run();
    return {id};
  }
  const {action,title,version,lastId}=data;
  if(!data.chat || !validCounter(version)) throw new RequestError(400,"Проверьте версию чата.");
  const chat=chatKey(data.chat);
  if(action==="rename") {
    if(typeof title!=="string" || !title.trim() || title.length>80 || /[\p{Cc}\u202a-\u202e\u2066-\u2069]/u.test(title)) {
      throw new RequestError(400,"Введите название от 1 до 80 символов.");
    }
    const row=await statement(env,`UPDATE tutor_chats SET title=?,version=version+1
      WHERE user_id=? AND chat_id=? AND version=? RETURNING version,title`,title.trim(),userId,chat,version).first();
    if(!row) staleHistory();
    return row;
  }
  if(action==="delete" && validCounter(lastId)) {
    // Atomically remove only this chat. A newer title or message invalidates the confirmation.
    const [change]=await env.DB.batch([
      statement(env,`DELETE FROM tutor_chats WHERE user_id=? AND chat_id=? AND version=?
        AND ?=COALESCE((SELECT MAX(id) FROM tutor_messages WHERE user_id=? AND chat_id=?),0)`,
        userId,chat,version,lastId,userId,chat),
      statement(env,`DELETE FROM tutor_messages WHERE user_id=? AND chat_id=? AND NOT EXISTS
        (SELECT 1 FROM tutor_chats WHERE user_id=? AND chat_id=?)`,userId,chat,userId,chat)
    ]);
    if(!(change.meta?.changes ?? change.changes)) staleHistory();
    return {ok:true};
  }
  throw new RequestError(400,"Неизвестное действие с чатом.");
}

function validCounter(value) {
  return Number.isSafeInteger(value) && value>=0;
}
function staleHistory() {
  throw new RequestError(409,"Переписка изменилась на другом устройстве. Обновите чат.");
}

async function history(request, env, userId) {
  const params=new URL(request.url).searchParams;
  const chat=chatKey(params.get("chat") ?? undefined);
  const before=Number(params.get("before") ?? Number.MAX_SAFE_INTEGER);
  const after=Number(params.get("after") ?? 0);
  if (!validCounter(before) || !validCounter(after) || after>=before) {
    throw new RequestError(400,"Проверьте границы истории.");
  }
  // One snapshot, including the revision even when the page is empty.
  const {results}=await statement(env,`
    SELECT s.revision, m.id, m.topic, m.question, m.kind, m.answer, m.sources, m.created_at AS created
    FROM (SELECT ${revisionSQL} AS revision) s
    LEFT JOIN tutor_messages m ON m.user_id=? AND m.chat_id=? AND m.id<? AND m.id>?
    ORDER BY m.id ${after ? "ASC" : "DESC"} LIMIT 13
  `,userId,chat,userId,chat,before,after).all();
  if(results[0].revision===null) staleHistory();
  const items=results.slice(0,12).filter(row=>row.id).map(({revision,sources,...item})=>({
    ...item, sources:JSON.parse(sources)
  }));
  return {revision:results[0].revision,more:results.length>12,items:after ? items : items.reverse()};
}

async function clearHistory(request, env, userId) {
  const {revision,lastId,chat:key}=await body(request);
  const chat=chatKey(key);
  if (!validCounter(revision) || !validCounter(lastId)) {
    throw new RequestError(400,"Проверьте версию переписки.");
  }
  // A stale device cannot clear a newer conversation. D1 batches are atomic.
  const [change]=await env.DB.batch([
    statement(env,`UPDATE tutor_chats SET revision=revision+1,version=version+1
      WHERE user_id=? AND chat_id=? AND revision=?
      AND ?=COALESCE((SELECT MAX(id) FROM tutor_messages WHERE user_id=? AND chat_id=?),0)`,
      userId,chat,revision,lastId,userId,chat),
    statement(env,`DELETE FROM tutor_messages WHERE user_id=? AND chat_id=? AND revision<${revisionSQL}`,
      userId,chat,userId,chat)
  ]);
  if (!(change.meta?.changes ?? change.changes)) staleHistory();
  return {revision:revision+1};
}

async function answerTutor(request,env,user) {
  const {revision,chat:key,...fields}=await body(request);
  const chat=chatKey(key);
  if(key!==undefined && revision===undefined) staleHistory();
  const input=validateInput(fields);
  if (!input || (revision!==undefined && !validCounter(revision))) {
    throw new RequestError(400,"Проверьте вопрос и выбранный билет.");
  }
  const admin=user.is_admin===1;
  if (!admin) {
    const address=request.headers.get("CF-Connecting-IP") || "local";
    const ip=await digest(env.PASSWORD_PEPPER+"|assistant|"+address);
    await limit(env,"fcadik:ip:"+ip,18,60);
    await limit(env,"fcadik:burst:"+user.id,5,60);
    await limit(env,"fcadik:user:"+user.id,24,86400);
  }
  if (revision!==undefined) {
    const state=await statement(env,`SELECT ${revisionSQL} AS revision`,user.id,chat).first();
    if (revision!==state.revision) staleHistory();
  }
  const reply=await assist(input,env.AI,env.DB,admin);
  // Older clients promised tab-only conversations and do not send a revision.
  if (revision===undefined) return reply;
  const saved=await statement(env,`
    INSERT INTO tutor_messages(user_id,chat_id,revision,topic,question,kind,answer,sources,created_at)
    SELECT ?,?,?,?,?,?,?,?,? WHERE ?=${revisionSQL}
    RETURNING id,created_at AS created
  `,user.id,chat,revision,input.topic,input.question,reply.kind,reply.answer ?? reply.excerpt,
    JSON.stringify(reply.sources),Date.now(),revision,user.id,chat).first();
  if (!saved) staleHistory();
  return {...reply,...saved};
}

async function route(request, env, path) {
  const method = request.method;
  if (method === "GET" && path === "/config") return config(env);
  if (method === "POST" && (path === "/register" || path === "/login")) {
    return signIn(request, env, path === "/register");
  }
  if (!["/assistant/chats", "/assistant/history", "/assistant", "/me", "/library", "/logout", "/progress", "/admin/config"].includes(path)) {
    throw new RequestError(404, "Страница не найдена.");
  }
  const { hash, user } = await currentSession(request, env);
  if (path === "/assistant/chats" && method === "GET") return chatList(request,env,user.id);
  if (path === "/assistant/chats" && ["POST","PUT"].includes(method)) return manageChat(request,env,user.id);
  if (method === "GET" && path === "/assistant/history") return history(request,env,user.id);
  if (method === "PUT" && path === "/assistant/history") return clearHistory(request,env,user.id);
  if (method === "POST" && path === "/assistant") return answerTutor(request,env,user);
  if (method === "GET" && path === "/me") {
    return accountData(env, user);
  }
  if (method === "PUT" && path === "/library") {
    return updateLibrary(request, env, user.id);
  }
  if (method === "POST" && path === "/logout") {
    await statement(env, "DELETE FROM sessions WHERE token_hash = ?", hash).run();
    return { ok: true };
  }
  if (method === "PUT" && path === "/progress") {
    const { topic, learned } = await body(request);
    if (!topicIds.has(topic) || typeof learned !== "boolean") {
      throw new RequestError(400, "Такой билет не найден.");
    }
    const sql = learned ? "INSERT OR IGNORE INTO learned VALUES (?, ?)"
      : "DELETE FROM learned WHERE user_id = ? AND topic_id = ?";
    await statement(env, sql, user.id, topic).run();
    return { learned };
  }
  if (method === "PUT" && path === "/admin/config") {
    if (!user.is_admin) throw new RequestError(403, "Требуется доступ администратора.");
    const { snow, announcement } = await body(request);
    if (typeof snow !== "boolean" || typeof announcement !== "string" || announcement.length > 160) {
      throw new RequestError(400, "Проверьте настройки.");
    }
    await statement(env, "UPDATE site_settings SET snow = ?, announcement = ? WHERE id = 1",
      Number(snow), announcement.trim()).run();
    return config(env);
  }
  throw new RequestError(405, "Метод не поддерживается.");
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin");
    const headers = {
      "Cache-Control": "no-store",
      "Content-Type": "application/json; charset=utf-8",
      "X-Content-Type-Options": "nosniff",
      "Vary": "Origin",
    };
    if (origin && origin !== env.SITE_ORIGIN && origin !== env.PRIVATE_SITE_ORIGIN) {
      return new Response(null, { status: 403, headers });
    }
    if (origin) headers["Access-Control-Allow-Origin"] = origin;
    if (request.method === "OPTIONS") {
      headers["Access-Control-Allow-Headers"] = "Authorization, Content-Type";
      headers["Access-Control-Allow-Methods"] = "GET, POST, PUT, OPTIONS";
      headers["Access-Control-Max-Age"] = "600";
      return new Response(null, { status: 204, headers });
    }
    try {
      return new Response(JSON.stringify(await route(request, env, new URL(request.url).pathname)), { headers });
    } catch (error) {
      const status = error instanceof RequestError ? error.status : 500;
      if (status === 500) console.error("Request failed", error.name);
      return new Response(JSON.stringify({ error: status === 500 ? "Сервис временно недоступен." : error.message }),
        { status, headers });
    }
  },
};
