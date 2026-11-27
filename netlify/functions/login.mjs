import {
  json, cookieOptions, createSession,
  constantTimeTextEqual, verifyPassword, COOKIE_NAME
} from "./_auth-utils.mjs";

export async function handler(event) {
  if (event.httpMethod !== "POST") {
    return json(405, { authenticated: false, message: "Metode tidak diizinkan." }, { Allow: "POST" });
  }

  try {
    const body = JSON.parse(event.body || "{}");
    const username = String(body.username || "").trim();
    const password = String(body.password || "");

    const expectedUser = process.env.SOLUTA_USERNAME || "";
    if (!expectedUser || !process.env.SOLUTA_PASSWORD_HASH) {
      return json(500, { authenticated: false, message: "Konfigurasi login server belum lengkap." });
    }

    const validUser = constantTimeTextEqual(username, expectedUser);
    const validPassword = verifyPassword(password);

    if (!validUser || !validPassword) {
      // Pesan dibuat generik agar tidak membocorkan bagian kredensial yang salah.
      return json(401, { authenticated: false, message: "Username atau password salah." });
    }

    const token = createSession();
    return json(200, { authenticated: true }, {
      "Set-Cookie": `${COOKIE_NAME}=${encodeURIComponent(token)}; ${cookieOptions()}`
    });
  } catch (error) {
    console.error("Login function error:", error);
    return json(500, { authenticated: false, message: "Terjadi kesalahan pada server login." });
  }
}
