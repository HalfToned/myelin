'use strict';
// The app's name lives in brand.json. Change it there with: npm run rename -- "New Name"
const brand = require('../brand.json');

// Environment variables carry the id, e.g. MYELIN_DATA.
const ENV = brand.id.toUpperCase().replace(/[^A-Z0-9]+/g, '_');
const envName = (k) => ENV + '_' + k;
const env = (k) => process.env[envName(k)];

module.exports = { name: brand.name, id: brand.id, appId: brand.appId, website: brand.website || '', developer: brand.developer || brand.name, support: brand.support || '', relayUrl: brand.relayUrl || '', envName, env };
