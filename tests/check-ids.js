'use strict';
// one-shot: duplicate id check for the renderer html
const fs = require('fs');
const html = fs.readFileSync('renderer/index.html', 'utf8');
const ids = [...html.matchAll(/id="([^"]+)"/g)].map((m) => m[1]);
const dup = ids.filter((v, i) => ids.indexOf(v) !== i);
console.log(dup.length ? 'DUPLICATE IDS: ' + [...new Set(dup)].join(', ') : `no duplicate ids (${ids.length} total)`);
