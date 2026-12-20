'use strict';

// Headless per-link test: start one core, push five HTTP probes through its
// local proxy, record failures and the median latency, stop the core.

const { spawn } = require('child_process');
const fs = require('fs');
const http = require('http');
const net = require('net');
const path = require('path');
const { coreFor } = require('./modes');
const { outboundFromProfile } = require('./configgen');
const { buildXrayProbeConfig } = require('./xray');
const { tcpOpen } = require('./xraycore');

const PROBE_URL = 'http://connectivitycheck.gstatic.com/generate_204';

function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

function measureOnce(port, timeoutMs = 3000) {
  return new Promise((resolve) => {
    const started = Date.now();
    const req = http.get(
      { host: '127.0.0.1', port, path: PROBE_URL, timeout: timeoutMs, headers: { Host: new URL(PROBE_URL).host } },
      (res) => {
        res.resume();
        resolve(Date.now() - started);
      }
    );
    req.on('timeout', () => {
      req.destroy();
      resolve(null);
    });
    req.on('error', () => resolve(null));
  });
}

function median(values) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor((sorted.length - 1) / 2)];
}

function probeConfig(profile, port, workDir) {
  if (coreFor(profile) === 'xray') return buildXrayProbeConfig(profile, port, workDir);
  return {
    log: { level: 'error' },
    inbounds: [{ type: 'mixed', tag: 'probe-in', listen: '127.0.0.1', listen_port: port }],
    outbounds: [outboundFromProfile(profile, 'proxy')],
    route: { final: 'proxy' }
  };
}

async function sampleProfile(profile, options) {
  const workDir = options.workDir;
  const core = coreFor(profile);
  const exe = core === 'xray' ? options.xrayBin : options.singboxBin;
  const port = await freePort();
  const config = probeConfig(profile, port, workDir);
  fs.mkdirSync(workDir, { recursive: true });
  const configPath = path.join(workDir, `probe-${profile.id}-${Date.now()}.json`);
  fs.writeFileSync(configPath, JSON.stringify(config, null, 2), 'utf8');

  const child = spawn(exe, ['run', '-c', configPath, '-D', workDir], {
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe']
  });
  // without an 'error' listener a missing/unlaunchable core binary would throw
  // an unhandled 'error' event and take the whole main process down
  let exited = false;
  let spawnFailed = false;
  const markExited = () => { exited = true; };
  child.once('exit', markExited);
  child.once('error', () => { spawnFailed = true; markExited(); });
  if (child.stdout) child.stdout.resume();
  if (child.stderr) child.stderr.resume();
  const stop = async () => {
    if (!exited && child.pid != null) {
      try {
        spawn('taskkill', ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
      } catch { /* already gone */ }
      await new Promise((resolve) => {
        if (exited) return resolve();
        const timer = setTimeout(resolve, 2000);
        child.once('exit', () => {
          clearTimeout(timer);
          resolve();
        });
        if (exited) {
          clearTimeout(timer);
          resolve();
        }
      });
    }
    try { fs.unlinkSync(configPath); } catch { /* best effort */ }
  };

  const started = Date.now();
  let ready = false;
  while (!spawnFailed && Date.now() - started < 5000) {
    if (await tcpOpen(port)) { ready = true; break; }
    if (exited) break;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }

  let losses = 0;
  const successes = [];
  if (ready) {
    for (let i = 0; i < 5; i++) {
      const ms = await measureOnce(port);
      if (ms == null) {
        losses += 1;
        if (losses >= 2) break;
      } else {
        successes.push(ms);
      }
    }
  } else {
    losses = 5;
  }
  await stop();
  return { profileId: profile.id, loss: losses, medianMs: median(successes) };
}

async function sampleAll(profiles, options) {
  const out = [];
  for (const profile of profiles) {
    out.push(await sampleProfile(profile, options));
  }
  return out;
}

module.exports = { freePort, measureOnce, median, probeConfig, sampleProfile, sampleAll };
