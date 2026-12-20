'use strict';
// Unit test for the Discord RPC pipe client. Spins up a fake Discord IPC
// named-pipe server, then asserts handshake + SET_ACTIVITY framing.
//   node tests\test-rpc.js

const net = require('net');
const path = require('path');
const { DiscordRpc } = require(path.join(__dirname, '..', 'src', 'rpc'));

function frame(op, payload) {
  const data = Buffer.from(JSON.stringify(payload), 'utf8');
  const head = Buffer.alloc(8);
  head.writeInt32LE(op, 0);
  head.writeUInt32LE(data.length, 4);
  return Buffer.concat([head, data]);
}

async function main() {
  let failures = 0;
  const assert = (cond, label) => {
    if (cond) console.log(`PASS: ${label}`);
    else { failures += 1; console.error(`FAIL: ${label}`); }
  };

  const TEST_PIPE = '\\\\.\\pipe\\tahavpn-rpc-test';
  let sawHandshake = null;
  let sawActivity = null;
  let connectionCount = 0;
  let server = null;

  const handle = (socket) => {
    connectionCount += 1;
    socket.on('data', (chunk) => {
      // parse every frame in the chunk
      let buf = chunk;
      for (;;) {
        if (buf.length < 8) return;
        const op = buf.readInt32LE(0);
        const len = buf.readUInt32LE(4);
        if (buf.length < 8 + len) return;
        const payload = JSON.parse(buf.slice(8, 8 + len).toString('utf8'));
        buf = buf.slice(8 + len);
        if (op === 0) {
          sawHandshake = payload;
          socket.write(frame(1, { cmd: 'DISPATCH', evt: 'READY', data: { user: { username: 'fake' } }, nonce: 'n0' }));
        } else if (op === 1 && payload.cmd === 'SET_ACTIVITY') {
          sawActivity = payload;
        }
      }
    });
  };

  // dedicated test pipe so a real running Discord (which owns discord-ipc-0)
  // cannot shadow the assertions
  server = net.createServer(handle);
  try {
    await new Promise((resolve, reject) => server.once('error', reject).once('listening', resolve).listen(TEST_PIPE));
  } catch (e) {
    console.error('cannot bind test pipe:', e.message);
    process.exit(1);
  }
  assert(true, 'fake discord test pipe bound');

  const rpc = new DiscordRpc('1234567890123456789', { pipes: TEST_PIPE });
  rpc.setActivity({ details: 'متصل', state: 'سرور: Demo', startTimestamp: Date.now() });

  // wait for handshake + activity
  for (let i = 0; i < 50 && !(sawHandshake && sawActivity); i++) {
    await new Promise((r) => setTimeout(r, 100));
  }
  assert(sawHandshake && sawHandshake.client_id === '1234567890123456789' && sawHandshake.v === 1, 'handshake frame carries client id');
  assert(sawActivity && sawActivity.cmd === 'SET_ACTIVITY' && sawActivity.args.activity.details === 'متصل', 'SET_ACTIVITY frame carries presence');
  assert(sawActivity && sawActivity.args.activity.state === 'سرور: Demo', 'SET_ACTIVITY carries server state');

  // live update while connected
  sawActivity = null;
  rpc.setActivity({ details: 'قطع', state: '' });
  for (let i = 0; i < 30 && !sawActivity; i++) {
    await new Promise((r) => setTimeout(r, 100));
  }
  assert(sawActivity && sawActivity.args.activity.details === 'قطع', 'presence update reaches the pipe');

  rpc.disconnect();
  server.close();

  console.log(failures === 0 ? 'RPC TESTS PASSED' : `${failures} RPC FAILURE(S)`);
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((e) => { console.error('rpc test crashed:', e.message); process.exit(1); });
