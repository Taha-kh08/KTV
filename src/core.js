'use strict';

// Manages the sing-box child process and its clash API surface.

const { spawn } = require('child_process');
const { EventEmitter } = require('events');
const fs = require('fs');
const path = require('path');
const http = require('http');

class SingBoxCore extends EventEmitter {
  constructor(binPath, workDir) {
    super();
    this.binPath = binPath;
    this.workDir = workDir;
    this.clashPort = 9090;
    this.child = null;
    this.stopping = false;
  }

  get running() {
    return !!this.child;
  }

  async start(configObj) {
    if (this.child) throw new Error('already-running');
    const ec = configObj
      && configObj.experimental
      && configObj.experimental.clash_api
      && configObj.experimental.clash_api.external_controller;
    if (ec) {
      const port = parseInt(String(ec).split(':').pop(), 10);
      if (Number.isInteger(port) && port > 0) this.clashPort = port;
    }
    fs.mkdirSync(this.workDir, { recursive: true });
    const configPath = path.join(this.workDir, 'config.json');
    fs.writeFileSync(configPath, JSON.stringify(configObj, null, 2), 'utf8');
    this.stopping = false;
    const child = spawn(this.binPath, ['run', '-c', configPath, '-D', this.workDir], {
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
    child.on('exit', (code, signal) => {
      this.child = null;
      if (!this.stopping) this.emit('exit', { code, signal });
    });
    child.on('error', (err) => {
      this.emit('log', 'spawn error: ' + err.message);
    });
    const ready = await this.waitReady(10000);
    if (!ready) {
      await this.stop();
      throw new Error('start-timeout');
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
        setTimeout(tick, 250);
      };
      tick();
    });
  }

  probe() {
    return new Promise((resolve, reject) => {
      const req = http.get(
        { host: '127.0.0.1', port: this.clashPort, path: '/version', timeout: 800 },
        (res) => {
          res.resume();
          resolve(res.statusCode === 200);
        }
      );
      req.on('error', reject);
      req.on('timeout', () => {
        req.destroy();
        reject(new Error('timeout'));
      });
    });
  }

  async stop() {
    if (!this.child) return;
    this.stopping = true;
    const child = this.child;
    await new Promise((resolve) => {
      const timer = setTimeout(resolve, 3000);
      child.once('exit', () => {
        clearTimeout(timer);
        resolve();
      });
      try {
        spawn('taskkill', ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
      } catch {
        try { child.kill(); } catch { /* already gone */ }
      }
    });
    this.child = null;
    this.stopping = false;
  }

  // Streams clash API /traffic (NDJSON lines: {up, down} bytes per second).
  async streamTraffic(onTraffic, onDone, signal) {
    try {
      const res = await fetch(`http://127.0.0.1:${this.clashPort}/traffic`, { signal });
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = '';
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        let idx;
        while ((idx = buf.indexOf('\n')) >= 0) {
          const line = buf.slice(0, idx).trim();
          buf = buf.slice(idx + 1);
          if (!line) continue;
          try { onTraffic(JSON.parse(line)); } catch { /* skip bad line */ }
        }
      }
    } catch { /* stream aborted or connection lost */ }
    if (onDone) onDone();
  }

  // Real latency in ms through the proxy, or null.
  async latency(tag = 'proxy') {
    try {
      const url = `http://127.0.0.1:${this.clashPort}/proxies/${encodeURIComponent(tag)}/delay?timeout=3000&url=${encodeURIComponent('https://www.gstatic.com/generate_204')}`;
      const res = await fetch(url, { signal: AbortSignal.timeout(4500) });
      if (!res.ok) return null;
      const j = await res.json();
      return typeof j.delay === 'number' ? j.delay : null;
    } catch {
      return null;
    }
  }
}

module.exports = { SingBoxCore };
