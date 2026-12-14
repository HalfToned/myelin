#!/usr/bin/env node
'use strict';
/*
 * Licence keys for selling the app.
 *
 *   npm run license -- keygen [--out file]   Make the signing key pair, once. The private key is
 *                                            saved outside the project (default ~/.myelin/license-signing-key.pem);
 *                                            the public key goes into brand.json, which turns the trial on.
 *   npm run license -- issue "Buyer name" [--key file]   Make a licence key for one buyer.
 *   npm run license -- check KEY             Check a licence key against brand.json.
 *
 * Keep the private key safe and backed up. Anyone who has it can make keys, and if it is
 * lost, keys for the current app can no longer be made.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const license = require('../src/license');

const BRAND = path.join(__dirname, '..', 'brand.json');
const brand = JSON.parse(fs.readFileSync(BRAND, 'utf8'));
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf('--' + k); return i >= 0 ? args[i + 1] : d; };
const defaultKey = path.join(os.homedir(), '.' + brand.id, 'license-signing-key.pem');
const keyFile = (k) => path.resolve(opt(k, defaultKey).replace(/^~(?=$|\/)/, os.homedir()));

const cmd = args[0];
if (cmd === 'keygen') {
  const out = keyFile('out');
  if (fs.existsSync(out)) { console.error('There is already a signing key at ' + out + '. Delete it first if you really want a new one: keys made with the old one will stop working.'); process.exit(1); }
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, privateKey.export({ format: 'pem', type: 'pkcs8' }), { mode: 0o600 });
  brand.licenseKey = license.b64u(publicKey.export({ format: 'der', type: 'spki' }).subarray(12));
  if (brand.trialDays == null) brand.trialDays = 14;
  if (brand.buyUrl == null) brand.buyUrl = '';
  fs.writeFileSync(BRAND, JSON.stringify(brand, null, 2) + '\n');
  console.log('Private signing key saved to ' + out + ' (back it up; never share it).');
  console.log('Public key added to brand.json. Builds from now on have a ' + brand.trialDays + '-day trial.');
  console.log('Set "buyUrl" in brand.json to your checkout page so the app can link to it.');
} else if (cmd === 'issue') {
  const name = args[1];
  if (!name || name.startsWith('--')) { console.error('Usage: npm run license -- issue "Buyer name"'); process.exit(1); }
  const kf = keyFile('key');
  if (!fs.existsSync(kf)) { console.error('No signing key at ' + kf + '. Run: npm run license -- keygen'); process.exit(1); }
  const key = license.issue(fs.readFileSync(kf, 'utf8'), name);
  if (!license.verify(key, brand.licenseKey)) { console.error('That signing key does not match the public key in brand.json.'); process.exit(1); }
  console.log(key);
} else if (cmd === 'check') {
  const r = license.verify(args[1], brand.licenseKey);
  console.log(r ? 'Valid: licensed to ' + r.name + ', issued ' + r.issued : 'Not a valid key for this app.');
  process.exit(r ? 0 : 1);
} else {
  console.log(fs.readFileSync(__filename, 'utf8').split('*/')[0].replace(/^[\s\S]*?\/\*/, '').replace(/^ \* ?/gm, ''));
}
