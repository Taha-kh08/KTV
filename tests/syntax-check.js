// Syntax-check JS files passed as arguments (run with ELECTRON_RUN_AS_NODE=1).
'use strict';
const fs = require('fs');
const vm = require('vm');
let failed = false;
for (const f of process.argv.slice(2)) {
  try {
    new vm.Script(fs.readFileSync(f, 'utf8'), { filename: f });
    console.log('OK', f);
  } catch (err) {
    failed = true;
    console.error('SYNTAX FAIL', f, '-', err.message);
  }
}
process.exit(failed ? 1 : 0);
