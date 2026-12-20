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

async function body(request,maxBytes=4096) {
  if (!request.headers.get("content-type")?.startsWith("application/json") ||
      Number(request.headers.get("content-length")) > maxBytes) {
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
    if (size > maxBytes) {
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

export {RequestError,statement,now,body,limit};
