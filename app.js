
/*
  ==========================================================
             SOLUTA - WEBSITE DASHBOARD
  ==========================================================

  FUNGSI:
  1. Monitoring PPM realtime melalui MQTT.
  2. Kontrol mode Auto dan Manual.
  3. Kontrol empat pompa.
  4. Pengaturan target PPM dan durasi dosing.
  5. Penyimpanan konfigurasi permanen Firebase.
  6. Grafik PPM 24 jam terakhir.
  7. Status ESP32 menggunakan MQTT LWT.

  FIREBASE:
  - Tidak menggunakan Email/Password Authentication.
  - Menyimpan konfigurasi permanen.
  - Membaca riwayat sensor.

  MQTT:
  - EMQX Public Broker.
*/

// ==========================================================
// 1. KONFIGURASI FIREBASE
// ==========================================================

const FIREBASE_CONFIG = {
  apiKey: "AIzaSyABm5sbiIXvE9jT4tJ67jgS_F2CdsmIBhU",
  authDomain: "soluta-hidroponik-b4ae7.firebaseapp.com",
  databaseURL: "https://soluta-hidroponik-b4ae7-default-rtdb.asia-southeast1.firebasedatabase.app",
  projectId: "soluta-hidroponik-b4ae7",
  storageBucket: "soluta-hidroponik-b4ae7.firebasestorage.app",
  messagingSenderId: "594331233558",
  appId: "1:594331233558:web:bc61b9e35fb561770fb437",
  measurementId: "G-Z7BTRQZFV0"

};

// ==========================================================
// 2. KONFIGURASI MQTT
// ==========================================================

const BROKER = "wss://broker.emqx.io:8084/mqtt";

// ==========================================================
// 3. VARIABEL GLOBAL
// ==========================================================

const $ = id => document.getElementById(id);

let deviceId =
  localStorage.getItem("solutaDeviceId") ||
  "soluta-hidroponik-01";

let mqttClient = null;
let chart = null;
let db = null;
let firebaseConfigListener = null;
let lastTelemetryAt = 0;
let lastStatusAt = 0;
let mode = "manual";
let actualPumps = {
  a: false,
  b: false,
  circ: false,
  mix: false
};

let config = {

  targetPpm: 800,

  doseASeconds: 2,
  doseBSeconds: 2,

  mixBeforeSeconds: 10,
  mixAfterASeconds: 30,

  gapABSeconds: 30,

  mixAfterBSeconds: 60,

  stabilizeMinutes: 10,

  circOnMinutes: 15,
  circOffMinutes: 45,

  scheduleEnabled: true

};

let pendingMode = null;
let pendingPump = null;

// ==========================================================
// 4. TOPIC MQTT
// ==========================================================

function topics() {

  return {

    tele: `soluta/${deviceId}/telemetry`,
    status: `soluta/${deviceId}/status`,
    config: `soluta/${deviceId}/control/config`,
    cmd: `soluta/${deviceId}/control/command`
  };

}

// ==========================================================
// 5. NOTIFIKASI WEBSITE
// ==========================================================

function toast(message) {

  $("toast").textContent = message;
  $("toast").classList.add("show");
  clearTimeout(toast._t);
  toast._t = setTimeout(() => {
    $("toast").classList.remove("show");
  }, 2600);
}

// ==========================================================
// 6. PUBLISH MQTT
// ==========================================================

function publish(topic, obj, retain = false) {

  if (!mqttClient?.connected) {
    toast("MQTT belum terhubung");
    return false;
  }

  mqttClient.publish(
    topic,
    JSON.stringify(obj),
    {
      qos: 0,
      retain
    },

    error => {
      if (error) {
        toast("Gagal mengirim pesan MQTT");
      }
    }
  );

  return true;

}

// Mengirim perintah kontrol ke ESP32.
function command(cmd, extra = {}) {

  return publish(
    topics().cmd,
    {
      command: cmd,

      ...extra,

      commandId:
        `${Date.now()}-${Math.random().toString(16).slice(2, 7)}`
    }

  );

}

// ==========================================================
// 7. KONEKSI MQTT
// ==========================================================

function connect() {

  deviceId =
    $("deviceId").value.trim() ||
    "soluta-hidroponik-01";

  localStorage.setItem(
    "solutaDeviceId",
    deviceId
  );

  if (mqttClient) {

    mqttClient.end(true);

  }

  mqttClient = mqtt.connect(

    BROKER,

    {

      clientId:
        "solutaWeb" +
        Math.random().toString(16).slice(2, 10),

      clean: true,
      keepalive: 20,
      reconnectPeriod: 2000,
      connectTimeout: 10000

    }

  );

  // Ketika MQTT berhasil tersambung.
  mqttClient.on("connect", () => {

    $("dot").classList.add("on");

    $("connection").textContent =
      "MQTT terhubung";

    const t = topics();

    mqttClient.subscribe([

      t.tele,
      t.status,

    ]);

    // Setelah MQTT tersambung, konfigurasi Firebase
    // akan diteruskan melalui listener konfigurasi.

    console.log("MQTT SOLUTA terhubung");

  });

  // Ketika mencoba koneksi ulang.
  mqttClient.on("reconnect", () => {

    $("dot").classList.remove("on");

    $("connection").textContent =
      "Menghubungkan ulang...";

  });

  // Ketika MQTT offline.
  mqttClient.on("offline", () => {

    $("dot").classList.remove("on");

    $("connection").textContent =
      "MQTT offline";

  });

  // Menerima pesan MQTT.
  mqttClient.on("message", (topic, message) => {

    try {

      const data = JSON.parse(
        message.toString()
      );

      const t = topics();
      if (topic === t.tele) {

        telemetry(data);

      }

      else if (topic === t.status) {
        status(data);
      }


    }

    catch (error) {

      console.warn(
        "Pesan MQTT tidak valid:",
        error
      );

    }

  });

}

// ==========================================================
// 8. DATA SENSOR REALTIME
// ==========================================================

function telemetry(data) {

  lastTelemetryAt = Date.now();

  $("deviceStatus").textContent =
    "ESP32 Online";

  if (data.sensorValid === false) {

    $("sensorInfo").textContent =
      "Sensor tidak valid";

    return;

  }

  const ppm = Number(data.ppm);

  if (!Number.isFinite(ppm)) return;

  $("ppm").textContent =
    Math.round(ppm);

  $("sensorInfo").textContent =
    "Pembacaan sensor diterima";

  const ts =
    Number(data.timestamp) ||
    Math.floor(Date.now() / 1000);

  $("lastSeen").textContent =
    "Update " +
    new Date(ts * 1000).toLocaleTimeString("id-ID");

}

// ==========================================================
// 9. TAMPILAN MODE AUTO DAN MANUAL
// ==========================================================

function renderMode() {

  const auto = mode === "auto";

  $("autoBtn").disabled = false;

  $("manualBtn").disabled = false;

  $("modeView").textContent =
    auto ? "Otomatis" : "Manual";

  $("modeDesc").textContent =
    auto
      ? "Otomatisasi aktif"
      : "Kontrol kalibrasi pompa";

  $("autoBtn").classList.toggle(
    "selected",
    auto
  );

  $("manualBtn").classList.toggle(
    "selected",
    !auto
  );

  $("autoBtn").setAttribute(
    "aria-pressed",
    String(auto)
  );

  $("manualBtn").setAttribute(
    "aria-pressed",
    String(!auto)
  );

  $("modeHelp").textContent =
    auto
      ? "ESP32 menjalankan aturan nutrisi dan jadwal sirkulasi."
      : "Manual digunakan untuk menguji pompa. Hanya satu pompa dapat menyala.";

  // Kontrol pompa hanya tersedia di Manual.
  Object.entries({

    pumpA: actualPumps.a,
    pumpB: actualPumps.b,
    pumpCirc: actualPumps.circ,
    pumpMix: actualPumps.mix

  }).forEach(([id]) => {

    $(id).disabled =
      auto || !mqttClient?.connected;

  });

}

// ==========================================================
// 10. STATUS PERANGKAT
// ==========================================================

function status(data) {

  lastStatusAt = Date.now();

  // Pesan LWT dari broker.
  if (data.online === false) {

    $("deviceStatus").textContent =
      "ESP32 Offline";

    $("lastSeen").textContent =
      "Perangkat terputus (MQTT LWT)";

    $("modeFeedback").textContent =
      "Menunggu perangkat terhubung";

    actualPumps = {

      a: false,
      b: false,
      circ: false,
      mix: false

    };

    [

      ["pumpA", "aStatus"],
      ["pumpB", "bStatus"],
      ["pumpCirc", "cStatus"],
      ["pumpMix", "mStatus"]

    ].forEach(([input, label]) => {

      $(input).checked = false;

      $(label).textContent = "OFF";

      $(label).classList.remove("on");

    });

    pendingMode = null;

    pendingPump = null;

    $("autoBtn").disabled = true;

    $("manualBtn").disabled = true;

    [

      "pumpA",
      "pumpB",
      "pumpCirc",
      "pumpMix"

    ].forEach(id => {

      $(id).disabled = true;

    });

    return;

  }

  // Abaikan pesan status lama tanpa flag online.
  if (data.online !== true) return;

  $("deviceStatus").textContent =
    "ESP32 Online";

  // Memperbarui mode.
  if (
    data.mode === "auto" ||
    data.mode === "manual"
  ) {

    mode = data.mode;

    pendingMode = null;

    renderMode();

    $("modeFeedback").textContent =
      "Mode dikonfirmasi ESP32";

  }

  // Memperbarui status pompa.
  actualPumps = {

    a: !!data.pompaA,

    b: !!data.pompaB,

    circ: !!data.sirkulasi,

    mix: !!data.mixer

  };

  [

    ["pumpA", "aStatus", actualPumps.a],
    ["pumpB", "bStatus", actualPumps.b],
    ["pumpCirc", "cStatus", actualPumps.circ],
    ["pumpMix", "mStatus", actualPumps.mix]

  ].forEach(([input, label, on]) => {

    $(input).checked = on;

    $(label).textContent =
      on ? "ON" : "OFF";

    $(label).classList.toggle(
      "on",
      on
    );

  });

  // Status jadwal sirkulasi.
  $("scheduleState").textContent =

    data.mode === "manual" && data.scheduleEnabled

      ? "Jadwal tersimpan · jeda pada Manual"

      : data.scheduleEnabled

        ? "Jadwal aktif"

        : "Jadwal nonaktif";

  // Konfirmasi kontrol pompa.
  if (pendingPump) {

    const key = pendingPump.key;

    if (
      actualPumps[key] === pendingPump.expected
    ) {

      pendingPump = null;

      toast("Status pompa diperbarui");

    }

  }

}

// ==========================================================
// 11. MENAMPILKAN KONFIGURASI
// ==========================================================

function loadConfig(data) {

  config = {

    ...config,

    ...data

  };

  // Target PPM.
  $("target").value = config.targetPpm;

  $("targetView").textContent =
    config.targetPpm;

  // Nutrisi.
  $("doseASec").value =
    config.doseASeconds;

  $("doseBSec").value =
    config.doseBSeconds;

  // Mixer dan jeda.
  $("mixBefore").value =
    config.mixBeforeSeconds;

  $("mixAfterA").value =
    config.mixAfterASeconds;

  $("gapAB").value =
    config.gapABSeconds;

  $("mixAfterB").value =
    config.mixAfterBSeconds;

  // Stabilisasi.
  $("stabilizeMin").value =
    config.stabilizeMinutes;

  // Sirkulasi.
  $("circOn").value =
    config.circOnMinutes;

  $("circOff").value =
    config.circOffMinutes;

  $("scheduleState").textContent =
    config.scheduleEnabled
      ? "Jadwal aktif"
      : "Jadwal nonaktif";

  $("toggleSchedule").textContent =
    config.scheduleEnabled
      ? "Matikan Jadwal Auto"
      : "Aktifkan Jadwal Auto";

  // Perbarui garis Target PPM pada grafik jika grafik sudah digambar.
  if (chart) {
    draw(lastHistoryRows);
  }

}

// ==========================================================
// 12. PENYIMPANAN KONFIGURASI FIREBASE
// ==========================================================

async function saveConfigToFirebase(changes) {

  if (!db) {

    toast("Firebase belum terhubung");

    return;

  }

  // Menggabungkan nilai lama dan nilai baru.
  const next = {

    targetPpm:
      Number(changes.targetPpm ?? config.targetPpm),

    doseASeconds:
      Number(changes.doseASeconds ?? config.doseASeconds),

    doseBSeconds:
      Number(changes.doseBSeconds ?? config.doseBSeconds),

    mixBeforeSeconds:
      Number(changes.mixBeforeSeconds ?? config.mixBeforeSeconds),

    mixAfterASeconds:
      Number(changes.mixAfterASeconds ?? config.mixAfterASeconds),

    gapABSeconds:
      Number(changes.gapABSeconds ?? config.gapABSeconds),

    mixAfterBSeconds:
      Number(changes.mixAfterBSeconds ?? config.mixAfterBSeconds),

    stabilizeMinutes:
      Number(changes.stabilizeMinutes ?? config.stabilizeMinutes),

    circOnMinutes:
      Number(changes.circOnMinutes ?? config.circOnMinutes),

    circOffMinutes:
      Number(changes.circOffMinutes ?? config.circOffMinutes),

    scheduleEnabled:
      Boolean(changes.scheduleEnabled ?? config.scheduleEnabled)

  };

  try {

    // Simpan seluruh konfigurasi secara permanen.
    await db.ref("hidroponik/config").set(next);

    // Perbarui tampilan website.
    config = {

      ...config,

      ...next

    };

    loadConfig(config);

    // Setelah Firebase berhasil menyimpan,
    // kirim perubahan ke ESP32 melalui MQTT.
    // Tidak menggunakan retained agar konfigurasi lama
    // dari broker tidak menimpa data Firebase.

    if (mqttClient?.connected) {

      publish(
        topics().config,
        next,
        false
      );

      toast("Konfigurasi berhasil disimpan");

    }

    else {

      toast(
        "Konfigurasi tersimpan. Menunggu koneksi MQTT"
      );

    }

  }

  catch (error) {

    console.error(
      "Gagal menyimpan konfigurasi:",
      error
    );

    toast(
      "Gagal menyimpan konfigurasi Firebase"
    );

  }

}

// Fungsi utama penyimpanan pengaturan.
function sendConfig(changes) {

  saveConfigToFirebase(changes);

}

// ==========================================================
// 13. KONTROL MODE AUTO DAN MANUAL
// ==========================================================

function requestMode(next) {

  if (next === mode || pendingMode) return;

  pendingMode = next;

  $("modeFeedback").textContent =
    "Mengubah mode...";

  $("autoBtn").disabled = true;

  $("manualBtn").disabled = true;

  if (
    command(
      "setMode",
      {
        mode: next
      }
    )
  ) {

    // Jika ESP32 tidak memberikan konfirmasi.
    setTimeout(() => {

      if (pendingMode) {

        pendingMode = null;

        $("modeFeedback").textContent =
          "Belum ada konfirmasi ESP32";

        toast(
          "Mode belum dikonfirmasi"
        );

        $("autoBtn").disabled = false;

        $("manualBtn").disabled = false;

      }

    }, 5000);

  }

}

// ==========================================================
// 14. KONTROL POMPA MANUAL
// ==========================================================

function setPump(pump, on) {

  if (mode !== "manual") {

    toast(
      "Kontrol pompa hanya tersedia di Manual"
    );

    return;

  }

  if (pendingPump) {

    toast(
      "Tunggu status pompa sebelumnya"
    );

    return;

  }

  pendingPump = {

    key: pump,

    expected: on

  };

  if (
    !command(
      "setPump",
      {
        pump,
        on
      }
    )
  ) {

    pendingPump = null;

    return;

  }

  toast(
    "Perintah dikirim. Menunggu konfirmasi ESP32"
  );

  setTimeout(() => {

    if (pendingPump) {

      pendingPump = null;

      toast(
        "Belum ada konfirmasi dari ESP32"
      );

    }

  }, 5000);

}

// ==========================================================
// 15. EVENT TOMBOL MODE DAN POMPA
// ==========================================================

$("autoBtn").onclick = () => {

  requestMode("auto");

};

$("manualBtn").onclick = () => {

  requestMode("manual");

};

// Tombol pompa.
[

  ["pumpA", "a"],

  ["pumpB", "b"],

  ["pumpCirc", "circ"],

  ["pumpMix", "mix"]

].forEach(([id, key]) => {

  $(id).addEventListener(
    "change",
    event => {

      setPump(
        key,
        event.target.checked
      );

    }
  );

});

// ==========================================================
// 16. MENYIMPAN PENGATURAN NUTRISI
// ==========================================================

$("saveNutrients").onclick = () => {

  const v = {

    targetPpm: +$("target").value,

    doseASeconds: +$("doseASec").value,

    doseBSeconds: +$("doseBSec").value,

    mixBeforeSeconds: +$("mixBefore").value,

    mixAfterASeconds: +$("mixAfterA").value,

    gapABSeconds: +$("gapAB").value,

    mixAfterBSeconds: +$("mixAfterB").value,

    stabilizeMinutes: +$("stabilizeMin").value

  };

  // Validasi target PPM.
  if (
    v.targetPpm < 100 ||
    v.targetPpm > 2500
  ) {

    toast("Target PPM harus 100–2500");

    return;

  }

  // Validasi durasi pompa A dan B.
  if (
    v.doseASeconds < 1 ||
    v.doseASeconds > 120 ||
    v.doseBSeconds < 1 ||
    v.doseBSeconds > 120
  ) {

    toast("Durasi nutrisi harus 1–120 detik");

    return;

  }

  // Validasi mixer.
  if (
    v.mixBeforeSeconds < 0 ||
    v.mixBeforeSeconds > 600 ||
    v.mixAfterASeconds < 0 ||
    v.mixAfterASeconds > 600 ||
    v.gapABSeconds < 0 ||
    v.gapABSeconds > 1800 ||
    v.mixAfterBSeconds < 0 ||
    v.mixAfterBSeconds > 900
  ) {

    toast("Periksa durasi mixer dan jeda");

    return;

  }

  // Validasi stabilisasi.
  if (
    v.stabilizeMinutes < 1 ||
    v.stabilizeMinutes > 180
  ) {

    toast("Stabilisasi harus 1–180 menit");

    return;

  }

  sendConfig(v);

};

// ==========================================================
// 17. MENYIMPAN JADWAL SIRKULASI
// ==========================================================

$("saveSchedule").onclick = () => {

  const on = +$("circOn").value;

  const off = +$("circOff").value;

  if (
    on < 1 ||
    on > 600 ||
    off < 1 ||
    off > 600
  ) {

    toast(
      "Durasi sirkulasi harus 1–600 menit"
    );

    return;

  }

  sendConfig({

    circOnMinutes: on,

    circOffMinutes: off

  });

};

// ==========================================================
// 18. MENGAKTIFKAN / MENONAKTIFKAN JADWAL
// ==========================================================

$("toggleSchedule").onclick = () => {

  if (mode !== "auto") {

    toast(
      "Aktifkan Auto terlebih dahulu"
    );

    return;

  }

  sendConfig({

    scheduleEnabled:
      !config.scheduleEnabled

  });

};

// ==========================================================
// 19. INISIALISASI FIREBASE
// ==========================================================

function firebaseInit() {

  if (
    !FIREBASE_CONFIG.databaseURL ||
    FIREBASE_CONFIG.databaseURL.includes("ISI_")
  ) {

    $("historyCount").textContent =
      "Konfigurasi Firebase belum diisi";

    return;

  }

  try {

    // Menggunakan URL dari konfigurasi Firebase.
    if (!firebase.apps.length) {

      firebase.initializeApp(FIREBASE_CONFIG);

    }

    db = firebase.database();

    // Memuat riwayat PPM.
    loadHistory();

    // Memperbarui grafik setiap 5 menit.
    setInterval(
      loadHistory,
      300000
    );

    // Mendengarkan riwayat aktivitas (100 catatan terbaru).
    db.ref("hidroponik/riwayatAktivitas")
      .orderByChild("timestamp")
      .limitToLast(100)
      .on(
        "value",
        snapshot => {
          const rows = [];
          snapshot.forEach(child => {
            const val = child.val();
            if (val && Number.isFinite(Number(val.timestamp))) {
              rows.push(val);
            }
          });
          rows.sort((a, b) => Number(b.timestamp) - Number(a.timestamp));
          activityRows = rows;
          renderActivityTable();
        },
        error => {
          console.error("Activity Firebase:", error);
          if ($("activityCount")) {
            $("activityCount").textContent = "Gagal membaca Firebase";
          }
        }
      );

    // ======================================================
    // LISTENER KONFIGURASI PERMANEN
    // ======================================================

    firebaseConfigListener =
      db.ref("hidroponik/config");

    firebaseConfigListener.on(

      "value",

      snapshot => {

        const saved = snapshot.val();

        // Jika belum ada konfigurasi.
        if (!saved) {

          toast(
            "Belum ada konfigurasi tersimpan. Simpan pengaturan pertama."
          );

          return;

        }

        // Perbarui tampilan website.
        config = {

          ...config,

          ...saved

        };

        loadConfig(config);

        // Kirim konfigurasi Firebase ke ESP32
        // jika MQTT sudah terhubung.
        if (mqttClient?.connected) {

          publish(
            topics().config,
            saved,
            false
          );

        }

        console.log(
          "Konfigurasi Firebase berhasil dimuat",
          saved
        );

      },

      error => {

        console.error(
          "Firebase configuration listener:",
          error
        );

        toast(
          "Gagal membaca konfigurasi Firebase"
        );

      }

    );

  }

  catch (error) {

    console.error(
      "Firebase initialization error:",
      error
    );

    $("historyCount").textContent =
      "Firebase belum siap";

  }

}

// ==========================================================
// 20. MEMBACA RIWAYAT SENSOR FIREBASE
// ==========================================================

async function loadHistory() {

  if (!db) return;

  try {

    // Mengambil data 24 jam terakhir.
    const cutoff =
      Math.floor(Date.now() / 1000) - 86400;

    const snapshot = await db

      .ref("hidroponik/riwayatSensor")

      .orderByChild("timestamp")

      .startAt(cutoff)

      .once("value");

    const rows = [];

    snapshot.forEach(child => {

      const data = child.val();

      if (
        data &&
        Number.isFinite(Number(data.ppm)) &&
        Number(data.timestamp) >= cutoff
      ) {

        rows.push({

          ppm: Number(data.ppm),

          timestamp: Number(data.timestamp)

        });

      }

    });

    rows.sort(
      (a, b) => a.timestamp - b.timestamp
    );

    draw(rows);

  }

  catch (error) {

    $("historyCount").textContent =
      "Tidak dapat membaca Firebase";

    console.error(
      "History Firebase:",
      error
    );

  }

}

// ==========================================================
// 21. GRAFIK PPM 24 JAM - INTERVAL 30 MENIT
// ==========================================================

let chartHasScrolled = false;
let lastHistoryRows = [];

function draw(rows) {

  lastHistoryRows = rows;

  const now =
    Math.floor(Date.now() / 1000);

  // Bulatkan akhir ke batas 30 menit berikutnya agar label rapi (:00 / :30).
  const end =
    Math.floor(now / 1800) * 1800 + 1800;

  const start =
    end - 86400;

  // 48 interval x 30 menit.
  const bins = 48;

  const values = Array.from(
    { length: bins },

    () => ({
      sum: 0,
      n: 0
    })

  );

  // Mengelompokkan data ke interval 30 menit.
  rows.forEach(data => {

    const i = Math.floor(
      (data.timestamp - start) / 1800
    );

    if (i >= 0 && i < bins) {

      values[i].sum += data.ppm;

      values[i].n++;

    }

  });

  // Label waktu grafik (awal tiap interval 30 menit).
  const labels = values.map(
    (_, i) => {

      const ts =
        (start + i * 1800) * 1000;

      return new Date(ts).toLocaleTimeString(
        "id-ID",
        {
          hour: "2-digit",
          minute: "2-digit"
        }
      );

    }
  );

  // Menghitung rata-rata setiap interval.
  const data = values.map(
    value => {

      return value.n
        ? Math.round(value.sum / value.n)
        : null;

    }
  );

  const target =
    Number(config.targetPpm) || 800;

  const targetSeries =
    Array(bins).fill(target);

  const validValues =
    data.filter(x => x !== null);

  let yMin = 0;
  let yMax = Math.max(1000, Math.ceil((target + 200) / 100) * 100);

  if (validValues.length > 0) {

    const minVal = Math.min(...validValues, target);
    const maxVal = Math.max(...validValues, target);
    const pad = Math.max(50, Math.round((maxVal - minVal) * 0.2));

    yMin = Math.max(0, Math.floor((minVal - pad) / 50) * 50);
    yMax = Math.ceil((maxVal + pad) / 50) * 50;

  }

  if (chart) {

    chart.destroy();

  }

  chart = new Chart(

    $("ppmChart"),

    {

      type: "line",

      data: {

        labels,

        datasets: [

          {

            data,

            label: "Rata-rata PPM",

            spanGaps: false,

            borderColor: "#238454",

            backgroundColor:
              "rgba(35,132,84,.10)",

            fill: true,

            tension: 0.25,

            pointRadius: 3,

            pointHoverRadius: 5,

            borderWidth: 2

          },

          {

            data: targetSeries,

            label: "Target PPM",

            borderColor: "rgba(25, 51, 40, 0.45)",

            borderDash: [6, 5],

            borderWidth: 1.5,

            pointRadius: 0,

            pointHoverRadius: 0,

            fill: false

          }

        ]

      },

      options: {

        responsive: true,

        maintainAspectRatio: false,

        interaction: {

          mode: "index",

          intersect: false

        },

        plugins: {

          legend: {

            display: true,

            position: "top",

            align: "end",

            labels: {

              boxWidth: 14,

              boxHeight: 2,

              color: "#52665a",

              font: {
                size: 11
              }

            }

          },

          tooltip: {

            callbacks: {

              label: context => {

                if (context.datasetIndex === 1) {
                  return `Target: ${context.raw} ppm`;
                }

                return context.raw === null
                  ? "Rata-rata: Tidak ada data"
                  : `Rata-rata: ${context.raw} ppm`;

              }

            }

          }

        },

        scales: {

          x: {

            grid: {
              display: false
            },

            ticks: {
              autoSkip: false,
              maxRotation: 0,
              minRotation: 0,
              color: "#718178",
              font: {
                size: 11
              }
            }

          },

          y: {

            min: yMin,

            max: yMax,

            grid: {
              color: "rgba(25, 51, 40, 0.06)"
            },

            ticks: {
              color: "#718178",
              callback: value => `${value} ppm`
            }

          }

        }

      }

    }

  );

  // Arahkan scroll ke jam terbaru saat pertama kali grafik digambar.
  if (!chartHasScrolled) {

    const scroller = $("chartScroll");

    if (scroller) {
      scroller.scrollLeft = scroller.scrollWidth;
      chartHasScrolled = true;
    }

  }

  $("historyCount").textContent =

    `${rows.length} catatan · ` +

    `${validValues.length}/48 interval terisi`;

}

// ==========================================================
// 21B. MENU & TABEL RIWAYAT AKTIVITAS
// ==========================================================

let activityRows = [];
let activityFilter = "all";

function escapeHtml(text) {
  return String(text ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function formatPumpPills(row) {
  const active = [];
  if (row.pompaA) active.push("Pompa A");
  if (row.pompaB) active.push("Pompa B");
  if (row.mixer) active.push("Mixer");
  if (row.sirkulasi) active.push("Sirkulasi");

  if (!active.length) {
    return '<span class="pump-pill off">Semua OFF</span>';
  }

  return active
    .map(name => `<span class="pump-pill">${name}</span>`)
    .join("");
}

function renderActivityTable() {
  const tbody = $("activityTableBody");
  const countEl = $("activityCount");
  if (!tbody || !countEl) return;

  const filtered = activityRows.filter(row => {
    if (activityFilter === "all") return true;
    return row.mode === activityFilter;
  });

  countEl.textContent = `${filtered.length} aktivitas`;

  if (!filtered.length) {
    tbody.innerHTML =
      '<tr><td colspan="5" class="activity-empty">Belum ada riwayat aktivitas.</td></tr>';
    return;
  }

  tbody.innerHTML = filtered
    .map(row => {
      const tsMs = Number(row.timestamp) * 1000;
      const timeText = Number.isFinite(tsMs)
        ? new Date(tsMs).toLocaleString("id-ID", {
            day: "2-digit",
            month: "short",
            hour: "2-digit",
            minute: "2-digit",
            second: "2-digit"
          })
        : "—";

      const isAuto = row.mode === "auto";
      const modeBadge = `<span class="mode-badge ${isAuto ? "auto" : "manual"}">${isAuto ? "Otomatis" : "Manual"}</span>`;

      const ppmText =
        row.sensorValid === false || !Number.isFinite(Number(row.ppm))
          ? "—"
          : `${Math.round(Number(row.ppm))} ppm`;

      return `
        <tr>
          <td class="activity-time">${escapeHtml(timeText)}</td>
          <td>${modeBadge}</td>
          <td>${escapeHtml(row.aktivitas || "—")}</td>
          <td><div class="pump-pills">${formatPumpPills(row)}</div></td>
          <td class="activity-ppm">${escapeHtml(ppmText)}</td>
        </tr>
      `;
    })
    .join("");
}

function switchView(view) {
  const isHistory = view === "history";
  $("viewDashboard")?.classList.toggle("hidden", isHistory);
  $("viewHistory")?.classList.toggle("hidden", !isHistory);

  $("tabDashboard")?.classList.toggle("active", !isHistory);
  $("tabHistory")?.classList.toggle("active", isHistory);

  $("tabDashboard")?.setAttribute("aria-pressed", String(!isHistory));
  $("tabHistory")?.setAttribute("aria-pressed", String(isHistory));

  if (!isHistory && chart) {
    chart.resize();
  }
}

$("tabDashboard")?.addEventListener("click", () => switchView("dashboard"));
$("tabHistory")?.addEventListener("click", () => switchView("history"));

document.querySelectorAll(".filter-pill").forEach(btn => {
  btn.addEventListener("click", () => {
    activityFilter = btn.dataset.filter || "all";
    document.querySelectorAll(".filter-pill").forEach(el => {
      el.classList.toggle("active", el === btn);
    });
    renderActivityTable();
  });
});

// ==========================================================
// 22. TOMBOL KONEKSI ULANG MQTT
// ==========================================================

$("reconnect").onclick = () => {

  connect();

};

// ==========================================================
// 23. PENGATURAN AWAL WEBSITE
// ==========================================================

$("deviceId").value = deviceId;

// Hapus override Database URL lama dari versi sebelumnya.
localStorage.removeItem("solutaDbUrl");

// ==========================================================
// 24. MENJALANKAN SISTEM
// ==========================================================

// Hubungkan MQTT.
connect();

// Inisialisasi Firebase.
firebaseInit();

// Memeriksa apakah telemetri berhenti diperbarui.
setInterval(() => {

  if (
    lastTelemetryAt &&
    Date.now() - lastTelemetryAt > 6000
  ) {

    $("sensorInfo").textContent =
      "Telemetri belum diperbarui";

  }

}, 1000);

// ==========================================================
//                 AKHIR APP.JS SOLUTA
// ==========================================================
