'use strict';

// warp-plus sidecar manager (bepass-org/warp-plus, MIT).
// Runs the bundled warp-plus.exe with Psiphon mode (CFON) enabled and
// exposes a local SOCKS5 proxy that the sing-box config dials through.
// This is what powers the "Psiphon" variant of the Warp panel.

const { spawn } = require('child_process');
const { EventEmitter } = require('events');
const net = require('net');
const fs = require('fs');
const path = require('path');

const BIND_PORT = 8086;

class WarpPlusCore extends EventEmitter {
  constructor(binPath, cacheDir) {
    super();
    this.binPath = binPath;
    this.cacheDir = cacheDir;
    this.port = BIND_PORT;
    this.child = null;
    this.stopping = false;
  }

  get running() {
    return !!this.child;
  }

  // options: { country, mode: 'warp'|'psiphon', verbose }
  // mode 'warp' runs plain warp with endpoint scanning (robust against UDP
  // blocks on 2408); 'psiphon' enables CFON (Warp over Psiphon).
  async start(options = {}) {
    if (this.child) throw new Error('already-running');
    if (!fs.existsSync(this.binPath)) {
      throw new Error('warp-plus-missing');
    }
    fs.mkdirSync(this.cacheDir, { recursive: true });
    this.stopping = false;
    const args = [
      '-b', `127.0.0.1:${this.port}`,
      '--cache-dir', this.cacheDir,
      '--dns', '1.1.1.1'
    ];
    if (options.mode === 'psiphon') {
      args.push('--cfon', '--country', options.country || 'AT');
    } else {
      args.push('--scan');
    }
    if (options.verbose) args.push('-v');
    const child = spawn(this.binPath, args, {
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe']
    });
    this.child = child;
    const wireLine = (stream) => {
      stream.setEncoding('utf8');
      let buf = '';
      stream.on('data', (chunk) => {
        buf += chunk;
        const parts = buf.split(/\r?\n/);
        buf = parts.pop();
        for (const line of parts) {
          if (line.trim()) this.emit('log', line.trim());
        }
      });
    };
    wireLine(child.stdout);
    wireLine(child.stderr);
    let finished = false;
    const finish = (payload) => {
      if (finished) return;
      finished = true;
      if (this.child === child) this.child = null;
      if (!this.stopping) this.emit('exit', payload);
    };
    child.on('exit', (code, signal) => finish({ code, signal }));
    child.on('error', (err) => {
      this.emit('log', 'warp-plus spawn error: ' + err.message);
      // a failed spawn may never emit 'exit'; fail fast instead of waiting
      // the full 90s readiness timeout
      finish({ code: -1, signal: null });
    });
    const ready = await this.waitReady(90000);
    if (!ready) {
      await this.stop();
      throw new Error('warp-plus-timeout');
    }
    return true;
  }

  waitReady(timeoutMs) {
    const t0 = Date.now();
    return new Promise((resolve) => {
      const tick = async () => {
        if (!this.child) return resolve(false);
        let ok = false;
        try {
          ok = await this.probe();
        } catch { /* not up yet */ }
        if (ok) return resolve(true);
        if (Date.now() - t0 > timeoutMs) return resolve(false);
        setTimeout(tick, 400);
      };
      tick();
    });
  }

  // The SOCKS5 bind port opening is the readiness signal.
  probe() {
    return new Promise((resolve) => {
      const socket = new net.Socket();
      let settled = false;
      const finish = (ok) => {
        if (settled) return;
        settled = true;
        socket.destroy();
        resolve(ok);
      };
      socket.setTimeout(1200);
      socket.once('connect', () => finish(true));
      socket.once('timeout', () => finish(false));
      socket.once('error', () => finish(false));
      socket.connect(this.port, '127.0.0.1');
    });
  }

  async stop() {
    if (!this.child) return;
    this.stopping = true;
    const child = this.child;
    await new Promise((resolve) => {
      const done = () => {
        clearTimeout(timer);
        resolve();
      };
      const timer = setTimeout(done, 3000);
      child.once('exit', done);
      child.once('error', done);
      try {
        spawn('taskkill', ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
      } catch {
        try { child.kill(); } catch { /* already gone */ }
      }
    });
    if (this.child === child) this.child = null;
    // keep stopping=true until the next start(): an exit landing after the
    // grace window must not double-report (start() resets it)
  }
}

module.exports = { WarpPlusCore, BIND_PORT };
