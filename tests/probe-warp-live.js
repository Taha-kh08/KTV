'use strict';
// Live probe of Cloudflare Warp registration from this machine.
const path = require('path');
const { registerWarp } = require(path.join('D:\\code app taha\\vpn', 'src', 'warp'));

(async () => {
  try {
    const w = await registerWarp({}); // default node transport, direct
    console.log('DIRECT REGISTRATION OK:', JSON.stringify({
      v4: w.addressV4, peer: (w.peerPublicKey || '').slice(0, 8) + '…',
      endpoint: `${w.endpointHost}:${w.endpointPort}`
    }));
  } catch (e) {
    console.log('DIRECT REGISTRATION FAILED:', e.name, e.code || e.message);
  }
})();
