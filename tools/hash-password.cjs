// Jalankan: node tools/hash-password.cjs "PASSWORD_ADMIN"
const crypto = require("node:crypto");
const password = process.argv[2];
if (!password || password.length < 10) {
  console.error("Gunakan password minimal 10 karakter.");
  process.exit(1);
}
const salt = crypto.randomBytes(16).toString("hex");
const hash = crypto.scryptSync(password, salt, 64).toString("hex");
console.log(`${salt}:${hash}`);
