'use strict';

// Unit test for the TCP ping module.
//   node tests/test-ping.js

const net = require('net');
const { tcpPing, pingProfiles } = require('../src/ping');

let failures = 0;
function assert(cond, label) {
  if (cond) console.log(`PASS: ${label}`);
  else { failures += 1; console.error(`FAIL: ${label}`); }
}

async function main() {
  // open local listener -> fast positive ping
  const server = net.createServer(() => {});
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;

  const ms = await tcpPing('127.0.0.1', port);
  assert(typeof ms === 'number' && ms >= 0 && ms < 500, `open port returns ms (${ms})`);

  const ms2 = await tcpPing('127.0.0.1', port, 3000);
  assert(ms2 != null, 'second ping stable');

  // closed port on loopback -> fast refusal treated as failure
  const closed = await tcpPing('127.0.0.1', 1);
  assert(closed === null, `closed port returns null (${closed})`);

  // unreachable host -> null within timeout
  const t0 = Date.now();
  const bad = await tcpPing('203.0.113.1', 9, 1500);
  const dt = Date.now() - t0;
  assert(bad === null, 'unreachable host returns null');
  assert(dt < 4000, `timeout respected (${dt}ms)`);

  // concurrency helper fires a result per profile
  const profiles = [
    { id: 'a', server: '127.0.0.1', server_port: port },
    { id: 'b', server: '127.0.0.1', server_port: port },
    { id: 'c', server: '127.0.0.1', server_port: 1 }
  ];
  const results = [];
  await pingProfiles(profiles, (p) => tcpPing(p.server, p.server_port), (p, m) => results.push([p.id, m]));
  assert(results.length === 3, `one result per profile (${results.length})`);
  const byId = Object.fromEntries(results);
  assert(byId.a != null && byId.b != null && byId.c === null, 'concurrent results correct');

  server.close();
  console.log(failures === 0 ? 'PING TESTS PASSED' : `${failures} PING TEST(S) FAILED`);
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((e) => { console.error('ping test crashed:', e.message); process.exit(1); });
