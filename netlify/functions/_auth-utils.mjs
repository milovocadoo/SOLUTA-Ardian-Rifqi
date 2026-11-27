import crypto from "node:crypto";

export const COOKIE_NAME = "soluta_session";
export const SESSION_SECONDS = 12 * 60 * 60; // batas validasi server; cookie tetap session-cookie

export function json(statusCode, body, extraHeaders = {}) {
  return {
    statusCode,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store, no-cache, must-revalidate, private",
      "Pragma": "no-cache",
      "X-Content-Type-Options": "nosniff",
      ...extraHeaders
    },
    body: JSON.stringify(body)
  };
}

export function cookieOptions() {
  const secure = process.env.CONTEXT !== "dev";
  return `Path=/; HttpOnly; SameSite=Strict${secure ? "; Secure" : ""}`;
}

export function readCookie(event, name) {
  const header = event.headers?.cookie || event.headers?.Cookie || "";
  const found = header.split(";").map(v => v.trim()).find(v => v.startsWith(name + "="));
  return found ? decodeURIComponent(found.slice(name.length + 1)) : null;
}

function secret() {
  const value = process.env.SESSION_SECRET;
  if (!value || value.length < 32) throw new Error("SESSION_SECRET belum diatur atau terlalu pendek.");
  return value;
}

function sign(value) {
  return crypto.createHmac("sha256", secret()).update(value).digest("base64url");
}

export function createSession() {
  const now = Math.floor(Date.now() / 1000);
  const payload = Buffer.from(JSON.stringify({
    sub: "soluta-admin",
    iat: now,
    exp: now + SESSION_SECONDS,
    nonce: crypto.randomBytes(16).toString("hex")
  })).toString("base64url");
  return `${payload}.${sign(payload)}`;
}

export function verifySession(token) {
  if (!token || typeof token !== "string") return false;
  const parts = token.split(".");
  if (parts.length !== 2) return false;

  const [payload, signature] = parts;
  const expected = sign(payload);
  const a = Buffer.from(signature);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return false;

  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    const now = Math.floor(Date.now() / 1000);
    return data.sub === "soluta-admin" &&
      Number.isFinite(data.exp) && data.exp > now &&
      Number.isFinite(data.iat) && data.iat <= now + 60;
  } catch {
    return false;
  }
}

export function constantTimeTextEqual(a, b) {
  const left = Buffer.from(String(a));
  const right = Buffer.from(String(b));
  return left.length === right.length && crypto.timingSafeEqual(left, right);
}

export function verifyPassword(password) {
  const encoded = process.env.SOLUTA_PASSWORD_HASH || "";
  const [salt, expectedHex] = encoded.split(":");
  if (!salt || !/^[a-f0-9]{128}$/i.test(expectedHex || "")) {
    throw new Error("SOLUTA_PASSWORD_HASH belum benar. Ikuti petunjuk setup.");
  }
  const actual = crypto.scryptSync(String(password), salt, 64).toString("hex");
  return constantTimeTextEqual(actual, expectedHex.toLowerCase());
}
