'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {
  pickLibreServer, parseLibreServerName, normalizeLibreServerList,
  mergeLibreServers, FALLBACK_SERVERS, SpeedTestError
} = require('../src/speedtest.js');

test('parseLibreServerName splits "City, Country (Sponsor)"', () => {
  assert.deepEqual(
    parseLibreServerName('Frankfurt, Germany (FS IT Services GmbH)'),
    { city: 'Frankfurt', country: 'Germany', sponsor: 'FS IT Services GmbH' }
  );
  assert.deepEqual(
    parseLibreServerName('Prague, Czechia (Turris Sentinel)'),
    { city: 'Prague', country: 'Czechia', sponsor: 'Turris Sentinel' }
  );
  // no sponsor parentheses
  assert.deepEqual(
    parseLibreServerName('Roma, Italy'),
    { city: 'Roma', country: 'Italy', sponsor: null }
  );
  // single-part names and empty values never throw
  assert.deepEqual(parseLibreServerName('Amsterdam'), { city: 'Amsterdam', country: null, sponsor: null });
  assert.deepEqual(parseLibreServerName(''), { city: null, country: null, sponsor: null });
  assert.deepEqual(parseLibreServerName(null), { city: null, country: null, sponsor: null });
});

test('normalizeLibreServerList upgrades bare hosts, dedupes and drops invalid rows', () => {
  const list = normalizeLibreServerList([
    { server: 'speed.example.org', name: 'One, Test (A)' },
    { server: 'https://speed.example.org/backend/', name: 'Duplicate host' },
    { server: 'http://second.example.net', name: 'Two, Test', dlURL: 'x/garbage.php' },
    { server: '' }, null, 42, { name: 'missing server' }
  ]);
  assert.equal(list.length, 2);
  assert.equal(list[0].server, 'https://speed.example.org');
  assert.equal(list[0].id, 'speed.example.org');
  assert.equal(list[0].city, 'One');
  assert.equal(list[0].country, 'Test');
  assert.equal(list[0].dlURL, 'backend/garbage.php');
  assert.equal(list[0].sponsorName, 'A');
  assert.equal(list[1].server, 'http://second.example.net');
  assert.equal(list[1].dlURL, 'x/garbage.php');
  assert.equal(list[0].ulURL, 'backend/empty.php');
  assert.equal(list[0].getIpURL, 'backend/getIP.php');
  assert.deepEqual(normalizeLibreServerList('nope'), []);
});

test('mergeLibreServers keeps primary entries on duplicate hosts', () => {
  const merged = mergeLibreServers(
    [{ server: 'https://a.example', name: 'Primary A, X' }],
    [
      { server: 'https://a.example', name: 'Secondary A, Y' },
      { server: 'https://b.example', name: 'Second B, Z' }
    ]
  );
  assert.deepEqual(merged.map((s) => s.host), ['a.example', 'b.example']);
  assert.equal(merged[0].name, 'Primary A, X');
});

test('FALLBACK_SERVERS is a usable curated list', () => {
  assert.ok(FALLBACK_SERVERS.length >= 5);
  const normalized = normalizeLibreServerList(FALLBACK_SERVERS);
  assert.equal(normalized.length, FALLBACK_SERVERS.length);
  for (const s of normalized) {
    assert.match(s.server, /^https?:\/\//);
    assert.ok(s.host && s.city && s.country);
  }
});

test('pickLibreServer skips dead batches and returns the lowest-latency live server', async () => {
  const candidates = [1, 2, 3, 4, 5, 6, 7].map((n) => ({
    server: `https://s${n}.example`, name: `City${n}, Land (S${n})`
  }));
  const probed = [];
  let inFlight = 0;
  let maxInFlight = 0;
  const latencies = { 1: null, 2: null, 3: null, 4: 420, 5: 180, 6: null, 7: 260 };
  const result = await pickLibreServer(0, undefined, {
    candidates,
    batchSize: 4,
    probe: async (server) => {
      inFlight++;
      maxInFlight = Math.max(maxInFlight, inFlight);
      probed.push(server.host);
      await new Promise((r) => setTimeout(r, 5));
      inFlight--;
      return latencies[Number(server.host.match(/s(\d+)/)[1])];
    }
  });
  // first batch (1-4) had one live server → picked immediately, no later batch
  assert.equal(result.server.host, 's4.example');
  assert.equal(result.probeMs, 420);
  assert.deepEqual(probed, ['s1.example', 's2.example', 's3.example', 's4.example']);
  assert.equal(maxInFlight, 4);
  assert.equal(result.candidates.length, 7);
});

test('pickLibreServer picks fastest inside a batch and moves on when a batch is fully dead', async () => {
  const candidates = [1, 2, 3, 4, 5].map((n) => ({ server: `https://t${n}.example`, name: `T${n}` }));
  const latencies = { 1: null, 2: null, 3: 300, 4: 120, 5: 90 };
  const result = await pickLibreServer(0, undefined, {
    candidates,
    batchSize: 2,
    probe: async (server) => latencies[Number(server.host.match(/t(\d+)/)[1])]
  });
  // batch 1 (t1,t2) dead; batch 2 (t3,t4) live → t4 is faster, t5 never probed
  assert.equal(result.server.host, 't4.example');
  assert.equal(result.probeMs, 120);
});

test('pickLibreServer returns null when nothing answers', async () => {
  const result = await pickLibreServer(0, undefined, {
    candidates: [{ server: 'https://dead.example', name: 'Dead' }],
    probe: async () => { throw new Error('boom'); }
  });
  assert.equal(result, null);
});

test('pickLibreServer merges the directory behind the curated fallback list', async () => {
  const directory = JSON.stringify([
    { server: 'https://new.example', name: 'Newtown, Nowhere (New)' },
    // duplicate of a fallback host: fallback entry must win
    { server: FALLBACK_SERVERS[0].server, name: 'Overridden, Entry' }
  ]);
  let seenDirectoryUrl = '';
  const probed = [];
  const result = await pickLibreServer(0, undefined, {
    directoryUrl: 'https://dir.example/servers.php',
    batchSize: 100,
    maxCandidates: 100,
    fetchText: async (url) => { seenDirectoryUrl = url; return directory; },
    probe: async (server) => {
      probed.push(server.host);
      return server.host === 'new.example' ? 55 : 100;
    }
  });
  assert.equal(seenDirectoryUrl, 'https://dir.example/servers.php');
  assert.equal(result.server.host, 'new.example');
  assert.equal(result.probeMs, 55);
  const fallbackHost = normalizeLibreServerList(FALLBACK_SERVERS)[0].host;
  const fallbackEntry = result.candidates.find((s) => s.host === fallbackHost);
  assert.equal(fallbackEntry.name, normalizeLibreServerList(FALLBACK_SERVERS)[0].name);
  assert.equal(result.candidates.length, FALLBACK_SERVERS.length + 1);
  assert.ok(probed.includes(fallbackHost));
});

test('pickLibreServer tolerates a broken directory and still probes fallbacks', async () => {
  const result = await pickLibreServer(0, undefined, {
    fetchText: async () => { throw new Error('offline'); },
    probe: async (server) => (server.host === normalizeLibreServerList(FALLBACK_SERVERS)[1].host ? 77 : null)
  });
  assert.equal(result.server.host, normalizeLibreServerList(FALLBACK_SERVERS)[1].host);
  assert.equal(result.candidates.length, FALLBACK_SERVERS.length);
});

test('pickLibreServer aborts promptly when the signal is already aborted', async () => {
  const ac = new AbortController();
  ac.abort();
  await assert.rejects(
    () => pickLibreServer(0, ac.signal, {
      candidates: [{ server: 'https://x.example', name: 'X' }],
      probe: async () => 10
    }),
    (e) => e instanceof SpeedTestError && e.message === 'aborted'
  );
});
