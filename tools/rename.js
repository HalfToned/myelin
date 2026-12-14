#!/usr/bin/env node
'use strict';
// Rename the app everywhere it shows: npm run rename -- "New Name"
const fs = require('fs');
const path = require('path');

const name = process.argv.slice(2).join(' ').trim();
if (!name) { console.error('Usage: npm run rename -- "New Name"'); process.exit(1); }
const id = name.toLowerCase().normalize('NFKD').replace(/[^\w\s-]/g, '').trim().replace(/[\s_]+/g, '-').replace(/-+/g, '-');
if (!id) { console.error('That name has no letters or digits to make an id from.'); process.exit(1); }
const root = path.join(__dirname, '..');
const file = (p) => path.join(root, p);

// Keep the other settings (licence key, trial, links); a changed id only changes the licence key
// prefix, so keys issued before a rename stop working: rename before the first sale.
const old = JSON.parse(fs.readFileSync(file('brand.json'), 'utf8'));
fs.writeFileSync(file('brand.json'), JSON.stringify(Object.assign(old, { name, id, appId: 'com.' + id.replace(/-/g, '') + '.app' }), null, 2) + '\n');

const pkg = JSON.parse(fs.readFileSync(file('package.json'), 'utf8'));
pkg.name = id;
pkg.productName = name;
pkg.author = name;
pkg.build.appId = 'com.' + id.replace(/-/g, '') + '.app';
fs.writeFileSync(file('package.json'), JSON.stringify(pkg, null, 2) + '\n');

const html = file('renderer/index.html');
fs.writeFileSync(html, fs.readFileSync(html, 'utf8').replace(/<title>[^<]*<\/title>/, '<title>' + name.replace(/</g, '&lt;') + '</title>'));

console.log('Renamed to "' + name + '" (id ' + id + ').');
console.log('Settings for the new name are kept in a new folder, so a fresh start the first time is expected.');
