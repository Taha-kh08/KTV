'use strict';

// Discord Rich Presence client over the local Discord IPC named pipe.
// Implemented directly on top of net (no native modules): Discord exposes
// \\.\pipe\discord-ipc-0 .. -9 on Windows. Handshake (op 0), then
// SET_ACTIVITY (op 1) frames carry the presence payload.
//
// Behavior when Discord is not running: connect attempts back off and the
// app simply shows no presence; nothing else is affected.

const net = require('net');
const crypto = require('crypto');
const { EventEmitter } = require('events');

const OP = { HANDSHAKE: 0, FRAME: 1, CLOSE: 2, PING: 3, PONG: 4 };

class DiscordRpc extends EventEmitter {
  constructor(clientId, options = {}) {
    super();
    this.clientId = clientId || '';
    // test hook: fixed pipe path (or list) instead of the standard discord-ipc-N
    this.pipes = options.pipes
      ? (Array.isArray(options.pipes) ? options.pipes : [options.pipes])
      : null;
    this.socket = null;
    this.connected = false;
    this.lastActivity = null;
    this.buffer = Buffer.alloc(0);
    this.nonce = null;
    this.retryTimer = null;
    this.retryDelay = 5000;
    this.closed = false;
  }

  get isConnected() {
    return this.connected;
  }

  connect() {
    if (!this.clientId || this.closed) return;
    if (this.socket) return;
    const pipeList = this.pipes
      ? this.pipes
      : [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((i) => `\\\\.\\pipe\\discord-ipc-${i}`);
    let pipeIdx = 0;
    const tryNext = () => {
      if (this.closed || this.socket) return;
      if (pipeIdx >= pipeList.length) {
        this.scheduleRetry();
        return;
      }
      const pipePath = pipeList[pipeIdx];
      const socket = net.connect({ path: pipePath });
      pipeIdx += 1;
      let handshook = false;
      socket.setTimeout(4000, () => {
        socket.destroy();
        if (!handshook) tryNext();
      });
      socket.once('error', () => {
        if (!handshook) tryNext();
      });
      socket.once('connect', () => {
        this.socket = socket;
        this.buffer = Buffer.alloc(0);
        // the 4s dial timeout must not stay armed: Node socket timeouts are
        // idle-based and would kill the pipe during Discord's quiet periods
        socket.setTimeout(0);
        this.send(OP.HANDSHAKE, { v: 1, client_id: this.clientId });
      });
      socket.on('data', (chunk) => {
        this.buffer = Buffer.concat([this.buffer, chunk]);
        this.drain(socket, () => {
          if (!this.connected) {
            this.connected = true;
            this.retryDelay = 5000;
            this.emit('log', 'discord rpc connected');
            // replay current presence so a fresh Discord launch shows it
            if (this.lastActivity) this.pushActivity(this.lastActivity);
          }
        });
      });
      socket.once('close', () => {
        const was = this.connected || this.socket === socket;
        if (this.socket === socket) this.socket = null;
        this.connected = false;
        this.buffer = Buffer.alloc(0);
        if (handshook || was) this.scheduleRetry();
      });
      this.pendingHandshake = () => { handshook = true; };
    };
    // when the first READY frame arrives we mark the handshake done
    this.onFirstFrame = () => {
      if (this.pendingHandshake) {
        const fn = this.pendingHandshake;
        this.pendingHandshake = null;
        fn();
      }
    };
    tryNext();
  }

  drain(socket, onReady) {
    for (;;) {
      if (this.buffer.length < 8) return;
      const op = this.buffer.readInt32LE(0);
      const len = this.buffer.readUInt32LE(4);
      if (this.buffer.length < 8 + len) return;
      const payload = this.buffer.slice(8, 8 + len);
      this.buffer = this.buffer.slice(8 + len);
      let json = null;
      try { json = JSON.parse(payload.toString('utf8')); } catch { /* ignore */ }
      if (op === OP.FRAME && json && json.evt === 'READY') {
        if (this.onFirstFrame) this.onFirstFrame();
        onReady();
      } else if (op === OP.PING) {
        this.send(OP.PONG, json);
      } else if (op === OP.CLOSE) {
        // Discord rejected us (bad client id, rate limit): surface once
        const reason = json && json.data && json.data.message ? json.data.message : 'unknown reason';
        this.emit('log', `discord rpc closed by discord: ${reason}`);
        try { socket.destroy(); } catch { /* ignore */ }
      }
    }
  }

  send(op, payload) {
    if (!this.socket) return;
    const data = Buffer.from(JSON.stringify(payload), 'utf8');
    const head = Buffer.alloc(8);
    head.writeInt32LE(op, 0);
    head.writeUInt32LE(data.length, 4);
    try {
      this.socket.write(Buffer.concat([head, data]));
    } catch { /* socket dying; close handler retries */ }
  }

  pushActivity(activity) {
    this.send(OP.FRAME, {
      cmd: 'SET_ACTIVITY',
      args: {
        pid: process.pid,
        activity
      },
      nonce: crypto.randomUUID()
    });
  }

  // activity: { details, state, startTimestamp, largeImageKey?, largeImageText?, smallImageKey?, smallImageText? } or null
  setActivity(activity) {
    this.lastActivity = activity || null;
    if (this.connected) this.pushActivity(activity);
    else this.connect();
  }

  clear() {
    this.lastActivity = null;
    if (!this.connected) return;
    this.send(OP.FRAME, {
      cmd: 'SET_ACTIVITY',
      args: { pid: process.pid, activity: null },
      nonce: crypto.randomUUID()
    });
  }

  scheduleRetry() {
    if (this.closed || this.retryTimer) return;
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      this.retryDelay = Math.min(this.retryDelay * 1.5, 60000);
      this.connect();
    }, this.retryDelay);
  }

  disconnect() {
    this.closed = true;
    this.lastActivity = null;
    if (this.retryTimer) {
      clearTimeout(this.retryTimer);
      this.retryTimer = null;
    }
    if (this.socket) {
      try { this.socket.destroy(); } catch { /* ignore */ }
      this.socket = null;
    }
    this.connected = false;
  }
}

module.exports = { DiscordRpc };
