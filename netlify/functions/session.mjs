import {
  json, readCookie, verifySession, COOKIE_NAME
} from "./_auth-utils.mjs";

export async function handler(event) {
  if (event.httpMethod !== "GET") {
    return json(405, { authenticated: false }, { Allow: "GET" });
  }

  try {
    const token = readCookie(event, COOKIE_NAME);
    const valid = verifySession(token);
    return json(200, { authenticated: valid });
  } catch (error) {
    console.error("Session function error:", error);
    return json(200, { authenticated: false });
  }
}
