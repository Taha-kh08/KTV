'use strict';

// Group links that point at the same server, and pick the variant to dial.

const { engineCore } = require('./modes');

function groupKey(profile) {
  const sub = profile.subId || '-';
  return `${sub}::${profile.server}`;
}

function variantSignature(profile) {
  const t = profile.transport || {};
  const sni = (profile.tls && profile.tls.server_name) || '';
  return [
    profile.type,
    t.type || '',
    t.path || '',
    t.host || '',
    t.service_name || '',
    profile.server_port,
    sni
  ].join(':');
}

function groups(profiles, pinned) {
  const order = [];
  const index = new Map();
  for (const profile of profiles || []) {
    const key = groupKey(profile);
    if (!index.has(key)) {
      index.set(key, order.length);
      order.push({ key, name: profile.name, address: `${profile.server}:${profile.server_port}`, variants: [] });
    }
    order[index.get(key)].variants.push(profile);
  }
  for (const group of order) {
    const pinnedSig = pinned && pinned[group.key];
    const chosen = pinnedSig
      ? group.variants.find((variant) => variantSignature(variant) === pinnedSig)
      : null;
    if (chosen) {
      group.name = chosen.name;
      group.address = `${chosen.server}:${chosen.server_port}`;
    }
  }
  return order;
}

function chosenVariant(group, pinned) {
  const signature = pinned && pinned[group.key];
  if (!signature) return null;
  return group.variants.find((variant) => variantSignature(variant) === signature) || null;
}

function runnable(group, engine) {
  return group.variants.filter((variant) => engineCore(variant, engine) !== null);
}

function bestSample(samples) {
  let best = null;
  for (const sample of samples || []) {
    if (sample.medianMs == null) continue;
    if (!best || sample.loss < best.loss || (sample.loss === best.loss && sample.medianMs < best.medianMs)) {
      best = sample;
    }
  }
  return best;
}

function choose(group, pinned, engine, samples) {
  const allowed = runnable(group, engine);
  const pinnedVariant = chosenVariant(group, pinned);
  if (pinnedVariant && allowed.some((variant) => variant.id === pinnedVariant.id)) {
    return pinnedVariant.id;
  }
  const usable = (samples || []).filter((sample) => allowed.some((variant) => variant.id === sample.profileId));
  const best = bestSample(usable);
  return best ? best.profileId : null;
}

module.exports = { groupKey, variantSignature, groups, chosenVariant, runnable, bestSample, choose };
