'use strict';

// Per-app VPN (split tunneling) registry.
//
// sing-box routes traffic PER PROCESS only in TUN mode (the kernel-level
// interface sees every app's packets, so the route table can match the
// owning process). Each entry maps one user-facing app or game to the Windows
// process names whose traffic belongs to it. Website entries (YouTube,
// Twitch) have no process list: they are matched by domain suffix instead,
// so they work in any browser without dragging the whole browser through
// the tunnel.
//
// Process lists are kept disjoint across entries so routing two apps to two
// different exits never fights over the same process.

const APP_VPN_APPS = [
  {
    id: 'discord',
    name: 'Discord',
    category: 'app',
    icon: 'discord',
    processes: ['Discord.exe']
  },
  {
    id: 'spotify',
    name: 'Spotify',
    category: 'app',
    icon: 'spotify',
    processes: ['Spotify.exe']
  },
  {
    id: 'telegram',
    name: 'Telegram',
    category: 'app',
    icon: 'telegram',
    processes: ['Telegram.exe']
  },
  {
    id: 'whatsapp',
    name: 'WhatsApp',
    category: 'app',
    icon: 'whatsapp',
    processes: ['WhatsApp.exe', 'WhatsApp.Root.exe']
  },
  {
    id: 'youtube',
    name: 'YouTube',
    category: 'site',
    icon: 'youtube',
    processes: [],
    domains: [
      'youtube.com', 'youtu.be', 'googlevideo.com', 'ytimg.com', 'ggpht.com',
      'youtube-nocookie.com', 'youtubei.googleapis.com'
    ]
  },
  {
    id: 'twitch',
    name: 'Twitch',
    category: 'site',
    icon: 'twitch',
    processes: [],
    domains: ['twitch.tv', 'ttvnw.net', 'jtvnw.net', 'twitchcdn.net', 'twitchsvc.net', 'ext-twitch.tv']
  },
  {
    id: 'steam',
    name: 'Steam',
    category: 'launcher',
    icon: 'steam',
    processes: ['steam.exe', 'steamwebhelper.exe', 'steamservice.exe', 'gameoverlayui.exe']
  },
  {
    id: 'riot',
    name: 'Riot Client',
    category: 'launcher',
    icon: 'riot',
    processes: ['RiotClientServices.exe', 'RiotClientUx.exe', 'RiotClient.exe']
  },
  {
    id: 'epic',
    name: 'Epic Games',
    category: 'launcher',
    icon: 'epic',
    processes: ['EpicGamesLauncher.exe', 'EpicWebHelper.exe']
  },
  {
    id: 'cs2',
    name: 'Counter-Strike 2',
    category: 'game',
    icon: 'counterstrike',
    processes: ['cs2.exe']
  },
  {
    id: 'dota2',
    name: 'Dota 2',
    category: 'game',
    icon: 'dota2',
    processes: ['dota2.exe']
  },
  {
    id: 'lol',
    name: 'League of Legends',
    category: 'game',
    icon: 'leagueoflegends',
    processes: ['League of Legends.exe', 'LeagueClient.exe', 'LeagueClientUx.exe', 'LeagueClientUxRender.exe']
  },
  {
    id: 'valorant',
    name: 'Valorant',
    category: 'game',
    icon: 'valorant',
    processes: ['VALORANT-Win64-Shipping.exe', 'VALORANT.exe']
  },
  {
    id: 'wow',
    name: 'World of Warcraft',
    category: 'game',
    icon: null,
    monogram: 'W',
    processes: ['Wow.exe', 'WowClassic.exe', 'WowClassicT.exe', 'WowB.exe']
  },
  {
    id: 'poe',
    name: 'Path of Exile',
    category: 'game',
    icon: null,
    monogram: 'PoE',
    processes: [
      'PathOfExile.exe', 'PathOfExileSteam.exe', 'PathOfExile_x64.exe',
      'PathOfExile_x64Steam.exe', 'PathOfExileEGS.exe', 'PathOfExile_x64EGS.exe'
    ]
  },
  {
    id: 'battlefield',
    name: 'Battlefield',
    category: 'game',
    icon: null,
    monogram: 'BF',
    processes: ['bf2042.exe', 'bfv.exe', 'bf1.exe', 'bf4.exe', 'bf3.exe', 'bfh.exe']
  },
  {
    id: 'apex',
    name: 'Apex Legends',
    category: 'game',
    icon: null,
    monogram: 'AL',
    processes: ['r5apex.exe', 'r5apex_dx12.exe']
  },
  {
    id: 'pubg',
    name: 'PUBG',
    category: 'game',
    icon: 'pubg',
    processes: ['TslGame.exe', 'TslGame_BE.exe']
  },
  {
    id: 'gta5',
    name: 'GTA V',
    category: 'game',
    icon: 'rockstargames',
    processes: ['GTA5.exe', 'GTA5_Enhanced.exe']
  },
  {
    id: 'fortnite',
    name: 'Fortnite',
    category: 'game',
    icon: 'fortnite',
    processes: [
      'FortniteClient-Win64-Shipping.exe', 'FortniteClient-Win64-Shipping_EAC.exe',
      'FortniteClient-Win64-Shipping_EAC_EOS.exe', 'FortniteLauncher.exe'
    ]
  },
  {
    id: 'roblox',
    name: 'Roblox',
    category: 'game',
    icon: 'roblox',
    processes: ['RobloxPlayerBeta.exe', 'RobloxPlayer.exe']
  },
  {
    id: 'rust',
    name: 'Rust',
    category: 'game',
    icon: 'rust',
    processes: ['RustClient.exe']
  },
  {
    id: 'xbox',
    name: 'Xbox',
    category: 'app',
    icon: null,
    monogram: 'X',
    processes: ['XboxPcApp.exe', 'XboxPcAppFT.exe']
  },
  {
    id: 'ea',
    name: 'EA App',
    category: 'launcher',
    icon: 'ea',
    processes: ['EADesktop.exe', 'EABackgroundService.exe', 'EALauncher.exe']
  },
  {
    id: 'arcraiders',
    name: 'ARC Raiders',
    category: 'game',
    icon: null,
    monogram: 'AR',
    processes: ['ArcRaiders.exe', 'ArcRaiders-Win64-Shipping.exe']
  },
  {
    id: 'ubisoft',
    name: 'Ubisoft Connect',
    category: 'launcher',
    icon: 'ubisoft',
    processes: ['UbisoftConnect.exe', 'upc.exe', 'UbisoftGameLauncher.exe']
  }
];

const APP_VPN_IDS = APP_VPN_APPS.map((a) => a.id);
const APP_VPN_BY_ID = new Map(APP_VPN_APPS.map((a) => [a.id, a]));

// ordered process list for the selected app ids (website entries contribute
// none); kept for callers that need the flat process list
function processesForApps(ids) {
  const picked = APP_VPN_APPS.filter((a) => (ids || []).includes(a.id));
  const out = [];
  const seen = new Set();
  for (const a of picked) {
    for (const p of a.processes || []) {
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
// readable ("Discord.exe") while the config always covers both conventions.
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

// search aliases (English shorthand + Persian names) so the picker search
// finds an app whichever way the user types it
const APP_KEYWORDS = {
  discord: ['dc', 'دیسکورد'],
  spotify: ['اسپاتیفای', 'موزیک', 'آهنگ'],
  telegram: ['tg', 'تلگرام'],
  whatsapp: ['wa', 'واتساپ', 'واتس اپ'],
  youtube: ['yt', 'یوتیوب'],
  twitch: ['توییچ'],
  steam: ['استیم'],
  riot: ['riot games', 'رایت', 'رایوت', 'لول'],
  epic: ['epic games', 'اپیک'],
  cs2: ['cs', 'csgo', 'counter strike', 'کانتر', 'کانتر استرایک'],
  dota2: ['dota', 'دوتا'],
  lol: ['league', 'league of legends', 'لیگ', 'لول'],
  valorant: ['والورانت', 'ولورانت'],
  wow: ['warcraft', 'وای کرافت', 'وارکرافت'],
  poe: ['path of exile', 'پث اف اگزایل'],
  battlefield: ['bf', 'بتلفیلد'],
  apex: ['apex legends', 'اپکس'],
  pubg: ['پابجی'],
  gta5: ['gta', 'gta 5', 'grand theft auto', 'جی تی ای'],
  fortnite: ['فورتنایت'],
  roblox: ['رابلاکس', 'روبلوکس'],
  rust: ['راست'],
  xbox: ['xbox app', 'ایکس باکس'],
  ea: ['ea app', 'origin', 'ای ای'],
  arcraiders: ['arc', 'آرک ریدرز'],
  ubisoft: ['ubi', 'uplay', 'یوبیسافت']
};

// public catalog for the renderer (icons are resolved there)
function appCatalog() {
  return APP_VPN_APPS.map((a) => ({
    id: a.id,
    name: a.name,
    category: a.category,
    icon: a.icon || null,
    monogram: a.monogram || null,
    keywords: APP_KEYWORDS[a.id] || []
  }));
}

module.exports = {
  APP_VPN_APPS,
  APP_VPN_IDS,
  APP_VPN_BY_ID,
  processesForApps,
  processNamesForRouting,
  appCatalog
};
