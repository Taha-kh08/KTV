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
      // a failed spawn may never emit 'exit'; clear the child and report the
      // exit right away so waitReady() does not burn its full timeout
      finish({ code: -1, signal: null });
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
    // keep stopping=true until the next start(): an exit that lands after
    // the 3s grace window must not surface as a crash (start() resets it)
  }

  // Streams clash API /traffic (NDJSON lines: {up, down} bytes per second).
  // Reconnect on response termination as well as request errors: a socket
  // reset after headers does not emit the request's error/end events.
  streamTraffic(onTraffic, onDone, signal) {
    let stopped = false;
    let req = null;
    let retryTimer = null;
    let abortPoll = null;
    let failures = 0;
    const cleanup = () => {
      if (stopped) return;
      stopped = true;
      clearTimeout(retryTimer);
      if (abortPoll) clearInterval(abortPoll);
      if (typeof signal?.removeEventListener === 'function') signal.removeEventListener('abort', cleanup);
      req?.destroy();
      req = null;
      if (onDone) onDone();
    };
    if (signal?.aborted) { cleanup(); return cleanup; }
    if (signal) {
      if (typeof signal.addEventListener === 'function') {
        signal.addEventListener('abort', cleanup, { once: true });
      } else {
        // Older Electron main AbortSignal objects lacked addEventListener:
        // fall back to polling so the stream can still be cancelled.
        abortPoll = setInterval(() => { if (signal.aborted) cleanup(); }, 300);
        if (typeof abortPoll.unref === 'function') abortPoll.unref();
      }
    }
    const connectOnce = () => {
      if (stopped) return;
      let retryScheduled = false;
      const retry = (error) => {
        if (stopped || retryScheduled) return;
        retryScheduled = true;
        request.destroy();
        req = null;
        failures++;
        if (failures === 5) this.emit('log', `clash traffic stream failed: ${error?.message || 'connection closed'}`);
        retryTimer = setTimeout(connectOnce, failures < 3 ? 500 : 1500);
      };
      const request = http.get(
        { host: '127.0.0.1', port: this.clashPort, path: '/traffic' },
        (res) => {
          res.on('error', retry);
          res.on('end', retry);
          res.on('close', retry);
          if (stopped) { res.destroy(); return; }
          if (res.statusCode !== 200) { retry(new Error(`HTTP ${res.statusCode}`)); return; }
          res.setEncoding('utf8');
          let buf = '';
          res.on('data', (chunk) => {
            if (stopped || retryScheduled) return;
            buf += chunk;
            let idx;
            while ((idx = buf.indexOf('\n')) >= 0) {
              const line = buf.slice(0, idx).trim();
              buf = buf.slice(idx + 1);
              if (!line) continue;
              let sample;
              try { sample = JSON.parse(line); } catch { continue; }
              if (!sample || !Number.isFinite(sample.up) || !Number.isFinite(sample.down)) continue;
              failures = 0;
              onTraffic({ up: Math.max(0, sample.up), down: Math.max(0, sample.down) });
            }
          });
        }
      );
      req = request;
      request.on('error', retry);
      request.setTimeout(5000, () => retry(new Error('traffic stream idle')));
    };
    connectOnce();
    return cleanup;
  }

  // Cumulative core bytes include completed connections and survive stream gaps.
  async trafficTotals(signal) {
    const timeout = AbortSignal.timeout(1500);
    const res = await fetch(`http://127.0.0.1:${this.clashPort}/connections`, {
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout
    });
    if (!res.ok) throw new Error(`traffic-totals-http-${res.status}`);
    const totals = await res.json();
    if (!totals || !Number.isSafeInteger(totals.uploadTotal) || totals.uploadTotal < 0
      || !Number.isSafeInteger(totals.downloadTotal) || totals.downloadTotal < 0) {
      throw new Error('traffic-totals-invalid');
    }
    return { up: totals.uploadTotal, down: totals.downloadTotal };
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
