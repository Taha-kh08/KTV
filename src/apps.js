'use strict';

// Per-app VPN (split tunneling) registry.
//
// sing-box routes traffic PER PROCESS only in TUN mode (the kernel-level
// interface sees every app's packets, so the route table can match the
// owning process). Each entry maps one user-facing "app" to the Windows
// process names whose traffic must ride the VPN — everything else stays
// direct. YouTube and Twitch are websites: they map to the browsers the
// user actually watches them in.

const APP_VPN_APPS = [
  {
    id: 'discord',
    name: 'Discord',
    processes: ['discord.exe']
  },
  {
    id: 'youtube',
    name: 'YouTube',
    processes: ['chrome.exe', 'msedge.exe', 'firefox.exe', 'brave.exe', 'opera.exe', 'vivaldi.exe', 'yandex.exe']
  },
  {
    id: 'twitch',
    name: 'Twitch',
    processes: ['chrome.exe', 'msedge.exe', 'firefox.exe', 'brave.exe', 'opera.exe', 'vivaldi.exe', 'yandex.exe']
  },
  {
    id: 'steam',
    name: 'Steam',
    processes: ['steam.exe', 'steamwebhelper.exe', 'steamservice.exe']
  },
  {
    id: 'riot',
    name: 'Riot Games',
    processes: [
      'riotclientservices.exe', 'riotclientux.exe', 'riotclient.exe',
      'leagueclient.exe', 'leagueclientux.exe', 'league of legends.exe',
      'valorant-win64.exe', 'valorant-win64-shipping.exe'
    ]
  },
  {
    id: 'epic',
    name: 'Epic Games',
    processes: ['epicgameslauncher.exe', 'fortniteclient-win64-shipping.exe', 'epicgameslauncher-win64-shipping.exe']
  }
];

const APP_VPN_IDS = APP_VPN_APPS.map((a) => a.id);

// ordered process list for the selected app ids; YouTube/Twitch share the
// browsers so the union is deduplicated while keeping first-seen order
function processesForApps(ids) {
  const picked = APP_VPN_APPS.filter((a) => (ids || []).includes(a.id));
  const out = [];
  const seen = new Set();
  for (const a of picked) {
    for (const p of a.processes) {
      const key = p.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(p);
    }
  }
  return out;
}

// Windows process_name values in sing-box are matched against the process
// image base name. sing-box strips the extension on Windows, but to be immune
// to version/behavior differences we emit BOTH the bare base name and the
// ".exe" form (rules match on any listed value). This keeps the registry
// readable ("discord.exe") while the config always covers both conventions.
function processNamesForRouting(processList) {
  const out = [];
  const seen = new Set();
  const push = (v) => {
    v = String(v || '').trim();
    const key = v.toLowerCase();
    if (!v || seen.has(key)) return;
    seen.add(key);
    out.push(v);
  };
  for (const p of processList || []) {
    push(p);
    if (/\.exe$/i.test(p)) push(p.slice(0, -4));
    else push(`${p}.exe`);
  }
  return out;
}

module.exports = { APP_VPN_APPS, APP_VPN_IDS, processesForApps, processNamesForRouting };
