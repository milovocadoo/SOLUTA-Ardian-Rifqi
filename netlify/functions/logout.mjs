import { json, cookieOptions, COOKIE_NAME } from "./_auth-utils.mjs";

export async function handler(event) {
  if (event.httpMethod !== "POST") {
    return json(405, { ok: false }, { Allow: "POST" });
  }

  return json(200, { ok: true }, {
    "Set-Cookie": `${COOKIE_NAME}=; ${cookieOptions()}; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT`
  });
}
