'use strict';

// TCP handshake ping: time to establish a direct connection to server:port.
// Works without the VPN running; measures from the local machine.

const net = require('net');

function tcpPing(host, port, timeoutMs = 3000) {
  return new Promise((resolve) => {
    const start = Date.now();
    const socket = new net.Socket();
    let settled = false;
    const finish = (ms) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      resolve(ms);
    };
    socket.setTimeout(timeoutMs);
    socket.once('connect', () => finish(Date.now() - start));
    socket.once('timeout', () => finish(null));
    socket.once('error', () => finish(null));
    try {
      socket.connect(port, host);
    } catch {
      finish(null);
    }
  });
}

// Measure every profile with bounded concurrency. onResult fires per profile.
async function pingProfiles(profiles, measure, onResult, concurrency = 4) {
  const queue = [...profiles];
  const worker = async () => {
    while (queue.length) {
      const p = queue.shift();
      const ms = await measure(p);
      onResult(p, ms);
    }
  };
  await Promise.all(
    Array.from({ length: Math.max(1, Math.min(concurrency, queue.length)) }, worker)
  );
}

module.exports = { tcpPing, pingProfiles };
