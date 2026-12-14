'use strict';
/*
 * Licence keys, checked on the computer with no server.
 *
 * A key is the buyer's name, signed with a private key that only the seller has
 * (tools/license.js makes the key pair and issues keys). The app holds only the
 * public half, in brand.json, so it can check a key but never make one.
 *
 * Until brand.json has a public key, there is no licence check: the app is free.
 * With one, the app is a free trial for `trialDays` days (14 by default), and after
 * that Claude and Codex can no longer read notes through it until a key is entered.
 * The brain itself keeps working.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const brand = require('../brand.json');

const PREFIX = brand.id.toUpperCase() + '-';
const SPKI = Buffer.from('302a300506032b6570032100', 'hex'); // the fixed header of an Ed25519 public key
const DAY = 86400000;
const b64u = (b) => Buffer.from(b).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64u = (s) => Buffer.from(String(s).replace(/-/g, '+').replace(/_/g, '/'), 'base64');

const publicKey = (raw = brand.licenseKey) => (raw ? crypto.createPublicKey({ key: Buffer.concat([SPKI, unb64u(raw)]), format: 'der', type: 'spki' }) : null);
const clean = (key) => String(key || '').replace(/\s+/g, '');

function verify(key, raw) {
  const pub = publicKey(raw);
  const k = clean(key);
  if (!pub || k.slice(0, PREFIX.length).toUpperCase() !== PREFIX) return null;
  const [p, s] = k.slice(PREFIX.length).split('.');
  if (!p || !s) return null;
  // Only the exact spelling: base64 has spare bits, so other spellings could decode the same.
  if (b64u(unb64u(p)) !== p || b64u(unb64u(s)) !== s) return null;
  try {
    const payload = unb64u(p);
    if (!crypto.verify(null, payload, pub, unb64u(s))) return null;
    const j = JSON.parse(payload.toString('utf8'));
    return { name: String(j.n || ''), issued: j.d || null };
  } catch (e) { return null; }
}

function issue(privateKeyPem, name) {
  const payload = Buffer.from(JSON.stringify({ n: String(name), d: new Date().toISOString().slice(0, 10) }));
  return PREFIX + b64u(payload) + '.' + b64u(crypto.sign(null, payload, crypto.createPrivateKey(privateKeyPem)));
}

const file = (dataDir) => path.join(dataDir, 'license.json');
const read = (dataDir) => { try { return JSON.parse(fs.readFileSync(file(dataDir), 'utf8')); } catch (e) { return {}; } };
const write = (dataDir, j) => fs.writeFileSync(file(dataDir), JSON.stringify(j, null, 2));

// The app passes start: true, which records the first day of the trial.
function status(dataDir, { start } = {}) {
  if (!brand.licenseKey) return { required: false, ok: true };
  const j = read(dataDir);
  if (start && !j.firstRun) { j.firstRun = Date.now(); try { write(dataDir, j); } catch (e) { /* read-only: the trial just doesn't start */ } }
  const buyUrl = brand.buyUrl || '';
  const lic = j.key && verify(j.key);
  if (lic) return { required: true, ok: true, licensed: true, name: lic.name, buyUrl };
  const days = brand.trialDays == null ? 14 : Number(brand.trialDays);
  const left = Math.max(0, Math.ceil(((j.firstRun || Date.now()) + days * DAY - Date.now()) / DAY));
  return { required: true, ok: left > 0, licensed: false, trialDays: days, daysLeft: left, buyUrl };
}

function activate(dataDir, key) {
  if (!verify(key)) return false;
  const j = read(dataDir);
  j.key = clean(key);
  write(dataDir, j);
  return true;
}

module.exports = { verify, issue, status, activate, b64u, PREFIX };
