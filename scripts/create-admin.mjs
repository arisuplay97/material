#!/usr/bin/env node
/**
 * Membuat (atau mereset) akun admin pertama.
 * Jalankan dari root project:  node scripts/create-admin.mjs
 * Kata sandi diketik langsung di terminal dan hanya disimpan sebagai hash.
 */
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { randomBytes, scryptSync } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { neon } from '@neondatabase/serverless';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const envPath = path.join(root, '.env');

function loadEnv() {
  if (!fs.existsSync(envPath)) return;
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^['"]|['"]$/g, '');
  }
}

function ask(question, { hidden = false } = {}) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
  return new Promise((resolve) => {
    rl.question(question, (answer) => {
      rl.close();
      if (hidden) process.stdout.write('\n');
      resolve(answer.trim());
    });
    // Setelah prompt tercetak, ketikan kata sandi tidak ditampilkan.
    if (hidden) rl._writeToOutput = () => {};
  });
}

loadEnv();
if (!process.env.DATABASE_URL) {
  console.error('DATABASE_URL tidak ditemukan di .env');
  process.exit(1);
}

if (!process.env.SESSION_SECRET || process.env.SESSION_SECRET.length < 32) {
  fs.appendFileSync(envPath, `\nSESSION_SECRET=${randomBytes(48).toString('base64url')}\n`);
  console.log('SESSION_SECRET baru ditambahkan ke .env (untuk menjalankan di komputer ini).');
  console.log('Di Vercel, tambahkan juga env SESSION_SECRET berisi teks acak minimal 32 karakter.\n');
}

const name = await ask('Nama admin        : ');
const username = (await ask('Username admin    : ')).toLowerCase();
const password = await ask('Kata sandi (min. 8 karakter): ', { hidden: true });
const confirm = await ask('Ulangi kata sandi : ', { hidden: true });

if (!name || !/^[a-z0-9][a-z0-9._-]{2,31}$/.test(username)) {
  console.error('Nama kosong, atau username bukan 3-32 karakter (huruf kecil, angka, titik, strip, garis bawah).');
  process.exit(1);
}
if (password.length < 8 || password !== confirm) {
  console.error('Kata sandi kurang dari 8 karakter atau tidak sama.');
  process.exit(1);
}

const salt = randomBytes(16);
const hash = `scrypt$${salt.toString('hex')}$${scryptSync(password, salt, 64).toString('hex')}`;

const sql = neon(process.env.DATABASE_URL);
await sql.query(`
  CREATE TABLE IF NOT EXISTS app_users (
    id SERIAL PRIMARY KEY,
    username VARCHAR(32) UNIQUE NOT NULL,
    name VARCHAR(120) NOT NULL,
    password_hash TEXT NOT NULL,
    is_admin BOOLEAN NOT NULL DEFAULT FALSE,
    modules TEXT NOT NULL DEFAULT '',
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    session_version INT NOT NULL DEFAULT 1,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
  )
`);
await sql.query(
  `INSERT INTO app_users (name, username, password_hash, is_admin)
   VALUES ($1, $2, $3, TRUE)
   ON CONFLICT (username) DO UPDATE SET
     name = EXCLUDED.name,
     password_hash = EXCLUDED.password_hash,
     is_admin = TRUE,
     is_active = TRUE,
     session_version = app_users.session_version + 1`,
  [name, username, hash],
);
console.log(`Akun admin ${username} siap dipakai.`);
