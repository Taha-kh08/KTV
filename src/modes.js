'use strict';

// Which core can carry which link, and what the user's mode/engine asks for.

const TUN_ENGINES = ['singbox', 'xray', 'tun2proxy'];
const CONNECTION_MODES = ['proxy', 'tun', 'mixed'];
const SELECTION_MODES = ['manual', 'auto'];

function transportType(profile) {
  return (profile && profile.transport && profile.transport.type) || 'tcp';
}

function needsXray(profile) {
  return transportType(profile) === 'xhttp';
}

function coreFor(profile) {
  return needsXray(profile) ? 'xray' : 'singbox';
}

function supports(profile, core) {
  if (!profile) return false;
  if (core === 'xray') {
    if (profile.type === 'hysteria2') return false;
    if (profile.type === 'wireguard') return false;
    if (profile.type === 'shadowsocks' && profile.plugin) return false;
    return true;
  }
  return !needsXray(profile);
}

function engineCore(profile, engine) {
  if (engine === 'xray') return supports(profile, 'xray') ? 'xray' : null;
  if (engine === 'singbox') return supports(profile, 'singbox') ? 'singbox' : null;
  return coreFor(profile);
}

function normalizeMode(value) {
  return CONNECTION_MODES.includes(value) ? value : 'proxy';
}

function normalizeEngine(value) {
  return TUN_ENGINES.includes(value) ? value : 'singbox';
}

function normalizeSelection(value) {
  return SELECTION_MODES.includes(value) ? value : 'manual';
}

function modeLabel(settings) {
  const engine = normalizeEngine(settings.tunEngine);
  if (settings.tun && settings.systemProxy) return `mixed:${engine}`;
  if (settings.tun) return `tun:${engine}`;
  return 'proxy';
}

module.exports = {
  TUN_ENGINES,
  CONNECTION_MODES,
  SELECTION_MODES,
  transportType,
  needsXray,
  coreFor,
  supports,
  engineCore,
  normalizeMode,
  normalizeEngine,
  normalizeSelection,
  modeLabel
};
