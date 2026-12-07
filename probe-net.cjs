'use strict';
// Tiny probe: does ELECTRON's own network stack reach api.github.com / github download?
const { app, net } = require('electron');

app.whenReady().then(() => {
  const urls = [
    'https://api.github.com/repos/Taha-kh08/KTV/releases/latest',
    'https://github.com/Taha-kh08/KTV/releases/download/v0.1.2/latest.yml'
  ];
  let i = 0;
  const next = () => {
    if (i >= urls.length) { console.log('PROBE_DONE'); process.exit(0); }
    const u = urls[i++];
    const req = net.request(u);
    const tm = setTimeout(() => { console.log('PROBE_TIMEOUT', u); req.destroy(); }, 12000);
    req.on('response', (res) => {
      let data = '';
      res.on('data', (c) => { data += c; });
      res.on('end', () => { clearTimeout(tm); console.log('PROBE_OK', u, '->', res.statusCode, (data.slice(0, 80).replace(/\n/g, ' '))); next(); });
    });
    req.on('error', (e) => { clearTimeout(tm); console.log('PROBE_ERR', u, e.message); next(); });
    req.end();
  };
  next();
});
