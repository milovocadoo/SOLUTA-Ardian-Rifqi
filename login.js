/*
  SOLUTA - proses login pada browser.
  Password hanya dikirim melalui HTTPS ke Netlify Function,
  tidak disimpan di localStorage/sessionStorage/cookie JavaScript.
*/
const form = document.getElementById("loginForm");
const usernameInput = document.getElementById("username");
const passwordInput = document.getElementById("password");
const loginButton = document.getElementById("loginButton");
const loginError = document.getElementById("loginError");

document.getElementById("togglePassword").addEventListener("click", () => {
  const showing = passwordInput.type === "text";
  passwordInput.type = showing ? "password" : "text";
  document.getElementById("togglePassword").textContent = showing ? "Lihat" : "Sembunyi";
});

(async function checkExistingSession() {
  try {
    const response = await fetch("/api/session", {
      credentials: "same-origin",
      cache: "no-store"
    });
    if (response.ok) {
      const result = await response.json();
      if (result.authenticated === true) {
        window.location.replace("/");
      }
    }
  } catch (_) {
    // Form login tetap ditampilkan jika endpoint belum dapat dijangkau.
  }
})();

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  loginError.textContent = "";
  loginButton.disabled = true;
  loginButton.textContent = "MEMERIKSA...";

  try {
    const response = await fetch("/api/login", {
      method: "POST",
      credentials: "same-origin",
      cache: "no-store",
      headers: { "Content-Type": "application/json", "Accept": "application/json" },
      body: JSON.stringify({
        username: usernameInput.value.trim(),
        password: passwordInput.value
      })
    });

    const result = await response.json().catch(() => ({}));
    if (!response.ok || result.authenticated !== true) {
      loginError.textContent = result.message || "Username atau password salah.";
      passwordInput.value = "";
      passwordInput.focus();
      return;
    }

    passwordInput.value = "";
    window.location.replace("/");
  } catch (error) {
    console.error("Login gagal:", error);
    loginError.textContent = "Tidak dapat menghubungi server login. Coba lagi.";
  } finally {
    loginButton.disabled = false;
    loginButton.textContent = "LOGIN";
  }
});
