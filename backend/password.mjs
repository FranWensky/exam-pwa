const encoder = new TextEncoder();

export function hex(bytes) {
  return Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2, "0")).join("");
}

export function randomHex(size) {
  return hex(crypto.getRandomValues(new Uint8Array(size)));
}

export async function passwordHash(password, salt, pepper) {
  const secret = await crypto.subtle.importKey("raw", encoder.encode(pepper),
    { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const material = await crypto.subtle.sign("HMAC", secret, encoder.encode(password));
  const key = await crypto.subtle.importKey("raw", material, "PBKDF2", false, ["deriveBits"]);
  // The Workers runtime caps PBKDF2 at 100,000 iterations. The pepper is a
  // Worker secret, separate from the per-account salts and hashes in D1.
  return hex(await crypto.subtle.deriveBits({
    name: "PBKDF2", hash: "SHA-256", salt: encoder.encode(salt), iterations: 100_000,
  }, key, 256));
}

export async function digest(value) {
  return hex(await crypto.subtle.digest("SHA-256", encoder.encode(value)));
}

export function equalHash(left, right) {
  if (left.length !== right.length) return false;
  const a = encoder.encode(left);
  const b = encoder.encode(right);
  if (crypto.subtle.timingSafeEqual) return crypto.subtle.timingSafeEqual(a, b);
  let difference = 0;
  for (let index = 0; index < a.length; index += 1) difference |= a[index] ^ b[index];
  return difference === 0;
}
