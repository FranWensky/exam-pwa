import { RequestError, statement, body, now, limit } from "./http.mjs";
import { equalHash, passwordHash, randomHex } from "./password.mjs";

export const adminLogin="fran";
export function roleOf(user) {
  if(user.is_admin===1) return user.login===adminLogin ? "owner" : "admin";
  return user.user_level;
}

const roleSQL=`CASE WHEN u.is_admin=1 THEN CASE WHEN u.login='fran' THEN 'owner' ELSE 'admin' END
  ELSE u.user_level END`;
const summary=`u.id, u.login, u.display_name AS name, ${roleSQL} AS role,
  u.access_version AS version, u.created_at AS created, u.last_seen_at AS seen, CASE WHEN u.page_at>unixepoch()*1000-120000 THEN u.page_area END AS area,
  CASE WHEN u.page_at>unixepoch()*1000-120000 THEN u.page_topic END AS topic,u.page_at,
  (SELECT COUNT(*) FROM sessions WHERE user_id=u.id AND expires_at>?) AS sessions,
  (SELECT COUNT(*) FROM learned WHERE user_id=u.id) AS learned,
  (SELECT COUNT(*) FROM ticket_library WHERE user_id=u.id AND kind='saved' AND active=1) AS saved,
  (SELECT COUNT(*) FROM tutor_chats WHERE user_id=u.id) AS chats,
  (SELECT COUNT(*) FROM tutor_messages WHERE user_id=u.id) AS questions`;
const roles=["owner","admin","editor","student","blocked"];
const day=86400000;

// Only server-confirmed actions and public topic IDs, never request bodies.
export async function activity(env,id,action,topic=null) {
  const stamp=Date.now();
  try {
    await env.DB.batch([
      statement(env,"UPDATE users SET last_seen_at=? WHERE id=?",stamp,id),
      statement(env,"INSERT INTO account_events(actor_id,action,topic_id,changed_at) VALUES (?,?,?,?)",id,action,topic,stamp)
    ]);
  } catch {console.error("Activity write failed");}
}

const pages=new Set(["campus","plan","listen","oral","duel","awards","studio","news","notebook","pet","insights","home","theory","subject","exam","practice","train","result","saved","history","profile","settings","admin","chat"]);
export async function presence(request,env,user,publicTopics) {
  const {area,topic}=await body(request);
  if(!pages.has(area) || !((area==="theory" && typeof topic==="string" && publicTopics.has(topic)) || (area!=="theory" && topic===null))) {
    throw new RequestError(400,"Неизвестный раздел.");
  }
  const stamp=Date.now();
  await statement(env,`UPDATE users SET page_area=?,page_topic=?,page_at=?,last_seen_at=?
    WHERE id=? AND (page_at IS NULL OR page_at<=?)`,area,topic,stamp,stamp,user.id,stamp-1500).run();
  return {ok:true};
}

export async function touch(env,user) {
  if(Date.now()-(user.last_seen_at || 0)<60000) return;
  await statement(env,"UPDATE users SET last_seen_at=? WHERE id=?",Date.now(),user.id).run();
}

function number(value) {
  const n=Number(value);
  if(!Number.isSafeInteger(n) || n<1) throw new RequestError(400,"Проверьте номер записи.");
  return n;
}
async function users(env,params) {
  const q=(params.get("q") || "").trim().replace(/^@/,"").slice(0,80);
  const filter=params.get("role") || "";
  const page=number(params.get("page") || 1);
  if(page>100000 || (filter && !roles.includes(filter))) throw new RequestError(400,"Проверьте фильтр.");
  const match=`(?='' OR ${roleSQL}=?) AND (?='' OR instr(u.login,?) OR
    instr(lower(u.display_name),?) OR instr(u.display_name,?) OR instr(u.display_name,?) OR CAST(u.id AS TEXT)=?)`;
  const args=[filter,filter,q,q.toLowerCase(),q.toLowerCase(),q,q.slice(0,1).toUpperCase()+q.slice(1).toLowerCase(),q];
  const stamp=Date.now();
  const [stats,count,list]=await Promise.all([
    statement(env,`SELECT COUNT(*) AS total,COALESCE(SUM(is_admin),0) AS admins,
      COUNT(CASE WHEN last_seen_at>=? AND EXISTS (SELECT 1 FROM sessions WHERE user_id=users.id AND expires_at>?) THEN 1 END) AS online,
      COUNT(CASE WHEN last_seen_at>=? THEN 1 END) AS daily FROM users`,stamp-120000,now(),stamp-day).first(),
    statement(env,`SELECT COUNT(*) AS n FROM users u WHERE ${match}`,...args).first(),
    statement(env,`SELECT ${summary},
      (SELECT action FROM account_events WHERE actor_id=u.id ORDER BY id DESC LIMIT 1) AS lastAction
      FROM users u WHERE ${match} ORDER BY u.last_seen_at DESC,u.id DESC LIMIT 24 OFFSET ?`,
      now(),...args,(page-1)*24).all()
  ]);
  return {stats,found:count.n,people:list.results,stamp};
}

async function events(env,params,target=null) {
  const before=number(params.get("before") || Number.MAX_SAFE_INTEGER);
  const access=params.get("kind")==="access";
  const {results}=await statement(env,`
    SELECT e.id,e.action,e.changed_at AS stamp,e.topic_id AS topic,e.actor_id AS actor,
      u.login,e.subject_id AS target,t.login AS targetLogin,e.from_role AS oldRole,e.to_role AS newRole
    FROM account_events e JOIN users u ON e.actor_id=u.id LEFT JOIN users t ON t.id=e.subject_id
    WHERE e.id<? AND (e.operation IS NOT NULL OR e.changed_at>=?)
      ${access ? "AND e.operation IS NOT NULL" : ""}
      ${target ? "AND (e.actor_id=? OR e.subject_id=?)" : ""}
    ORDER BY e.id DESC LIMIT 31`,before,Date.now()-30*day,...(target?[target,target]:[])).all();
  return {items:results.slice(0,30),more:results.length>30};
}

async function userInfo(env,params) {
  const id=number(params.get("id"));
  const person=await statement(env,`SELECT ${summary} FROM users u WHERE u.id=?`,now(),id).first();
  if(!person) throw new RequestError(404,"Аккаунт не найден.");
  const [learned,lists,feed]=await Promise.all([
    statement(env,"SELECT topic_id AS topic FROM learned WHERE user_id=? ORDER BY topic_id",id).all(),
    statement(env,`SELECT topic_id AS topic,kind,changed_at AS stamp FROM ticket_library
      WHERE user_id=? AND active=1 ORDER BY changed_at DESC`,id).all(),
    events(env,params,id)
  ]);
  return {person,learned:learned.results,lists:lists.results,feed,stamp:Date.now()};
}

async function roleChange(request,env,user,hash) {
  const {id,role,version,password}=await body(request);
  if(!Number.isSafeInteger(id) || id<1 || !Number.isSafeInteger(version) || version<0 ||
     !roles.includes(role) || role==="owner" || typeof password!=="string" || password.length<8 || password.length>128) {
    throw new RequestError(400,"Проверьте роль и пароль.");
  }
  const owner=roleOf(user)==="owner";
  if(id===user.id || (!owner && role==="admin")) throw new RequestError(403,"Нельзя изменить этот уровень доступа.");
  await limit(env,"role-check:"+user.id,10,300);
  const salt=owner ? env.ADMIN_SALT : user.password_salt;
  const expected=owner ? env.ADMIN_HASH : user.password_hash;
  if(!salt || !expected || !equalHash(await passwordHash(password,salt,env.PASSWORD_PEPPER),expected)) {
    throw new RequestError(403,"Не удалось подтвердить пароль администратора.");
  }
  const op=randomHex(16);
  // D1 executes the batch as one transaction. Recheck the actor and target in
  // the audit INSERT. The following writes depend on that exact operation.
  const [audit]=await env.DB.batch([
    statement(env,`INSERT INTO account_events(actor_id,subject_id,action,from_role,to_role,changed_at,operation)
      SELECT ?,u.id,'access',${roleSQL},?,?,? FROM users u
      WHERE u.id=? AND u.login<>? AND u.access_version=? AND ${roleSQL}<>?
        AND (?=1 OR u.is_admin=0)
        AND EXISTS(SELECT 1 FROM users a JOIN sessions s ON s.user_id=a.id
          WHERE a.id=? AND a.is_admin=1 AND s.token_hash=? AND s.expires_at>?
          AND (?=0 OR a.login=?))`,user.id,role,Date.now(),op,id,adminLogin,version,role,Number(owner),
          user.id,hash,now(),Number(owner),adminLogin),
    statement(env,`UPDATE users SET is_admin=?,user_level=?,access_version=access_version+1
      WHERE id=? AND EXISTS(SELECT 1 FROM account_events WHERE operation=?)`,
      Number(role==="admin"),role==="admin"?"student":role,id,op),
    statement(env,`DELETE FROM sessions WHERE user_id=? AND EXISTS(SELECT 1 FROM account_events WHERE operation=?)`,id,op)
  ]);
  if(!(audit.meta?.changes ?? audit.changes)) throw new RequestError(409,"Нет прав на изменение или данные устарели. Обновите профиль.");
  return {ok:true,role};
}

export async function adminRoute(request,env,path,user,hash) {
  if(user.is_admin!==1) throw new RequestError(403,"Требуется доступ администратора.");
  const params=new URL(request.url).searchParams;
  if(request.method==="GET" && path==="/admin/users") return users(env,params);
  if(request.method==="GET" && path==="/admin/user") return userInfo(env,params);
  if(request.method==="GET" && path==="/admin/events") return events(env,params,params.has("id")?number(params.get("id")):null);
  if(request.method==="PUT" && path==="/admin/access") return roleChange(request,env,user,hash);
  throw new RequestError(405,"Метод не поддерживается.");
}
