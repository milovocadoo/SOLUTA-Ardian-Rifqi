/*
  SOLUTA - pemeriksaan sesi dashboard.
  app.js baru dimuat setelah server menyatakan sesi login valid.
  Tidak mengubah isi/logika MQTT, Firebase, Auto, Manual, atau grafik.
*/
(async function () {
  const body = document.body;
  const logoutButton = document.getElementById("logoutBtn");

  function showLogin() {
    window.location.replace("/login.html");
  }

  try {
    const response = await fetch("/api/session", {
      method: "GET",
      credentials: "same-origin",
      cache: "no-store",
      headers: { "Accept": "application/json" }
    });

    if (!response.ok) {
      showLogin();
      return;
    }

    const result = await response.json();
    if (result.authenticated !== true) {
      showLogin();
      return;
    }

    // Muat dashboard utama hanya setelah sesi terverifikasi.
    const script = document.createElement("script");
    script.src = "/app.js";
    script.onload = () => {
      body.classList.remove("auth-pending");
    };
    script.onerror = () => {
      body.classList.remove("auth-pending");
      alert("Gagal memuat dashboard SOLUTA. Silakan refresh halaman.");
    };
    document.body.appendChild(script);

    logoutButton?.addEventListener("click", async () => {
      logoutButton.disabled = true;
      logoutButton.textContent = "Keluar...";
      try {
        await fetch("/api/logout", {
          method: "POST",
          credentials: "same-origin",
          cache: "no-store"
        });
      } finally {
        window.location.replace("/login.html");
      }
    });
  } catch (error) {
    console.error("Pemeriksaan sesi gagal:", error);
    body.classList.remove("auth-pending");
    document.body.innerHTML =
      '<main style="max-width:560px;margin:10vh auto;padding:24px;font-family:sans-serif">' +
      '<h2>Koneksi autentikasi gagal</h2>' +
      '<p>Periksa koneksi internet atau konfigurasi Netlify Functions, lalu muat ulang halaman.</p>' +
      '<button onclick="location.reload()">Coba lagi</button></main>';
  }
})();
