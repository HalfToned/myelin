#!/usr/bin/env node
'use strict';
// Uploads this version's downloads from dist/ to the Cloudflare R2 bucket behind downloadBase.
//   npm run upload            (run `npx wrangler login` once first)
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const { name, bucket = 'myelin-downloads' } = require('../brand.json');
const v = require('../package.json').version;
const files = [`${name}-${v}.dmg`, `${name}-${v}-Setup.exe`, `${name}-${v}-x86_64.AppImage`, `${name}-${v}-arm64.AppImage`];
for (const f of files) {
  const p = path.join(__dirname, '..', 'dist', f);
  if (!fs.existsSync(p)) { console.log('missing, skipped: ' + f); continue; }
  console.log('uploading ' + f + ' (' + Math.round(fs.statSync(p).size / 1e6) + ' MB)');
  execFileSync('npx', ['--yes', 'wrangler', 'r2', 'object', 'put', `${bucket}/${f}`, '--file', p, '--remote'], { stdio: 'inherit' });
}
