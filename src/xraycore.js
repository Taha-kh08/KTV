'use strict';

// Minimal Xray-core process wrapper: same shape as SingBoxCore but readiness is
// the local HTTP proxy port (Xray has no clash API).

const { spawn } = require('child_process');
const { EventEmitter } = require('events');
const fs = require('fs');
const path = require('path');
const net = require('net');

function tcpOpen(port, timeoutMs = 500) {
  return new Promise((resolve) => {
    const socket = net.connect({ host: '127.0.0.1', port });
    const done = (ok) => {
      socket.removeAllListeners();
      socket.destroy();
      resolve(ok);
    };
    socket.setTimeout(timeoutMs, () => done(false));
    socket.once('connect', () => done(true));
    socket.once('error', () => done(false));
  });
}

class XrayCore extends EventEmitter {
  constructor(binPath, workDir, httpPort) {
    super();
    this.binPath = binPath;
    this.workDir = workDir;
    this.httpPort = httpPort || 2081;
    this.child = null;
    this.stopping = false;
  }

  get running() {
    return !!this.child;
  }

  async start(configObj) {
    if (this.child) throw new Error('already-running');
    fs.mkdirSync(this.workDir, { recursive: true });
    const configPath = path.join(this.workDir, 'xray-config.json');
    fs.writeFileSync(configPath, JSON.stringify(configObj, null, 2), 'utf8');
    this.stopping = false;
    const child = spawn(this.binPath, ['run', '-c', configPath], {
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe']
    });
    this.child = child;
    const wire = (stream) => {
      stream.setEncoding('utf8');
      let buffer = '';
      stream.on('data', (chunk) => {
        buffer += chunk;
        const lines = buffer.split(/\r?\n/);
        buffer = lines.pop();
        for (const line of lines) if (line.trim()) this.emit('log', line.trim());
      });
    };
    wire(child.stdout);
    wire(child.stderr);
    let finished = false;
    const finish = (payload) => {
      if (finished) return;
      finished = true;
      if (this.child === child) this.child = null;
      if (!this.stopping) this.emit('exit', payload);
    };
    child.on('exit', (code, signal) => finish({ code, signal }));
    child.on('error', (err) => {
      this.emit('log', 'spawn error: ' + err.message);
      // a failed spawn may never emit 'exit'; fail fast instead of waiting
      // the full 15s readiness timeout and then 3s in stop()
      finish({ code: -1, signal: null });
    });
    if (!(await this.waitReady(15000))) {
      await this.stop();
      throw new Error('start-timeout');
    }
    return true;
  }

  async waitReady(timeoutMs) {
    const started = Date.now();
    while (Date.now() - started < timeoutMs) {
      if (!this.child) return false;
      if (await tcpOpen(this.httpPort)) return true;
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
    return false;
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
  }
}

module.exports = { XrayCore, tcpOpen };
