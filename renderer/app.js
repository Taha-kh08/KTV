'use strict';

/* KTG renderer: state, i18n (fa/en), rendering, events. */

const ICONS = {
  power: '<path d="M12 2v10"/><path d="M18.4 6.6a9 9 0 1 1-12.77.04"/>',
  shield: '<path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/>',
  home: '<path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/>',
  settings: '<path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/>',
  import: '<path d="M12 15V3"/><path d="m7 10 5 5 5-5"/><path d="M3 21h18"/>',
  globe: '<circle cx="12" cy="12" r="10"/><path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20"/><path d="M2 12h20"/>',
  'arrow-up': '<path d="M12 19V5"/><path d="m5 12 7-7 7 7"/>',
  'arrow-down': '<path d="M12 5v14"/><path d="m19 12-7 7-7-7"/>',
  upload: '<path d="M12 16V3m-5 5 5-5 5 5"/><path d="M4 16v4a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-4"/>',
  download: '<path d="M12 3v13m-5-5 5 5 5-5"/><path d="M4 16v4a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-4"/>',
  database: '<ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v14c0 4 16 4 16 0V5M4 12c0 4 16 4 16 0"/>',
  link: '<path d="m10 13 4-4M8 15l-1 1a4 4 0 0 1-6-6l4-4a4 4 0 0 1 6 0m2 3 1-1a4 4 0 0 1 6 6l-4 4a4 4 0 0 1-6 0"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  sliders: '<path d="M4 4v6m0 4v6M12 4v10m0 4v2M20 4v2m0 4v10M1 10h6m2 4h6m2-8h6"/>',
  activity: '<path d="M22 12h-2.48a2 2 0 0 0-1.93 1.46l-2.35 8.36a.25.25 0 0 1-.48 0L9.24 2.18a.25.25 0 0 0-.48 0l-2.35 8.36A2 2 0 0 1 4.49 12H2"/>',
  'trash-2': '<path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><line x1="10" x2="10" y1="11" y2="17"/><line x1="14" x2="14" y1="11" y2="17"/>',
  'refresh-cw': '<path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M8 16H3v5"/>',
  terminal: '<polyline points="4 17 10 11 4 5"/><line x1="12" x2="20" y1="19" y2="19"/>',
  'app-window': '<rect x="2" y="4" width="20" height="16" rx="2"/><path d="M2 8h20"/><path d="M6 4v4"/><path d="M10 4v4"/>',
  'chevron-down': '<path d="m6 9 6 6 6-6"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
  minus: '<path d="M5 12h14"/>',
  maximize: '<rect x="5" y="5" width="14" height="14" rx="1.5"/>',
  restore: '<path d="M8 9V6.5A1.5 1.5 0 0 1 9.5 5H17a2 2 0 0 1 2 2v7.5a1.5 1.5 0 0 1-1.5 1.5H15"/><rect x="5" y="9" width="10" height="10" rx="1.5"/>',
  server: '<rect width="20" height="8" x="2" y="2" rx="2" ry="2"/><rect width="20" height="8" x="2" y="14" rx="2" ry="2"/><line x1="6" x2="6.01" y1="6" y2="6"/><line x1="6" x2="6.01" y1="18" y2="18"/>',
  search: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
  user: '<path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
  cloud: '<path d="M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z"/>',
  gauge: '<path d="M12 15a3 3 0 0 0 2.12-5.12L16.7 5.3"/><path d="M12 2a10 10 0 1 0 10 10"/><path d="M12 4V2"/><path d="M22 12h2"/>',
  // brand glyphs for the per-app chips (renderer/brand-icons.js, CC0)
  ...(window.BRAND_ICONS || {})
};

function icon(name) {
  const raw = ICONS[name] || '';
  // brand glyphs arrive as complete <svg fill="currentColor"> markup —
  // the stroke-based lucide wrapper would erase them
  if (raw.startsWith('<svg')) return raw;
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${raw}</svg>`;
}

document.querySelectorAll('[data-icon]').forEach((el) => {
  el.innerHTML = icon(el.getAttribute('data-icon'));
});

const I18N = {
  fa: {
    'nav.home': 'خانه',
    'nav.servers': 'سرورها',
    'nav.import': 'افزودن کانفیگ',
    'nav.apps': 'اپ‌ها',
    'nav.settings': 'تنظیمات',
    'nav.logs': 'لاگ‌ها',
    'nav.speedtest': 'تست سرعت',
    'nav.update': 'به‌روزرسانی',
    'speedtest.title': 'تست سرعت',
    'speedtest.ready': 'آمادهٔ تست',
    'speedtest.start': 'شروع تست',
    'speedtest.again': 'تست مجدد',
    'speedtest.running': 'در حال تست…',
    'speedtest.cancel': 'لغو تست',
    'speedtest.ping': 'پینگ',
    'speedtest.download': 'دانلود',
    'speedtest.upload': 'آپلود',
    'speedtest.direct': 'بدون VPN',
    'speedtest.viaVpn': 'با VPN',
    'speedtest.modeAria': 'نوع تست سرعت',
    'speedtest.gaugeAria': 'نمودار سرعت',
    'speedtest.pinging': 'در حال اندازه‌گیری پینگ…',
    'speedtest.downloading': 'تست دانلود…',
    'speedtest.uploading': 'تست آپلود…',
    'speedtest.vpnDisabledHint': 'برای تست با VPN، اول اتصال را برقرار کنید',
    'speedtest.badgeDirect': 'مستقیم',
    'speedtest.badgeVpn': 'از طریق VPN',
    'speedtest.done': 'تست سرعت تمام شد',
    'speedtest.err.generic': 'تست سرعت ناموفق بود',
    'speedtest.err.speedtest-ping-failed': 'اتصال به سرور تست برقرار نشد؛ اینترنت را بررسی کنید',
    'speedtest.err.speedtest-download-failed': 'تست دانلود ناموفق بود',
    'speedtest.err.speedtest-upload-failed': 'تست آپلود ناموفق بود',
    'speedtest.err.proxy-connect-failed': 'اتصال از طریق VPN برقرار نشد؛ مطمئن شوید VPN روشن است',
    'speedtest.err.aborted': 'تست سرعت لغو شد',
    'speedtest.err.not-connected': 'برای تست با VPN، اول اتصال را برقرار کنید',
    'speedtest.err.busy': 'یک تست در حال اجراست؛ لطفاً صبر کنید',
    'speedtest.server': 'سرور',
    'speedtest.usage': 'حجم',
    'apps.title': 'اپ‌های VPN',
    'apps.subtitle': 'انتخاب کن کدام برنامه‌ها از VPN رد شوند؛ ترافیک بقیه‌ی برنامه‌ها مستقیم می‌ماند',
    'apps.searchPlaceholder': 'بازی یا برنامه مورد نظرت رو انتخاب کن',
    'apps.searchAria': 'جست‌وجوی برنامه یا بازی',
    'apps.noResults': 'برنامه‌ای با این نام پیدا نشد',
    'apps.gridAria': 'انتخاب برنامه‌ها',
    'apps.empty': 'حداقل یک اپ را انتخاب کن',
    'apps.note': 'یوتیوب و توییچ بر اساس دامنه مسیردهی می‌شوند و در هر مرورگری کار می‌کنند؛ بقیه‌ی برنامه‌ها و بازی‌ها بر اساس پردازه‌ی ویندوز مسیردهی می‌شوند.',
    'apps.next': 'بزن بریم',
    'apps.back': 'بازگشت',
    'apps.connectBest': 'بهترینو وصل شو',
    'apps.connecting': 'در حال انتخاب بهترین سرور…',
    'apps.you': 'تو',
    'apps.vpnEntry': 'ورودی VPN',
    'apps.otherApps': 'بقیه‌ی برنامه‌ها',
    'apps.viaVpn': 'از طریق VPN',
    'apps.direct': 'مستقیم',
    'apps.primaryAuto': 'سرور فعال',
    'apps.noServer': 'سروری انتخاب نشده',
    'apps.directHint': 'بدون VPN',
    'apps.restDirectHint': 'فقط اپ‌های انتخاب‌شده از VPN رد می‌شوند',
    'apps.restProxyHint': 'بقیه‌ی برنامه‌ها هم از همین ورودی VPN رد می‌شوند',
    'apps.subHint': 'سریع‌ترین سرور این اشتراک',
    'apps.headingGeneral': 'عمومی',
    'apps.headingServers': 'سرورها',
    'apps.headingSubs': 'اشتراک‌ها',
    'apps.bestToast': 'به {name} وصل شد ({ms} میلی‌ثانیه)',
    'apps.connectedToast': 'اتصال برقرار شد',
    'apps.routeMenuAria': 'انتخاب مسیر {name}',
    'apps.diagramAria': 'نقشه‌ی مسیر برنامه‌ها',
    'apps.needAdmin': 'برای تونل و مسیردهی اپ‌ها به دسترسی مدیر نیاز است',
    'apps.elevateBtn': 'راه‌اندازی با دسترسی مدیر',
    'apps.adminOk': 'دسترسی مدیر',
    'apps.adminNo': 'بدون دسترسی مدیر',
    'apps.aria': 'حالت اپ‌های انتخابی',
    'apps.elevating': 'برنامه با دسترسی مدیر دوباره راه‌اندازی می‌شود…',
    'apps.discord': 'Discord',
    'apps.spotify': 'Spotify',
    'apps.telegram': 'Telegram',
    'apps.whatsapp': 'WhatsApp',
    'apps.youtube': 'YouTube',
    'apps.twitch': 'Twitch',
    'apps.steam': 'Steam',
    'apps.riot': 'Riot Client',
    'apps.epic': 'Epic Games',
    'apps.cs2': 'Counter-Strike 2',
    'apps.dota2': 'Dota 2',
    'apps.lol': 'League of Legends',
    'apps.valorant': 'Valorant',
    'apps.wow': 'World of Warcraft',
    'apps.poe': 'Path of Exile',
    'apps.battlefield': 'Battlefield',
    'apps.apex': 'Apex Legends',
    'apps.pubg': 'PUBG',
    'apps.gta5': 'GTA V',
    'apps.fortnite': 'Fortnite',
    'apps.roblox': 'Roblox',
    'apps.rust': 'Rust',
    'apps.xbox': 'Xbox',
    'apps.ea': 'EA App',
    'apps.arcraiders': 'ARC Raiders',
    'apps.ubisoft': 'Ubisoft Connect',
    'status.disconnected': 'قطع',
    'status.connecting': 'در حال اتصال',
    'status.connected': 'متصل',
    'status.error': 'خطا',
    'hero.sub.disconnected': 'برای شروع، دکمه اتصال را بزنید',
    'hero.sub.connecting': 'در حال اتصال به سرور',
    'hero.sub.connected': 'اتصال برقرار است؛ پروکسی سیستم فعال شد',
    'hero.sub.connectedPlain': 'اتصال برقرار است',
    'hero.sub.error': 'اتصال ناموفق بود؛ دوباره تلاش کنید',
    'hero.meta.none': 'سروری انتخاب نشده است',
    'hero.meta.selected': 'سرور فعال: {name}',
    'action.connect': 'اتصال',
    'action.disconnect': 'قطع',
    'action.retry': 'تلاش دوباره',
    'action.connecting': 'در حال اتصال',
    'stats.up': 'آپلود',
    'stats.down': 'دانلود',
    'stats.latency': 'تأخیر',
    'stats.session': 'این اتصال',
    'stats.title': 'ترافیک اتصال',
    'stats.feed.disconnected': 'بدون اتصال',
    'stats.feed.connecting': 'در حال اتصال',
    'stats.feed.waiting': 'منتظر آمار',
    'stats.feed.live': 'ترافیک زنده',
    'stats.feed.idle': 'بدون ترافیک',
    'stats.feed.stale': 'آمار قطع شده',
    'stats.feed.unavailable': 'آمار در دسترس نیست',
    'stats.hint.disconnected': 'وصل شو تا سرعت آپلود و دانلود رو ببینی.',
    'stats.hint.connecting': 'بعد از اتصال، آمار ترافیک اینجا نمایش داده می‌شه.',
    'stats.hint.waiting': 'وصلی؛ منتظر اولین آمار ترافیک هستیم.',
    'stats.hint.live': 'سرعت فعلی ترافیکی که از VPN رد می‌شه.',
    'stats.hint.idle': 'وصلی؛ یک سایت یا اپ رو با VPN باز کن تا ترافیک رو ببینی.',
    'stats.hint.idleProxy': 'ترافیکی به KTG نمی‌رسد. اگر کروم پروکسی ویندوز را دور می‌زند، حالت تونل کامل سیستم را در تنظیمات روشن کن و دوباره وصل شو.',
    'stats.hint.manual': 'پروکسی سیستم خاموشه؛ پروکسی اپت رو روی {address} تنظیم کن.',
    'stats.hint.stale': 'آمار تازه نرسیده؛ منتظر وصل شدن دوباره آمار هستیم.',
    'stats.hint.unavailable': 'این حالت اتصال، آمار سرعت رو گزارش نمی‌کنه.',
    'servers.title': 'سرورها',
    'servers.emptyTitle': 'هنوز سروری نداری',
    'servers.emptyHint': 'لینک کانفیگ را پیست کنید یا از لینک اشتراک، سرور بگیرید.',
    'servers.emptyCta': 'افزودن کانفیگ',
    'servers.delete': 'حذف سرور',
    'servers.selected': 'انتخاب‌شده',
    'servers.pingRefresh': 'اندازه‌گیری پینگ همه سرورها',
    'servers.pingTimeout': 'بدون پاسخ',
    'update.ready': 'به‌روزرسانی آماده نصب',
    'import.title': 'افزودن کانفیگ',
    'import.tabLinks': 'لینک',
    'import.tabSub': 'اشتراک',
    'import.tabManual': 'دستی',
    'import.linksLabel': 'لینک‌های کانفیگ (هر خط یک لینک)',
    'import.subLabel': 'لینک اشتراک',
    'import.add': 'افزودن',
    'import.fetch': 'دریافت',
    'toast.addedOne': 'یک کانفیگ اضافه شد',
    'toast.addedMany': '{n} کانفیگ اضافه شد',
    'toast.failed': '{n} لینک نامعتبر بود',
    'toast.addedFailed': '{a} کانفیگ اضافه شد، {b} لینک نامعتبر بود',
    'toast.removed': 'کانفیگ حذف شد',
    'toast.refreshed': 'اشتراک به‌روزرسانی شد',
    'toast.subRemoved': 'اشتراک حذف شد',
    'delete.confirm': 'حذف؟',
    'sub.delete': 'حذف اشتراک',
    'sub.refresh': 'به‌روزرسانی اشتراک',
    'sub.empty': 'هنوز اشتراکی نداری',
    'manual.type': 'نوع پروتکل',
    'manual.server': 'آدرس سرور',
    'manual.port': 'پورت',
    'manual.password': 'رمز (UUID یا پسورد)',
    'manual.method': 'روش رمزنگاری',
    'manual.plugin': 'افزونه',
    'manual.pluginOpts': 'تنظیمات افزونه',
    'manual.security': 'امنیت',
    'manual.secNone': 'بدون TLS',
    'manual.sni': 'SNI',
    'manual.fingerprint': 'اثر انگشت uTLS',
    'manual.pbk': 'کلید عمومی Reality',
    'manual.sid': 'Short ID',
    'manual.insecure': 'پذیرش گواهی نامعتبر (insecure)',
    'manual.network': 'شبکه',
    'manual.path': 'مسیر (Path)',
    'manual.host': 'هدر Host',
    'manual.serviceName': 'نام سرویس gRPC',
    'manual.flow': 'Flow (فقط VLESS)',
    'manual.flowNone': 'بدون flow',
    'manual.name': 'نام دلخواه',
    'settings.title': 'تنظیمات',
    'settings.autoProxy': 'پروکسی سیستم',
    'settings.autoProxyHint': 'با اتصال، پروکسی ویندوز خودکار تنظیم و پس از قطع، آزاد می‌شود',
    'settings.closeToTray': 'بستن به system tray',
    'settings.closeToTrayHint': 'با بستن پنجره، برنامه در کنار ساعت ویندوز باقی می‌ماند',
    'settings.animations': 'انیمیشن‌ها',
    'settings.animationsHint': 'حرکت و جلوه‌های زنده در رابط کاربری',
    'settings.speedUnit': 'واحد نمایش سرعت',
    'settings.speedUnitHint': 'سرعت تست و کارت‌های نتیجه با این واحد نشان داده می‌شوند',
    'unit.mbps': 'Mbps',
    'unit.kbs': 'KB/s',
    'unit.mbs': 'MB/s',
    'unit.gbs': 'GB/s',
    'settings.tun': 'تونل کامل سیستم',
    'settings.tunHint': 'همه ترافیک ویندوز از تونل عبور می‌کند؛ نیاز به دسترسی مدیر',
    'settings.engine': 'هسته تونل',
    'settings.protocol': 'پروتکل اتصال',
    'settings.localDns': 'دی‌ان‌اس داخل تونل',
    'settings.localDnsHint': 'درخواست‌های دی‌ان‌اس از تونل رد شوند',
    'settings.selection': 'انتخاب پروتکل',
    'engine.singbox': 'سینگ‌باکس',
    'engine.xray': 'زری تون',
    'engine.tun2proxy': 'تون‌توپروکسی',
    'selection.manual': 'دستی',
    'selection.auto': 'خودکار',
    'err.tun-elevation': 'برای تونل کامل، در تنظیمات روی «اجرای برنامه با دسترسی مدیر» بزن',
    'err.no-reachable-link': 'هیچ لینکی از این سرور پاسخ نداد',
    'err.engine-unsupported': 'این پروتکل با هسته انتخابی کار نمی‌کند',
    'settings.mixedPort': 'پورت پروکسی (SOCKS/HTTP)',
    'settings.clashPort': 'پورت API داخلی',
    'settings.mixedPortErr': 'پورت پروکسی نامعتبر است',
    'settings.clashPortErr': 'پورت API نامعتبر است',
    'logs.title': 'لاگ‌ها',
    'logs.clear': 'پاک کردن',
    'aria.traffic': 'ترافیک',
    'aria.importMethod': 'روش افزودن',
    'aria.warpMode': 'روش اتصال Warp',
    'aria.type': 'نوع پروتکل',
    'aria.security': 'امنیت',
    'aria.network': 'شبکه',
    'aria.flow': 'Flow',
    'aria.mainMenu': 'منوی اصلی',
    'aria.winMin': 'کوچک‌کردن پنجره',
    'aria.winMax': 'بیشینه‌سازی پنجره',
    'aria.winRestore': 'بازگرداندن اندازهٔ پنجره',
    'aria.winClose': 'بستن پنجره',
    'err.no-profile': 'اول یک سرور انتخاب کنید',
    'err.start-timeout': 'هسته VPN به موقع آماده نشد؛ لاگ‌ها را ببینید',
    'err.already-running': 'هسته در حال اجراست',
    'err.bad-url': 'لینک اشتراک معتبر نیست',
    'err.empty': 'پاسخ اشتراک خالی بود',
    'err.clash-unsupported': 'اشتراک از نوع Clash است و فعلاً پشتیبانی نمی‌شود',
    'err.no-supported-links': 'لینک پشتیبانی‌شده‌ای در اشتراک نبود',
    'err.subHttp': 'دریافت اشتراک ناموفق بود ({code})',
    'err.bad-type': 'نوع پروتکل نامعتبر است',
    'err.bad-server': 'آدرس سرور را وارد کنید',
    'err.bad-port': 'پورت باید عددی بین 1 و 65535 باشد',
    'err.bad-uuid': 'UUID را وارد کنید',
    'err.bad-password': 'رمز را وارد کنید',
    'err.bad-method': 'روش رمزنگاری را وارد کنید',
    'err.bad-pbk': 'کلید عمومی Reality لازم است',
    'err.bad-service-name': 'نام سرویس gRPC را وارد کنید',
    'err.generic': 'عملیات ناموفق بود',
    'err.portField': 'پورت نامعتبر است',
    'err.update-timeout': 'اتصال به سرور آپدیت طول کشید',
    'err.checksum-mismatch': 'فایل دانلودشده سالم نبود؛ دوباره تلاش کن',
    'err.redirect-limit': 'مسیر دانلود نامعتبر بود',
    'update.checking': 'در حال بررسی به‌روزرسانی…',
    'update.available': 'نسخه جدید v{version} در دسترس است',
    'update.availableSub': 'همین حالا دانلود و نصب کن، یا از مرورگر دریافت کن.',
    'update.download': 'دانلود و نصب',
    'update.installNow': 'نصب و راه‌اندازی مجدد',
    'update.direct': 'دانلود از مرورگر',
    'update.retry': 'چک مجدد',
    'update.current': 'آخرین نسخه را داری',
    'update.error': 'بررسی به‌روزرسانی ناموفق بود',
    'update.errorSub': 'نتوانست به سرور آپدیت وصل شود. اگر VPN روشن است، «دانلود از مرورگر» را امتحان کن.',
    'update.downloading': 'در حال دانلود {percent}٪…',
    'update.downloadingSub': 'لطفاً صبر کن؛ دانلود ممکن است چند دقیقه طول بکشد.',
    'update.installing': 'در حال نصب…',
    'update.installingSub': 'برنامه به‌طور خودکار بسته می‌شود.',
    'update.checkBtn': 'بررسی به‌روزرسانی',
    'update.title': 'به‌روزرسانی برنامه',
    'update.details': 'جزئیات',
    'update.state.available': 'در دسترس',
    'update.state.checking': 'در حال بررسی',
    'update.state.current': 'به‌روز',
    'update.state.downloading': 'در حال دانلود',
    'update.state.installing': 'در حال نصب',
    'update.state.error': 'خطا',
    'update.state.dev': 'نسخه توسعه',
    'update.state.unknown': 'نامشخص',
    'update.dev': 'نسخهٔ توسعه',
    'update.devSub': 'برنامه از سورس اجرا می‌شود و بررسی خودکار به‌روزرسانی خاموش است. برای دیدن وضعیت، نسخهٔ نصب‌شده را اجرا کن.',
    'update.unknownTitle': 'وضعیت به‌روزرسانی مشخص نیست',
    'update.unknownSub': 'برای بررسی نسخهٔ جدید، «بررسی به‌روزرسانی» را بزن.',
    'update.currentSub': 'نسخهٔ نصب‌شده به‌روز است.',
    'update.currentVersion': 'نسخهٔ فعلی',
    'update.latestVersion': 'نسخهٔ جدید',
    'update.published': 'انتشار {date}',
    'update.fileSize': 'حجم فایل {size}',
    'update.notes': 'تغییرات این نسخه',
    'update.progress': 'پیشرفت دانلود',
    'update.connCount': '{n} اتصال موازی',
    'update.downloaded': 'دانلودشده',
    'update.speed': 'سرعت',
    'update.eta': 'زمان باقی‌مانده',
    'update.etaSec': '{s} ثانیه',
    'update.etaMin': '{m} دقیقه و {s} ثانیه',
    'update.portableNote': 'نسخهٔ پرتابل به‌صورت خودکار نصب نمی‌شود؛ فایل جدید را از مرورگر دانلود کن.',
    'update.fastNote': 'دانلود با چند اتصال موازی انجام می‌شود و در صورت قطعی، از همان‌جا ادامه پیدا می‌کند.',
    'update.errorDetail': 'جزئیات خطا: {message}',
    'err.download-aborted': 'دانلود به‌روزرسانی لغو شد',
    'err.download-incomplete': 'دانلود کامل نشد؛ دوباره تلاش کن',
    'err.download-size-mismatch': 'حجم فایل دانلودشده درست نبود؛ دوباره تلاش کن',
    'warp.enable': 'حالت Warp',
    'warp.enableHint': 'اتصال از طریق شبکه Cloudflare Warp؛ بدون نیاز به سرور شخصی',
    'warp.aria': 'فعال‌سازی Warp',
    'warp.mode': 'روش اتصال Warp',
    'warp.modeWarp': 'عادی (UDP)',
    'warp.modeWarpServer': 'از طریق سرور شما',
    'warp.modeWarpPlus': 'وارد-پلاس',
    'warp.modePsiphon': 'سایفون',
    'warp.country': 'کشور سایفون',
    'warp.hintWireguard': 'مستقیم به کلادفلر؛ اگر UDP بلاک باشد پورت‌های جایگزین خودکار امتحان می‌شوند',
    'warp.hintWarpserver': 'هندشیک وایرگارد داخل تونل TCP سرور خودت رد می‌شود؛ حتی وقتی UDP کامل بلاک است کار می‌کند',
    'warp.hintWarpplus': 'اسکن خودکار آی‌پی و پورت‌های سالم کلادفلر؛ کانفیگ Warp را خودش می‌سازد',
    'warp.hintPsiphon': 'سایفون روی تونل Warp سوار می‌شود؛ برای تغییر لوکیشن خروجی',
    'warp.status.off': 'با فعال‌سازی، کانفیگ Warp ساخته و به سرورها اضافه می‌شود',
    'warp.status.registered': 'حساب Warp ساخته شده؛ کلید را بزنید تا فعال شود',
    'warp.status.active': 'فعال؛ ترافیک از شبکه Warp عبور می‌کند',
    'warp.status.activeServer': 'فعال؛ سرور: {server}',
    'warp.status.registering': 'در حال ساخت کانفیگ Warp…',
    'warp.toast.on': 'Warp فعال شد',
    'warp.toast.off': 'Warp غیرفعال شد',
    'theme.blue': 'آبی مشکی',
    'theme.red': 'قرمز مشکی',
    'theme.purple': 'بنفش مشکی',
    'theme.green': 'سبز مشکی',
    'theme.cyan': 'فیروزه‌ای مشکی',
    'theme.amber': 'نارنجی مشکی',
    'theme.rose': 'صورتی مشکی',
    'settings.theme': 'پوسته برنامه',
    'settings.backup': 'پشتیبان‌گیری',
    'settings.backupExport': 'دانلود پشتیبان',
    'settings.backupImport': 'آپلود پشتیبان',
    'settings.backupHint': 'خروجی از سرورها و اشتراک‌ها بگیرید یا فایل پشتیبان قبلی را برگردانید.',
    'settings.version': 'نسخه برنامه',
    'toast.backupExported': 'پشتیبان ذخیره شد',
    'toast.backupImported': '{n} سرور از پشتیبان اضافه شد',
    'toast.backupNone': 'چیز جدیدی در فایل پشتیبان نبود',
    'err.warp-api': 'ثبت‌نام Warp ناموفق بود (کد {code})',
    'err.warp-network': 'اتصال به سرور Warp برقرار نشد؛ اینترنت یا پروکسی را بررسی کنید',
    'err.warp-timeout': 'پاسخ سرور Warp طول کشید؛ دوباره تلاش کنید',
    'err.warp-response': 'پاسخ Warp معتبر نبود؛ دوباره تلاش کنید',
    'err.warp-not-registered': 'اول حساب Warp ساخته شود',
    'err.warp-plus-missing': 'فایل warp-plus پیدا نشد؛ دوباره برنامه را نصب کنید',
    'err.warp-plus-timeout': 'تونل Warp/سایفون به موقع آماده نشد؛ دوباره تلاش کنید یا حالت دیگری را امتحان کنید',
    'err.warp-no-endpoint': 'هیچ پورت از endpoints کلادفلر پاسخ نداد؛ حالت «از طریق سرور شما» یا سایفون را امتحان کنید',
    'err.warp-no-upstream': 'برای این حالت اول یک سرور (لینک یا اشتراک) اضافه کنید',
    'err.appvpn-no-apps': 'حداقل یک اپ را انتخاب کن',
    'err.appvpn-no-route': 'حداقل یک اپ یا بقیه‌ی برنامه‌ها باید از VPN رد شوند',
    'err.appvpn-elevation': 'این حالت به دسترسی مدیر نیاز دارد؛ دکمه «راه‌اندازی با دسترسی مدیر» را بزن',
    'err.tun2proxy-failed': 'هسته tun2proxy اجرا نشد؛ نصب برنامه را بررسی کنید یا هسته دیگری را انتخاب کنید',
    'err.elevation-failed': 'راه‌اندازی مجدد با دسترسی مدیر انجام نشد؛ درخواست دسترسی را تأیید کنید',
    'err.bad-backup': 'فایل پشتیبان معتبر نیست'
  },
  en: {
    'nav.home': 'Home',
    'nav.servers': 'Servers',
    'nav.import': 'Add config',
    'nav.apps': 'Apps',
    'nav.settings': 'Settings',
    'nav.logs': 'Logs',
    'nav.speedtest': 'Speed test',
    'nav.update': 'Update',
    'speedtest.title': 'Speed test',
    'speedtest.ready': 'Ready to test',
    'speedtest.start': 'Start test',
    'speedtest.again': 'Test again',
    'speedtest.running': 'Testing…',
    'speedtest.cancel': 'Cancel test',
    'speedtest.ping': 'Ping',
    'speedtest.download': 'Download',
    'speedtest.upload': 'Upload',
    'speedtest.direct': 'Without VPN',
    'speedtest.viaVpn': 'Via VPN',
    'speedtest.modeAria': 'Speed test mode',
    'speedtest.gaugeAria': 'Speed gauge',
    'speedtest.pinging': 'Measuring ping…',
    'speedtest.downloading': 'Testing download…',
    'speedtest.uploading': 'Testing upload…',
    'speedtest.vpnDisabledHint': 'Connect first to test through the VPN',
    'speedtest.badgeDirect': 'Direct',
    'speedtest.badgeVpn': 'Via VPN',
    'speedtest.done': 'Speed test finished',
    'speedtest.err.generic': 'Speed test failed',
    'speedtest.err.speedtest-ping-failed': 'Could not reach the test server; check your internet',
    'speedtest.err.speedtest-download-failed': 'Download test failed',
    'speedtest.err.speedtest-upload-failed': 'Upload test failed',
    'speedtest.err.proxy-connect-failed': 'Connection through the VPN failed; make sure the VPN is on',
    'speedtest.err.aborted': 'Speed test cancelled',
    'speedtest.err.not-connected': 'Connect first to test through the VPN',
    'speedtest.err.busy': 'A test is already running; please wait',
    'speedtest.server': 'Server',
    'speedtest.usage': 'Data',
    'apps.title': 'VPN apps',
    'apps.subtitle': 'Pick which programs ride the VPN; everything else stays on your direct connection',
    'apps.searchPlaceholder': 'Pick the game or app you want',
    'apps.searchAria': 'Search apps and games',
    'apps.noResults': 'No app matches this name',
    'apps.gridAria': 'App selection',
    'apps.empty': 'Select at least one app',
    'apps.note': 'YouTube and Twitch are routed by domain and work in any browser; other apps and games are routed by their Windows processes.',
    'apps.next': "Let's go",
    'apps.back': 'Back',
    'apps.connectBest': 'Connect to the best',
    'apps.connecting': 'Picking the best server…',
    'apps.you': 'You',
    'apps.vpnEntry': 'VPN entry',
    'apps.otherApps': 'Other apps',
    'apps.viaVpn': 'Via VPN',
    'apps.direct': 'Direct',
    'apps.primaryAuto': 'Active server',
    'apps.noServer': 'No server selected',
    'apps.directHint': 'No VPN',
    'apps.restDirectHint': 'Only the selected apps ride the VPN',
    'apps.restProxyHint': 'Other apps ride the same VPN entry too',
    'apps.subHint': 'Fastest server in this subscription',
    'apps.headingGeneral': 'General',
    'apps.headingServers': 'Servers',
    'apps.headingSubs': 'Subscriptions',
    'apps.bestToast': 'Connected via {name} ({ms} ms)',
    'apps.connectedToast': 'Connected',
    'apps.routeMenuAria': 'Pick route for {name}',
    'apps.diagramAria': 'App routing map',
    'apps.needAdmin': 'The tunnel and per-app routing need administrator rights',
    'apps.elevateBtn': 'Run as administrator',
    'apps.adminOk': 'admin',
    'apps.adminNo': 'no admin',
    'apps.aria': 'Selected-apps mode',
    'apps.elevating': 'Restarting with administrator rights…',
    'apps.discord': 'Discord',
    'apps.spotify': 'Spotify',
    'apps.telegram': 'Telegram',
    'apps.whatsapp': 'WhatsApp',
    'apps.youtube': 'YouTube',
    'apps.twitch': 'Twitch',
    'apps.steam': 'Steam',
    'apps.riot': 'Riot Client',
    'apps.epic': 'Epic Games',
    'apps.cs2': 'Counter-Strike 2',
    'apps.dota2': 'Dota 2',
    'apps.lol': 'League of Legends',
    'apps.valorant': 'Valorant',
    'apps.wow': 'World of Warcraft',
    'apps.poe': 'Path of Exile',
    'apps.battlefield': 'Battlefield',
    'apps.apex': 'Apex Legends',
    'apps.pubg': 'PUBG',
    'apps.gta5': 'GTA V',
    'apps.fortnite': 'Fortnite',
    'apps.roblox': 'Roblox',
    'apps.rust': 'Rust',
    'apps.xbox': 'Xbox',
    'apps.ea': 'EA App',
    'apps.arcraiders': 'ARC Raiders',
    'apps.ubisoft': 'Ubisoft Connect',
    'status.disconnected': 'Disconnected',
    'status.connecting': 'Connecting',
    'status.connected': 'Connected',
    'status.error': 'Error',
    'hero.sub.disconnected': 'Press the button to connect',
    'hero.sub.connecting': 'Connecting to server',
    'hero.sub.connected': 'Connected; system proxy is enabled',
    'hero.sub.connectedPlain': 'Connected',
    'hero.sub.error': 'Connection failed; try again',
    'hero.meta.none': 'No server selected',
    'hero.meta.selected': 'Active server: {name}',
    'action.connect': 'Connect',
    'action.disconnect': 'Disconnect',
    'action.retry': 'Retry',
    'action.connecting': 'Connecting',
    'stats.up': 'Upload',
    'stats.down': 'Download',
    'stats.latency': 'Latency',
    'stats.session': 'This session',
    'stats.title': 'Connection traffic',
    'stats.feed.disconnected': 'Offline',
    'stats.feed.connecting': 'Connecting',
    'stats.feed.waiting': 'Waiting for readings',
    'stats.feed.live': 'Live traffic',
    'stats.feed.idle': 'No traffic right now',
    'stats.feed.stale': 'Readings interrupted',
    'stats.feed.unavailable': 'Readings unavailable',
    'stats.hint.disconnected': 'Connect to see your upload and download speeds.',
    'stats.hint.connecting': 'Traffic readings will appear once the connection is ready.',
    'stats.hint.waiting': 'Connected. Waiting for the first traffic reading.',
    'stats.hint.live': 'Current speed of traffic passing through this VPN.',
    'stats.hint.idle': 'Connected. Open a site or app through the VPN to see traffic.',
    'stats.hint.idleProxy': 'No traffic is reaching KTG. If Chrome is bypassing the Windows proxy, enable System-wide TUN in Settings and reconnect.',
    'stats.hint.manual': 'System proxy is off. Set your app’s proxy to {address} to use this connection.',
    'stats.hint.stale': 'No recent readings. Waiting for the traffic feed to recover.',
    'stats.hint.unavailable': 'Speed readings are not reported by this connection mode.',
    'servers.title': 'Servers',
    'servers.emptyTitle': 'No servers yet',
    'servers.emptyHint': 'Paste config links or import a subscription below.',
    'servers.emptyCta': 'Add config',
    'servers.delete': 'Delete server',
    'servers.selected': 'selected',
    'servers.pingRefresh': 'Test ping for all servers',
    'servers.pingTimeout': 'No reply',
    'update.ready': 'Update ready to install',
    'import.title': 'Add config',
    'import.tabLinks': 'Links',
    'import.tabSub': 'Subscription',
    'import.tabManual': 'Manual',
    'import.linksLabel': 'Config links (one per line)',
    'import.subLabel': 'Subscription URL',
    'import.add': 'Add',
    'import.fetch': 'Fetch',
    'toast.addedOne': 'Config added',
    'toast.addedMany': '{n} configs added',
    'toast.failed': '{n} invalid link(s)',
    'toast.addedFailed': '{a} config(s) added, {b} invalid link(s)',
    'toast.removed': 'Config removed',
    'toast.refreshed': 'Subscription updated',
    'toast.subRemoved': 'Subscription removed',
    'delete.confirm': 'Delete?',
    'sub.delete': 'Delete subscription',
    'sub.refresh': 'Refresh subscription',
    'sub.empty': 'No subscriptions yet',
    'manual.type': 'Protocol type',
    'manual.server': 'Server address',
    'manual.port': 'Port',
    'manual.password': 'Secret (UUID or password)',
    'manual.method': 'Encryption method',
    'manual.plugin': 'Plugin',
    'manual.pluginOpts': 'Plugin options',
    'manual.security': 'Security',
    'manual.secNone': 'No TLS',
    'manual.sni': 'SNI',
    'manual.fingerprint': 'uTLS fingerprint',
    'manual.pbk': 'Reality public key',
    'manual.sid': 'Short ID',
    'manual.insecure': 'Allow invalid certificate (insecure)',
    'manual.network': 'Network',
    'manual.path': 'Path',
    'manual.host': 'Host header',
    'manual.serviceName': 'gRPC service name',
    'manual.flow': 'Flow (VLESS only)',
    'manual.flowNone': 'No flow',
    'manual.name': 'Display name',
    'settings.title': 'Settings',
    'settings.autoProxy': 'System proxy',
    'settings.autoProxyHint': 'Windows proxy is set on connect and released on disconnect',
    'settings.closeToTray': 'Close to system tray',
    'settings.closeToTrayHint': 'Closing the window keeps the app running next to the clock',
    'settings.animations': 'Animations',
    'settings.animationsHint': 'Motion and live effects in the interface',
    'settings.speedUnit': 'Speed unit',
    'settings.speedUnitHint': 'Speed in the test and result tiles is shown in this unit',
    'unit.mbps': 'Mbps',
    'unit.kbs': 'KB/s',
    'unit.mbs': 'MB/s',
    'unit.gbs': 'GB/s',
    'settings.tun': 'System-wide TUN',
    'settings.tunHint': 'All Windows traffic goes through the tunnel; needs administrator rights',
    'settings.engine': 'Tunnel engine',
    'settings.protocol': 'Connection protocol',
    'settings.localDns': 'Use local DNS',
    'settings.localDnsHint': 'Resolve DNS through the tunnel',
    'settings.selection': 'Protocol choice',
    'engine.singbox': 'Sing-box',
    'engine.xray': 'Xray TUN',
    'engine.tun2proxy': 'tun2proxy',
    'selection.manual': 'Manual',
    'selection.auto': 'Auto',
    'err.tun-elevation': 'For TUN mode, press "Run as administrator" in Settings',
    'err.no-reachable-link': 'No link for this server responded',
    'err.engine-unsupported': 'This protocol cannot run on the selected core',
    'settings.mixedPort': 'Proxy port (SOCKS/HTTP)',
    'settings.clashPort': 'Internal API port',
    'settings.mixedPortErr': 'Invalid proxy port',
    'settings.clashPortErr': 'Invalid API port',
    'logs.title': 'Logs',
    'logs.clear': 'Clear',
    'aria.traffic': 'Traffic',
    'aria.importMethod': 'Import method',
    'aria.warpMode': 'Warp transport',
    'aria.type': 'Protocol type',
    'aria.security': 'Security',
    'aria.network': 'Network',
    'aria.flow': 'Flow',
    'aria.mainMenu': 'Main menu',
    'aria.winMin': 'Minimize window',
    'aria.winMax': 'Maximize window',
    'aria.winRestore': 'Restore window size',
    'aria.winClose': 'Close window',
    'err.no-profile': 'Select a server first',
    'err.start-timeout': 'Core did not start in time; check logs',
    'err.already-running': 'Core is already running',
    'err.bad-url': 'Subscription URL is not valid',
    'err.empty': 'Subscription response was empty',
    'err.clash-unsupported': 'Clash-format subscriptions are not supported yet',
    'err.no-supported-links': 'No supported links in subscription',
    'err.subHttp': 'Fetching subscription failed ({code})',
    'err.bad-type': 'Invalid protocol type',
    'err.bad-server': 'Enter the server address',
    'err.bad-port': 'Port must be a number between 1 and 65535',
    'err.bad-uuid': 'Enter the UUID',
    'err.bad-password': 'Enter the secret',
    'err.bad-method': 'Enter the encryption method',
    'err.bad-pbk': 'Reality public key is required',
    'err.bad-service-name': 'Enter the gRPC service name',
    'err.generic': 'Operation failed',
    'err.portField': 'Invalid port',
    'err.update-timeout': 'Update server connection timed out',
    'err.checksum-mismatch': 'Downloaded file failed verification; try again',
    'err.redirect-limit': 'Invalid download path',
    'update.checking': 'Checking for updates…',
    'update.available': 'New version v{version} is available',
    'update.availableSub': 'Download & install now, or get it from your browser.',
    'update.download': 'Download & Install',
    'update.installNow': 'Install & Restart',
    'update.direct': 'Open in browser',
    'update.retry': 'Check again',
    'update.current': 'You are up to date',
    'update.error': 'Update check failed',
    'update.errorSub': 'Could not reach the update server. If your VPN is on, try "Open in browser".',
    'update.downloading': 'Downloading {percent}%…',
    'update.downloadingSub': 'Please wait; this may take a few minutes.',
    'update.installing': 'Installing…',
    'update.installingSub': 'The app will close automatically.',
    'update.checkBtn': 'Check for updates',
    'update.title': 'App update',
    'update.details': 'Details',
    'update.state.available': 'Available',
    'update.state.checking': 'Checking',
    'update.state.current': 'Up to date',
    'update.state.downloading': 'Downloading',
    'update.state.installing': 'Installing',
    'update.state.error': 'Error',
    'update.state.dev': 'Dev build',
    'update.state.unknown': 'Unknown',
    'update.dev': 'Development build',
    'update.devSub': 'The app is running from source, so automatic update checks are off. Run the installed build to see update status.',
    'update.unknownTitle': 'Update status unknown',
    'update.unknownSub': 'Press "Check for updates" to look for a new version.',
    'update.currentSub': 'Your installed version is up to date.',
    'update.currentVersion': 'Installed',
    'update.latestVersion': 'Latest',
    'update.published': 'Published {date}',
    'update.fileSize': 'File size {size}',
    'update.notes': "What's new",
    'update.progress': 'Download progress',
    'update.connCount': '{n} parallel connections',
    'update.downloaded': 'Downloaded',
    'update.speed': 'Speed',
    'update.eta': 'Time left',
    'update.etaSec': '{s}s',
    'update.etaMin': '{m}m {s}s',
    'update.portableNote': 'Portable builds cannot self-install; download the new file from your browser.',
    'update.fastNote': 'Downloads use multiple parallel connections and resume where they left off if the connection drops.',
    'update.errorDetail': 'Details: {message}',
    'err.download-aborted': 'Update download was cancelled',
    'err.download-incomplete': 'Download did not finish; try again',
    'err.download-size-mismatch': 'Downloaded file size was wrong; try again',
    'warp.enable': 'Warp mode',
    'warp.enableHint': 'Connect through the Cloudflare Warp network; no personal server needed',
    'warp.aria': 'Enable Warp',
    'warp.mode': 'Warp transport',
    'warp.modeWarp': 'Standard (UDP)',
    'warp.modeWarpServer': 'Via your server',
    'warp.modeWarpPlus': 'warp-plus',
    'warp.modePsiphon': 'Psiphon',
    'warp.country': 'Psiphon country',
    'warp.hintWireguard': 'Straight to Cloudflare; if UDP is blocked, alternate ports are tried automatically',
    'warp.hintWarpserver': 'The WireGuard handshake rides inside your own server\u2019s TCP tunnel; works even when UDP is fully blocked',
    'warp.hintWarpplus': 'Auto-scans healthy Cloudflare IPs and ports; builds its own Warp identity',
    'warp.hintPsiphon': 'Psiphon rides on top of the Warp tunnel; changes the exit location',
    'warp.status.off': 'Enabling creates a Warp config and adds it to your servers',
    'warp.status.registered': 'Warp account created; flip the switch to activate',
    'warp.status.active': 'Active; traffic goes through the Warp network',
    'warp.status.activeServer': 'Active; server: {server}',
    'warp.status.registering': 'Creating Warp config…',
    'warp.toast.on': 'Warp enabled',
    'warp.toast.off': 'Warp disabled',
    'theme.blue': 'Blue / Black',
    'theme.red': 'Red / Black',
    'theme.purple': 'Purple / Black',
    'theme.green': 'Green / Black',
    'theme.cyan': 'Cyan / Black',
    'theme.amber': 'Amber / Black',
    'theme.rose': 'Rose / Black',
    'settings.theme': 'Application theme',
    'settings.backup': 'Backup',
    'settings.backupExport': 'Download backup',
    'settings.backupImport': 'Upload backup',
    'settings.backupHint': 'Export your servers and subscriptions, or restore a previous backup file.',
    'settings.version': 'App version',
    'toast.backupExported': 'Backup saved',
    'toast.backupImported': '{n} server(s) imported from backup',
    'toast.backupNone': 'Nothing new in the backup file',
    'err.warp-api': 'Warp registration failed (code {code})',
    'err.warp-network': 'Could not reach the Warp server; check internet or proxy',
    'err.warp-timeout': 'The Warp server did not answer in time; try again',
    'err.warp-response': 'Invalid Warp response; try again',
    'err.warp-not-registered': 'A Warp account must be created first',
    'err.warp-plus-missing': 'warp-plus binary not found; reinstall the app',
    'err.warp-plus-timeout': 'The Warp/Psiphon tunnel did not get ready in time; retry or try another mode',
    'err.warp-no-endpoint': 'No Cloudflare endpoint port answered; try "Via your server" or Psiphon mode',
    'err.warp-no-upstream': 'Add a server (link or subscription) first for this mode',
    'err.appvpn-no-apps': 'Select at least one app',
    'err.appvpn-no-route': 'Route at least one app or the other apps through the VPN',
    'err.appvpn-elevation': 'This mode needs administrator rights; press "Run as administrator"',
    'err.tun2proxy-failed': 'The tun2proxy engine did not start; check the installation or pick another engine',
    'err.elevation-failed': 'Could not restart as administrator; approve the permission prompt',
    'err.bad-backup': 'The backup file is not valid'
  }
};

const state = {
  status: 'disconnected',
  profiles: [],
  selectedId: null,
  subscriptions: [],
  settings: {
    lang: 'fa', mixedPort: 2080, clashPort: 9090, autoProxy: true, theme: 'blue',
    closeToTray: true, animations: true, speedUnit: 'mbps', warpMode: 'wireguard',
    psiphonCountry: 'AT',
    tun: false, tunEngine: 'singbox', useLocalDns: true, selection: 'manual',
    appVpn: { enabled: false, apps: [], routes: {}, primary: 'auto', rest: 'direct' }
  },
  appCatalog: null,
  appRoutes: { groups: [], subscriptions: [] },
  appsStep: null,
  appsQuery: '',
  appsMenu: null,
  appsBusy: false,
  appsHint: false,
  pins: {},
  warp: { registered: false, enabled: false },
  version: '0.0.0',
  traffic: { up: 0, down: 0 },
  trafficSupported: true,
  trafficUpdatedAt: null,
  trafficHistory: [],
  sessionUsage: null,
  latency: null,
  pings: {},
  view: 'home',
  tab: 'links',
  elevated: false,
  manual: { type: 'vless', security: 'none', network: 'tcp', flow: 'none' },
  speedtest: {
    mode: 'direct', running: false, settling: false, stage: null, result: null,
    partial: null, error: null, server: null, testId: null
  }
};

const $ = (sel) => document.querySelector(sel);

function t(key, vars) {
  const lang = state.settings.lang === 'en' ? 'en' : 'fa';
  const dict = I18N[lang];
  let out = Object.prototype.hasOwnProperty.call(dict, key) ? dict[key] : key;
  if (vars) {
    for (const [k, v] of Object.entries(vars)) {
      out = out.replaceAll(`{${k}}`, String(v));
    }
  }
  return out;
}

function errText(message) {
  const raw = String(message || '');
  // IPC wraps thrown errors: "Error invoking remote method 'x': Error: code"
  const m = (raw.split(':').pop() || '').trim() || raw;
  if (/^http-\d+$/.test(m)) return t('err.subHttp', { code: m.slice(5) });
  const warpApi = /^warp-api-(\d+|unknown)$/.exec(m);
  if (warpApi) return t('err.warp-api', { code: warpApi[1] });
  if (I18N.fa[`err.${m}`]) return t(`err.${m}`);
  return t('err.generic');
}

function fmtSpeed(bytes) {
  const b = Number(bytes) || 0;
  if (b < 1024) return `${b} B/s`;
  if (b < 1048576) return `${(b / 1024).toFixed(1)} KB/s`;
  if (b < 1073741824) return `${(b / 1048576).toFixed(1)} MB/s`;
  return `${(b / 1073741824).toFixed(2)} GB/s`;
}

/* ---------- live traffic ---------- */

function fmtUsage(bytes) {
  if (!Number.isSafeInteger(bytes) || bytes < 0) return '—';
  const units = ['B', 'KB', 'MB', 'GB', 'TB', 'PB'];
  const unit = bytes > 0 ? Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1) : 0;
  return `${(bytes / 1024 ** unit).toFixed(unit ? 1 : 0)} ${units[unit]}`;
}

function receiveSessionUsage(usage) {
  if (usage === null) { state.sessionUsage = null; return; }
  if (!usage || !Number.isSafeInteger(usage.up) || !Number.isSafeInteger(usage.down)
    || usage.up < 0 || usage.down < 0) return;
  state.sessionUsage = { up: usage.up, down: usage.down };
}

const TRAFFIC_STALE_MS = 5000;
const TRAFFIC_HISTORY_LENGTH = 24;
let trafficConnectionStatus = null;

function resetTraffic() {
  state.traffic = { up: 0, down: 0 };
  state.trafficUpdatedAt = null;
  state.trafficHistory = [];
  state.latency = null;
  $('#stat-latency').textContent = '—';
  renderTrafficTrace();
}

// Cached references for the traffic panel: renderTraffic() runs every second
// (and on every stream sample), so it must never re-query the DOM or rebuild
// nodes whose content did not change.
const trafficUi = {
  ready: false, stats: null, statUp: null, statDown: null, dirUp: null, dirDown: null,
  badge: null, hint: null, hintSig: '', feed: '', traceUp: null, traceDown: null,
  barsUp: null, barsDown: null, sampleUp: null, sampleDown: null
};

function trafficRefs() {
  if (trafficUi.ready) return trafficUi;
  const stats = $('#stats');
  trafficUi.stats = stats;
  trafficUi.statUp = $('#stat-up');
  trafficUi.statDown = $('#stat-down');
  trafficUi.dirUp = stats ? stats.querySelector('[data-direction="up"]') : null;
  trafficUi.dirDown = stats ? stats.querySelector('[data-direction="down"]') : null;
  trafficUi.badge = $('#traffic-state');
  trafficUi.hint = $('#traffic-hint');
  trafficUi.traceUp = $('#trace-up');
  trafficUi.traceDown = $('#trace-down');
  trafficUi.ready = true;
  return trafficUi;
}

function trafficTraceBars(direction) {
  const ui = trafficRefs();
  const trace = direction === 'up' ? ui.traceUp : ui.traceDown;
  if (!trace) return null;
  const existing = direction === 'up' ? ui.barsUp : ui.barsDown;
  if (existing && existing.length === TRAFFIC_HISTORY_LENGTH && existing[0].parentNode === trace) return existing;
  const frag = document.createDocumentFragment();
  const bars = [];
  for (let i = 0; i < TRAFFIC_HISTORY_LENGTH; i++) {
    const bar = document.createElement('span');
    bar.style.setProperty('--sample', '0');
    bars.push(bar);
    frag.appendChild(bar);
  }
  trace.replaceChildren(frag);
  // NaN sentinels make the first paint write every bar even when the value is 0
  const samples = new Float32Array(TRAFFIC_HISTORY_LENGTH).fill(NaN);
  if (direction === 'up') { ui.barsUp = bars; ui.sampleUp = samples; } else { ui.barsDown = bars; ui.sampleDown = samples; }
  return bars;
}

function renderTrafficTrace() {
  const ui = trafficRefs();
  const history = state.trafficHistory;
  const len = history.length;
  for (const direction of ['up', 'down']) {
    const trace = direction === 'up' ? ui.traceUp : ui.traceDown;
    if (!trace) continue;
    if (!len) {
      if (trace.childElementCount) trace.replaceChildren();
      if (direction === 'up') { ui.barsUp = null; ui.sampleUp = null; } else { ui.barsDown = null; ui.sampleDown = null; }
      continue;
    }
    const bars = trafficTraceBars(direction);
    const samples = direction === 'up' ? ui.sampleUp : ui.sampleDown;
    let peak = 1;
    for (let i = 0; i < len; i++) {
      const v = history[i][direction];
      if (v > peak) peak = v;
    }
    const inv = 1 / peak;
    const offset = TRAFFIC_HISTORY_LENGTH - len;
    for (let i = 0; i < TRAFFIC_HISTORY_LENGTH; i++) {
      const hi = i - offset;
      const v = hi >= 0 ? history[hi][direction] * inv : 0;
      if (samples[i] === v) continue;
      samples[i] = v;
      bars[i].style.setProperty('--sample', v === 0 ? '0' : v.toFixed(3));
    }
  }
}

function renderTraffic() {
  const ui = trafficRefs();
  if (!ui.stats) return;
  let feed = state.status === 'connecting' ? 'connecting' : 'disconnected';
  if (state.status === 'connected') {
    if (!state.trafficSupported) feed = 'unavailable';
    else if (state.trafficUpdatedAt === null) feed = 'waiting';
    else if (performance.now() - state.trafficUpdatedAt > TRAFFIC_STALE_MS) feed = 'stale';
    else feed = state.traffic.up > 0 || state.traffic.down > 0 ? 'live' : 'idle';
  }
  const fresh = feed === 'live' || feed === 'idle';
  if (ui.feed !== feed) {
    ui.feed = feed;
    ui.stats.dataset.feed = feed;
    ui.stats.dataset.flowing = String(feed === 'live');
  }
  const upVal = fresh ? fmtSpeed(state.traffic.up) : '—';
  const downVal = fresh ? fmtSpeed(state.traffic.down) : '—';
  if (ui.statUp.textContent !== upVal) ui.statUp.textContent = upVal;
  if (ui.statDown.textContent !== downVal) ui.statDown.textContent = downVal;
  const upActive = String(fresh && state.traffic.up > 0);
  if (ui.dirUp.dataset.active !== upActive) ui.dirUp.dataset.active = upActive;
  const downActive = String(fresh && state.traffic.down > 0);
  if (ui.dirDown.dataset.active !== downActive) ui.dirDown.dataset.active = downActive;
  const label = t(`stats.feed.${feed}`);
  if (ui.badge.textContent !== label) ui.badge.textContent = label;
  const manual = feed === 'idle' && !state.settings.autoProxy && !state.settings.tun && !state.settings.appVpn?.enabled;
  const lang = state.settings.lang === 'en' ? 'en' : 'fa';
  const port = state.settings.mixedPort;
  const flags = `${lang}:${manual ? 'm' + port : ''}:${state.settings.tun ? 't' : ''}:${state.settings.appVpn?.enabled ? 'a' : ''}:${feed}`;
  if (ui.hintSig === flags) return;
  ui.hintSig = flags;
  const hint = ui.hint;
  hint.textContent = '';
  if (manual) {
    const address = document.createElement('bdi');
    address.dir = 'ltr';
    address.textContent = `127.0.0.1:${port}`;
    const [before, after] = t('stats.hint.manual', { address: '{address}' }).split('{address}');
    hint.append(before, address, after);
  } else if (feed === 'idle' && !state.settings.tun && !state.settings.appVpn?.enabled) {
    hint.textContent = t('stats.hint.idleProxy');
  } else hint.textContent = t(`stats.hint.${feed}`);
}

function receiveTraffic({ up, down, sessionUsage }) {
  if (state.status !== 'connected' || !state.trafficSupported) return;
  if (!Number.isFinite(up) || !Number.isFinite(down) || up < 0 || down < 0) return;
  if (sessionUsage !== undefined) receiveSessionUsage(sessionUsage);
  // sing-box /traffic emits bytes-per-second samples, including real idle zeros.
  state.traffic = { up, down };
  state.trafficUpdatedAt = performance.now();
  state.trafficHistory.push(state.traffic);
  if (state.trafficHistory.length > TRAFFIC_HISTORY_LENGTH) state.trafficHistory.shift();
  renderTrafficTrace();
  renderTraffic();
}

function setPingBadge(el, ms) {
  if (ms == null) {
    el.textContent = t('servers.pingTimeout');
    el.dataset.level = 'fail';
    el.title = t('servers.pingTimeout');
  } else {
    el.textContent = `${ms} ms`;
    el.title = '';
    el.dataset.level = ms < 150 ? 'good' : ms < 400 ? 'mid' : 'poor';
  }
}

function pingOf(id) {
  return Object.prototype.hasOwnProperty.call(state.pings, id) ? state.pings[id] : undefined;
}

function requestPings() {
  if (state.profiles.length) {
    window.vpn.pingAll().catch(() => {});
  }
}

/* ---------- paste to import ---------- */

// mirrors src/parse.js SUPPORTED_SCHEMES: only schemes the importer can parse
// (wireguard links are not parsed; WARP is managed from its own switch)
const CONFIG_LINK = /^(vless|vmess|trojan|ss|hysteria2|hy2):\/\//i;

function configLinksFrom(text) {
  return String(text || '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => CONFIG_LINK.test(line));
}

function initPasteImport() {
  document.addEventListener('paste', async (e) => {
    if (state.view !== 'home') return;
    const target = e.target;
    if (target && target.closest && target.closest('input, textarea, select, [contenteditable="true"], [contenteditable=""]')) return;
    const text = e.clipboardData ? e.clipboardData.getData('text/plain') : '';
    const links = configLinksFrom(text);
    if (!links.length) return;
    e.preventDefault();
    try {
      const r = await window.vpn.addLinks(links.join('\n'));
      if (r && r.added && r.failed) {
        showToast(t('toast.addedFailed', { a: r.added, b: r.failed }));
      } else if (r && r.added) {
        toastAdded(r.added);
      } else if (r && r.failed) {
        showToast(t('toast.failed', { n: r.failed }), 'error');
      } else {
        showToast(t('err.no-supported-links'), 'error');
      }
      if (r && r.added) requestPings();
    } catch (err) {
      showToast(errText(err && err.message), 'error');
    }
  });
}

/* ---------- sidebar views ---------- */

const VIEWS = ['home', 'speedtest', 'import', 'apps', 'settings', 'update', 'logs'];

// Fallback catalog for the preload-less demo harness; the real catalog is
// provided by main (src/apps.js) through state.appCatalog.
const DEFAULT_APP_CATALOG = [
  ['discord', 'discord'], ['spotify', 'spotify'], ['telegram', 'telegram'], ['whatsapp', 'whatsapp'],
  ['youtube', 'youtube'], ['twitch', 'twitch'], ['steam', 'steam'], ['riot', 'riot'],
  ['epic', 'epic'], ['cs2', 'counterstrike'], ['dota2', 'dota2'], ['lol', 'leagueoflegends'],
  ['valorant', 'valorant'], ['wow', null, 'W'], ['poe', null, 'PoE'], ['battlefield', null, 'BF'],
  ['apex', null, 'AL'], ['pubg', 'pubg'], ['gta5', 'rockstargames'], ['fortnite', 'fortnite'],
  ['roblox', 'roblox'], ['rust', 'rust'], ['xbox', null, 'X'], ['ea', 'ea'],
  ['arcraiders', null, 'AR'], ['ubisoft', 'ubisoft']
].map(([id, icon, monogram]) => ({
  id, name: id, category: 'app', icon: icon || null, monogram: monogram || null, keywords: []
}));

let lastShownView = null;
const viewEls = new Map();

function selectView(name) {
  if (!VIEWS.includes(name)) name = 'home';
  // clicking the already-open item must not replay the entrance animation
  if (lastShownView === name) return;
  lastShownView = name;
  state.view = name;
  $('#main').scrollTop = 0;
  const pageName = $('#page-name');
  pageName.dataset.i18n = `nav.${name}`;
  pageName.textContent = t(`nav.${name}`);
  for (const view of VIEWS) {
    let cached = viewEls.get(view);
    if (!cached) {
      cached = { section: $(`#view-${view}`), nav: $(`#nav-${view}`) };
      viewEls.set(view, cached);
    }
    const { section, nav } = cached;
    const on = view === name;
    section.hidden = !on;
    section.classList.remove('view-in');
    if (nav) nav.setAttribute('aria-current', on ? 'page' : 'false');
    if (!on) continue;
    // restart the entrance animation on every show (single reflow, shown view only)
    void section.offsetWidth;
    section.classList.add('view-in');
    if (view === 'logs') {
      if (logUi.dot) logUi.dot.hidden = true;
      const logWrap = $('#log-lines');
      if (logWrap) logWrap.scrollTop = logWrap.scrollHeight;
    } else if (view === 'speedtest') {
      renderSpeedtest();
    } else if (view === 'update') {
      onOpenUpdateView();
    } else if (view === 'apps') {
      state.appsStep = null;
      renderAppVpn();
      scheduleWires();
    }
  }
}

function initViews() {
  document.querySelectorAll('.side-item').forEach((btn) => {
    btn.addEventListener('click', () => selectView(btn.dataset.view));
  });
  selectView('home');
}

/* ---------- toast ---------- */

let toastTimer = null;
let toastHideTimer = null;
function showToast(text, kind) {
  const el = $('#toast');
  clearTimeout(toastTimer);
  clearTimeout(toastHideTimer);
  el.hidden = false;
  el.textContent = text;
  el.classList.toggle('toast-error', kind === 'error');
  // force a frame so the fade-in transition runs after re-showing
  void el.offsetWidth;
  el.classList.add('is-visible');
  toastTimer = setTimeout(() => {
    el.classList.remove('is-visible');
    // clear the live region once faded so stale text leaves the a11y tree
    toastHideTimer = setTimeout(() => {
      el.textContent = '';
      el.hidden = true;
    }, 320);
  }, 3200);
}

function toastAdded(n) {
  showToast(n === 1 ? t('toast.addedOne') : t('toast.addedMany', { n }));
}

/* ---------- i18n apply ---------- */

function applyStaticI18n() {
  document.querySelectorAll('[data-i18n]').forEach((el) => {
    el.textContent = t(el.getAttribute('data-i18n'));
  });
  document.querySelectorAll('[data-i18n-aria]').forEach((el) => {
    el.setAttribute('aria-label', t(el.getAttribute('data-i18n-aria')));
  });
  document.querySelectorAll('[data-i18n-placeholder]').forEach((el) => {
    el.setAttribute('placeholder', t(el.getAttribute('data-i18n-placeholder')));
  });
}

function applyLang() {
  const lang = state.settings.lang === 'en' ? 'en' : 'fa';
  document.documentElement.lang = lang;
  document.documentElement.dir = lang === 'fa' ? 'rtl' : 'ltr';
  document.querySelectorAll('.lang-btn').forEach((b) => {
    b.setAttribute('aria-checked', String(b.dataset.lang === lang));
  });
  applyStaticI18n();
  syncWinControls();
  renderStatus();
  renderSpeedtest();
  renderServers();
  renderSubs();
  renderWarp();
  renderWarpMode();
  renderManualVisibility();
  renderManualSecurityLabels();
  renderAppVpn();
  // the update view derives its captions in JS (status badge, ETA, notes)
  if (currentUpdateStatus) renderUpdateStatus(currentUpdateStatus, false);
  else renderUpdateStatus({ status: 'unknown' }, false);
}

/* ---------- status ---------- */

let dialMotionFrame = null;
let dialMotionState = null;

function updateDialMotion(status) {
  if (status === dialMotionState) return;
  dialMotionState = status;
  cancelAnimationFrame(dialMotionFrame);
  const names = ['dial-turn', 'dial-orbit', 'radar-sweep', 'ring-pulse'];
  const animations = $('.hero-action').getAnimations({ subtree: true })
    .filter((animation) => names.includes(animation.animationName)
      || animation.effect?.getKeyframes().some((frame) => Object.hasOwn(frame, '--dial-angle')));
  const rates = animations.map((animation) => animation.playbackRate);
  const target = status === 'connecting' ? 4 : status === 'connected' ? 0.8 : 1;
  const start = performance.now();
  const ramp = (now) => {
    const progress = Math.min(1, (now - start) / 650);
    const eased = progress * progress * (3 - 2 * progress);
    animations.forEach((animation, index) => {
      // Playback rate changes retain the keyframe position across status changes.
      const rate = rates[index] + (target - rates[index]) * eased;
      if (progress === 1 || Math.abs(animation.playbackRate - rate) > 0.01) animation.playbackRate = rate;
    });
    if (progress < 1) dialMotionFrame = requestAnimationFrame(ramp);
  };
  dialMotionFrame = requestAnimationFrame(ramp);
}

function renderStatus() {
  const s = state.status;
  if (s === 'connecting' && trafficConnectionStatus !== 'connecting') {
    state.sessionUsage = { up: 0, down: 0 };
  }
  if (s !== 'connected' || trafficConnectionStatus !== 'connected') resetTraffic();
  trafficConnectionStatus = s;
  renderTraffic();
  $('.hero').dataset.state = s;
  $('#status-chip').dataset.state = s;
  $('#status-chip-text').textContent = t(`status.${s}`);
  const title = $('#status-title');
  title.dataset.state = s;
  title.textContent = t(`status.${s}`);
  if (s === 'connected') {
    $('#status-sub').textContent = t(state.settings.autoProxy ? 'hero.sub.connected' : 'hero.sub.connectedPlain');
  } else {
    $('#status-sub').textContent = t(`hero.sub.${s}`);
  }

  const meta = $('#profile-meta');
  meta.textContent = '';
  const selected = state.profiles.find((p) => p.id === state.selectedId) || null;
  if (selected) {
    const caption = document.createElement('span');
    caption.textContent = t('hero.meta.selected', { name: '' }).trim();
    const name = document.createElement('bdi');
    name.className = 'profile-name';
    name.textContent = selected.name;
    name.title = selected.name;
    meta.append(caption, name);
    const addr = document.createElement('span');
    addr.className = 'profile-address';
    addr.setAttribute('dir', 'ltr');
    addr.textContent = `${selected.server}:${selected.server_port}`;
    addr.title = addr.textContent;
    meta.appendChild(addr);
  } else {
    meta.textContent = t('hero.meta.none');
  }

  const btn = $('#connect-btn');
  const label = $('#connect-label');
  if (s === 'connecting') {
    btn.dataset.mode = 'loading';
    btn.disabled = true;
    label.textContent = t('action.connecting');
  } else if (s === 'connected') {
    btn.dataset.mode = 'stop';
    btn.disabled = false;
    label.textContent = t('action.disconnect');
  } else if (s === 'error') {
    btn.dataset.mode = 'retry';
    btn.disabled = false;
    label.textContent = t('action.retry');
  } else {
    btn.dataset.mode = 'connect';
    btn.disabled = false;
    label.textContent = t('action.connect');
  }
  updateDialMotion(s);
}

/* ---------- servers ---------- */

let deleteTimers = new Map();
let subDeleteTimers = new Map();

function updateServersBadge() {
  // servers now live on the home dashboard; the count chip in the panel head
  // is updated by renderServers
}

function renderServers() {
  const list = $('#server-list');
  const empty = $('#servers-empty');
  const profiles = state.profiles || [];
  $('#servers-count').textContent = String(profiles.length);
  empty.hidden = profiles.length > 0;

  // performance: skip the DOM rebuild entirely when nothing visible changed
  // (state pushes arrive for settings/warp changes too, not only profiles)
  const signature = profiles.map((p) =>
    `${p.id}|${p.id === state.selectedId ? 1 : 0}|${p.name}|${p.server}|${p.server_port}|${p.type}`
  ).join('\n') + '|' + JSON.stringify(state.pings || {}) + '|' + (state.settings.lang || 'fa');
  if (signature === renderServers.lastSig) return;
  renderServers.lastSig = signature;

  const frag = document.createDocumentFragment();
  let index = 0;
  for (const p of profiles) {
    const li = document.createElement('li');
    li.className = 'server-row';
    li.style.setProperty('--i', String(Math.min(index, 12)));
    index += 1;
    li.dataset.type = p.type;
    if (p.isWarp || p.type === 'wireguard') li.dataset.warp = 'true';

    const select = document.createElement('button');
    select.type = 'button';
    select.className = 'server-select';
    select.setAttribute('aria-pressed', String(p.id === state.selectedId));
    const selected = p.id === state.selectedId;
    select.setAttribute('aria-label', `${p.name} ${p.server}:${p.server_port}${selected ? `, ${t('servers.selected')}` : ''}`);

    const badge = document.createElement('span');
    badge.className = 'type-badge';
    badge.textContent = p.type === 'wireguard' ? 'WARP'
      : p.type === 'shadowsocks' ? 'SS'
      : p.type === 'hysteria2' ? 'HY2'
      : p.type;
    select.appendChild(badge);

    const texts = document.createElement('span');
    texts.className = 'server-texts';
    const name = document.createElement('span');
    name.className = 'server-name';
    name.textContent = p.name;
    const addr = document.createElement('span');
    addr.className = 'server-addr';
    addr.textContent = `${p.server}:${p.server_port}`;
    texts.appendChild(name);
    texts.appendChild(addr);
    select.appendChild(texts);

    const ping = document.createElement('span');
    ping.className = 'ping-badge';
    ping.dataset.pingId = p.id;
    const pms = pingOf(p.id);
    if (pms === undefined) {
      ping.textContent = '-';
      ping.dataset.level = 'idle';
    } else {
      setPingBadge(ping, pms);
    }
    select.appendChild(ping);

    const check = document.createElement('span');
    check.className = 'server-check';
    check.innerHTML = icon('check');
    select.appendChild(check);

    select.addEventListener('click', async () => {
      try {
        await window.vpn.selectProfile(p.id);
      } catch (e) {
        showToast(errText(e && e.message), 'error');
      }
    });

    li.appendChild(select);

    // the built-in Warp row has no delete button; disabling Warp removes it
    if (!p.isWarp && p.type !== 'wireguard') {
      const del = document.createElement('button');
      del.type = 'button';
      del.className = 'row-delete';
      del.setAttribute('aria-label', t('servers.delete'));
      del.innerHTML = icon('trash-2');
      del.addEventListener('click', () => {
        if (del.dataset.confirm === 'true') {
          clearTimeout(deleteTimers.get(p.id));
          deleteTimers.delete(p.id);
          window.vpn.removeProfile(p.id)
            .then(() => showToast(t('toast.removed')))
            .catch((e) => showToast(errText(e && e.message), 'error'));
        } else {
          del.dataset.confirm = 'true';
          del.setAttribute('aria-label', t('delete.confirm'));
          del.textContent = t('delete.confirm');
          const timer = setTimeout(() => {
            del.dataset.confirm = 'false';
            del.setAttribute('aria-label', t('servers.delete'));
            del.innerHTML = icon('trash-2');
            deleteTimers.delete(p.id);
          }, 3000);
          deleteTimers.set(p.id, timer);
        }
      });
      li.appendChild(del);
    }

    frag.appendChild(li);
  }
  list.textContent = '';
  list.appendChild(frag);
}

/* ---------- subscriptions ---------- */

function renderSubs() {
  const list = $('#sub-list');
  const empty = $('#subs-empty');
  const subs = state.subscriptions || [];
  list.textContent = '';
  if (empty) empty.hidden = subs.length > 0;
  for (const s of subs) {
    const li = document.createElement('li');
    li.className = 'sub-row';

    const url = document.createElement('span');
    url.className = 'sub-url';
    url.textContent = s.url;
    url.title = s.url;
    li.appendChild(url);

    const refresh = document.createElement('button');
    refresh.type = 'button';
    refresh.className = 'icon-btn';
    refresh.setAttribute('aria-label', t('sub.refresh'));
    refresh.innerHTML = icon('refresh-cw');
    refresh.addEventListener('click', async () => {
      refresh.disabled = true;
      try {
        const r = await window.vpn.refreshSubscription(s.id);
        toastAdded(r.added);
        requestPings();
      } catch (e) {
        showToast(errText(e && e.message), 'error');
      } finally {
        refresh.disabled = false;
      }
    });
    li.appendChild(refresh);

    const del = document.createElement('button');
    del.type = 'button';
    del.className = 'icon-btn';
    del.setAttribute('aria-label', t('sub.delete'));
    del.innerHTML = icon('x');
    del.addEventListener('click', async () => {
      if (del.dataset.confirm !== 'true') {
        del.dataset.confirm = 'true';
        del.setAttribute('aria-label', t('delete.confirm'));
        del.textContent = t('delete.confirm');
        const timer = setTimeout(() => {
          del.dataset.confirm = 'false';
          del.setAttribute('aria-label', t('sub.delete'));
          del.innerHTML = icon('x');
          subDeleteTimers.delete(s.id);
        }, 3000);
        subDeleteTimers.set(s.id, timer);
        return;
      }
      clearTimeout(subDeleteTimers.get(s.id));
      subDeleteTimers.delete(s.id);
      try {
        await window.vpn.removeSubscription(s.id);
        showToast(t('toast.subRemoved'));
      } catch (e) {
        showToast(errText(e && e.message), 'error');
      }
    });
    li.appendChild(del);

    list.appendChild(li);
  }
}

/* ---------- tabs ---------- */

const TABS = ['links', 'sub', 'manual'];

function selectTab(name) {
  state.tab = name;
  for (const tab of TABS) {
    const btn = $(`#tab-${tab}`);
    const panel = $(`#panel-${tab}`);
    const on = tab === name;
    btn.setAttribute('aria-selected', String(on));
    panel.hidden = !on;
  }
  TABS.forEach((tab) => {
    $(`#tab-${tab}`).tabIndex = tab === name ? 0 : -1;
  });
}

function initTabs() {
  const btns = TABS.map((n) => $(`#tab-${n}`));
  btns.forEach((btn, i) => {
    btn.addEventListener('click', () => selectTab(TABS[i]));
    btn.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
      e.preventDefault();
      const rtl = document.documentElement.dir === 'rtl';
      const forward = rtl ? e.key === 'ArrowLeft' : e.key === 'ArrowRight';
      const next = forward ? (i + 1) % TABS.length : (i - 1 + TABS.length) % TABS.length;
      btns[next].focus();
      selectTab(TABS[next]);
    });
  });
  selectTab('links');
}

/* ---------- segmented controls ---------- */

function initSegmented(groupName, initial, onChange) {
  const group = document.querySelector(`[data-group="${groupName}"]`);
  if (!group) return null;
  const btns = Array.from(group.querySelectorAll('.seg-btn'));
  const get = () => {
    const checked = group.querySelector('[aria-checked="true"]');
    return checked ? checked.dataset.value : null;
  };
  const set = (value) => {
    let found = false;
    for (const b of btns) {
      const on = b.dataset.value === value;
      if (on) found = true;
      b.setAttribute('aria-checked', String(on));
    }
    if (!found && btns[0]) btns[0].setAttribute('aria-checked', 'true');
    const active = group.querySelector('[aria-checked="true"]');
    btns.forEach((b) => { b.tabIndex = b === active ? 0 : -1; });
    return found ? value : (btns[0] ? btns[0].dataset.value : value);
  };
  set(initial);
  btns.forEach((btn, i) => {
    btn.addEventListener('click', () => {
      set(btn.dataset.value);
      onChange(get());
    });
    btn.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
      e.preventDefault();
      const rtl = document.documentElement.dir === 'rtl';
      const forward = rtl ? e.key === 'ArrowLeft' : e.key === 'ArrowRight';
      const next = forward ? (i + 1) % btns.length : (i - 1 + btns.length) % btns.length;
      btns[next].focus();
      set(btns[next].dataset.value);
      onChange(get());
    });
  });
  return { get, set };
}

/* ---------- manual form ---------- */

function renderManualVisibility() {
  const { type, security, network } = state.manual;
  const show = (name, on) => {
    document.querySelectorAll(`[data-group-field="${name}"]`).forEach((el) => {
      el.hidden = !on;
    });
  };
  show('uuid', type === 'vless' || type === 'vmess');
  show('password', ['trojan', 'shadowsocks', 'hysteria2'].includes(type));
  show('method', type === 'shadowsocks');
  show('plugin', type === 'shadowsocks');
  show('pluginOpts', type === 'shadowsocks');
  show('securityLabel', ['vless', 'vmess', 'trojan'].includes(type));
  const secGroup = document.querySelector('[data-group="security"]');
  if (secGroup) {
    secGroup.hidden = !['vless', 'vmess', 'trojan'].includes(type);
    secGroup.querySelectorAll('[data-value="reality"]').forEach((b) => {
      b.hidden = type !== 'vless';
    });
  }
  const tlsOn = ['vless', 'vmess', 'trojan'].includes(type) && security !== 'none';
  show('tlsDetail', tlsOn || type === 'hysteria2');
  show('insecure', tlsOn || type === 'hysteria2');
  show('reality', type === 'vless' && security === 'reality');
  show('networkLabel', ['vless', 'vmess', 'trojan'].includes(type));
  const netGroup = document.querySelector('[data-group="network"]');
  if (netGroup) netGroup.hidden = !['vless', 'vmess', 'trojan'].includes(type);
  show('transport', ['vless', 'vmess', 'trojan'].includes(type) && !['tcp', 'grpc'].includes(network));
  show('serviceName', ['vless', 'vmess', 'trojan'].includes(type) && network === 'grpc');
  show('flow', type === 'vless');
}

function renderManualSecurityLabels() {
  const secNone = document.querySelector('[data-group="security"] [data-value="none"]');
  const flowNone = document.querySelector('[data-group="flow"] [data-value="none"]');
  if (secNone) secNone.textContent = t('manual.secNone');
  if (flowNone) flowNone.textContent = t('manual.flowNone');
}

function showManualError(msg) {
  const el = $('#manual-error');
  if (msg) {
    el.textContent = msg;
    el.hidden = false;
  } else {
    el.hidden = true;
  }
}

function initManualForm() {
  initSegmented('type', state.manual.type, (v) => {
    state.manual.type = v;
    if (v === 'trojan' && state.manual.security === 'none') {
      state.manual.security = 'tls';
      segSecurity.set('tls');
    }
    if (v === 'vmess' && state.manual.security === 'reality') {
      state.manual.security = 'tls';
      segSecurity.set('tls');
    }
    renderManualVisibility();
  });
  segSecurity = initSegmented('security', state.manual.security, (v) => {
    state.manual.security = v;
    renderManualVisibility();
  });
  initSegmented('network', state.manual.network, (v) => {
    state.manual.network = v;
    renderManualVisibility();
  });
  initSegmented('flow', state.manual.flow, (v) => {
    state.manual.flow = v;
  });

  $('#manual-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    showManualError('');
    const form = {
      type: state.manual.type,
      server: $('#m-server').value,
      server_port: $('#m-port').value,
      uuid: $('#m-uuid').value,
      password: $('#m-password').value,
      method: $('#m-method').value,
      plugin: $('#m-plugin').value,
      plugin_opts: $('#m-plugin-opts').value,
      tlsSecurity: state.manual.security,
      sni: $('#m-sni').value,
      fingerprint: $('#m-fp').value,
      pbk: $('#m-pbk').value,
      sid: $('#m-sid').value,
      insecure: $('#m-insecure').checked,
      network: state.manual.network,
      path: $('#m-path').value,
      host: $('#m-host').value,
      serviceName: $('#m-service-name').value,
      flow: state.manual.flow === 'none' ? '' : state.manual.flow,
      name: $('#m-name').value
    };
    try {
      await window.vpn.addManual(form);
      $('#manual-form').reset();
      showToast(t('toast.addedOne'));
      requestPings();
    } catch (err) {
      showManualError(errText(err && err.message));
    }
  });
}

let segSecurity = null;

/* ---------- settings ---------- */

let unitSeg = null;

function renderSettings() {
  $('#autoproxy-switch').setAttribute('aria-checked', String(!!state.settings.autoProxy));
  const ctt = $('#closetotray-switch');
  if (ctt) ctt.setAttribute('aria-checked', String(state.settings.closeToTray !== false));
  const anim = state.settings.animations !== false;
  document.documentElement.dataset.motion = anim ? 'force' : 'off';
  const animSw = $('#animations-switch');
  if (animSw) animSw.setAttribute('aria-checked', String(anim));
  const unitNow = speedUnit();
  if (unitSeg) {
    unitSeg.set(unitNow);
  } else {
    const unitGroup = $('#speed-unit-group');
    if (unitGroup) {
      unitGroup.querySelectorAll('.seg-btn').forEach((b) => {
        b.setAttribute('aria-checked', String(b.dataset.value === unitNow));
      });
    }
  }
  if ($('#speedtest-gauge')) refreshSpeedUnit();
  const mixed = $('#s-mixed-port');
  const clash = $('#s-clash-port');
  if (document.activeElement !== mixed) mixed.value = String(state.settings.mixedPort);
  if (document.activeElement !== clash) clash.value = String(state.settings.clashPort);

  const tunSw = $('#tun-switch');
  if (tunSw) tunSw.setAttribute('aria-checked', String(!!state.settings.tun));
  const tunElevateRow = $('#tun-elevate-row');
  if (tunElevateRow) tunElevateRow.hidden = !state.settings.tun || !!state.elevated;
  const dnsSw = $('#localdns-switch');
  if (dnsSw) dnsSw.setAttribute('aria-checked', String(state.settings.useLocalDns !== false));
  const engine = state.settings.tunEngine || 'singbox';
  document.querySelectorAll('#engine-group .seg-btn').forEach((btn) => {
    btn.setAttribute('aria-checked', String(btn.dataset.value === engine));
  });
  const selection = state.settings.selection || 'manual';
  document.querySelectorAll('#selection-group .seg-btn').forEach((btn) => {
    btn.setAttribute('aria-checked', String(btn.dataset.value === selection));
  });
  renderProtocolOptions();
}

function groupKeyOf(profile) {
  return `${profile.subId || '-'}::${profile.server}`;
}

function variantSig(profile) {
  const t = profile.transport || {};
  const sni = (profile.tls && profile.tls.server_name) || '';
  return [profile.type, t.type || '', t.path || '', t.host || '', t.service_name || '', profile.server_port, sni].join(':');
}

function groupList() {
  const map = new Map();
  for (const profile of state.profiles || []) {
    const key = groupKeyOf(profile);
    if (!map.has(key)) map.set(key, { key, variants: [] });
    map.get(key).variants.push(profile);
  }
  return [...map.values()];
}

function renderProtocolOptions() {
  const select = $('#s-protocol');
  if (!select) return;
  const selected = (state.profiles || []).find((p) => p.id === state.selectedId);
  select.innerHTML = '';
  const auto = document.createElement('option');
  auto.value = '';
  auto.textContent = t('selection.auto');
  select.appendChild(auto);
  if (!selected) {
    select.disabled = true;
    return;
  }
  select.disabled = false;
  const key = groupKeyOf(selected);
  const group = groupList().find((entry) => entry.key === key);
  for (const variant of (group ? group.variants : [])) {
    const option = document.createElement('option');
    option.value = variantSig(variant);
    const transport = (variant.transport && variant.transport.type) || 'tcp';
    option.textContent = `${variant.type} · ${transport} · ${variant.server_port}`;
    select.appendChild(option);
  }
  select.dataset.group = key;
  select.value = (state.pins || {})[key] || '';
}

/* commit a settings patch; on rejection restore the previous value/UI and toast */
const commitTokens = new Map();

async function commitSetting(patch, revert) {
  const key = Object.keys(patch).sort().join(',');
  const token = Symbol(key);
  commitTokens.set(key, token);
  try {
    await window.vpn.setSettings(patch);
  } catch (err) {
    // a newer change to the same setting wins over a stale rejection
    if (commitTokens.get(key) === token && revert) revert();
    showToast(errText(err && err.message), 'error');
  } finally {
    if (commitTokens.get(key) === token) commitTokens.delete(key);
  }
}

function initSettings() {
  $('#autoproxy-switch').addEventListener('click', (e) => {
    const btn = e.currentTarget;
    const before = !!state.settings.autoProxy;
    const next = btn.getAttribute('aria-checked') !== 'true';
    state.settings.autoProxy = next;
    btn.setAttribute('aria-checked', String(next));
    commitSetting({ autoProxy: next }, () => {
      state.settings.autoProxy = before;
      btn.setAttribute('aria-checked', String(before));
    });
  });

  const ctt = $('#closetotray-switch');
  if (ctt) {
    ctt.addEventListener('click', (e) => {
      const btn = e.currentTarget;
      const before = state.settings.closeToTray !== false;
      const next = btn.getAttribute('aria-checked') !== 'true';
      state.settings.closeToTray = next;
      btn.setAttribute('aria-checked', String(next));
      commitSetting({ closeToTray: next }, () => {
        state.settings.closeToTray = before;
        btn.setAttribute('aria-checked', String(before));
      });
    });
  }

  const animSw = $('#animations-switch');
  if (animSw) {
    animSw.addEventListener('click', (e) => {
      const btn = e.currentTarget;
      const before = state.settings.animations !== false;
      const next = btn.getAttribute('aria-checked') !== 'true';
      state.settings.animations = next;
      btn.setAttribute('aria-checked', String(next));
      document.documentElement.dataset.motion = next ? 'force' : 'off';
      commitSetting({ animations: next }, () => {
        state.settings.animations = before;
        btn.setAttribute('aria-checked', String(before));
        document.documentElement.dataset.motion = before ? 'force' : 'off';
      });
    });
  }

  const tunSw = $('#tun-switch');
  if (tunSw) {
    tunSw.addEventListener('click', (e) => {
      const btn = e.currentTarget;
      const before = !!state.settings.tun;
      const next = btn.getAttribute('aria-checked') !== 'true';
      state.settings.tun = next;
      btn.setAttribute('aria-checked', String(next));
      const elevateRow = $('#tun-elevate-row');
      if (elevateRow) elevateRow.hidden = !next || !!state.elevated;
      commitSetting({ tun: next }, () => {
        state.settings.tun = before;
        btn.setAttribute('aria-checked', String(before));
        if (elevateRow) elevateRow.hidden = !before || !!state.elevated;
      });
    });
  }

  const tunElevate = $('#tun-elevate');
  if (tunElevate) tunElevate.addEventListener('click', requestElevation);

  const dnsSw = $('#localdns-switch');
  if (dnsSw) {
    dnsSw.addEventListener('click', (e) => {
      const btn = e.currentTarget;
      const before = state.settings.useLocalDns !== false;
      const next = btn.getAttribute('aria-checked') !== 'true';
      state.settings.useLocalDns = next;
      btn.setAttribute('aria-checked', String(next));
      commitSetting({ useLocalDns: next }, () => {
        state.settings.useLocalDns = before;
        btn.setAttribute('aria-checked', String(before));
      });
    });
  }

  document.querySelectorAll('#engine-group .seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('#engine-group .seg-btn').forEach((other) => {
        other.setAttribute('aria-checked', String(other === btn));
      });
      state.settings.tunEngine = btn.dataset.value;
      commitSetting({ tunEngine: btn.dataset.value });
    });
  });

  document.querySelectorAll('#selection-group .seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('#selection-group .seg-btn').forEach((other) => {
        other.setAttribute('aria-checked', String(other === btn));
      });
      state.settings.selection = btn.dataset.value;
      commitSetting({ selection: btn.dataset.value });
    });
  });

  const protocol = $('#s-protocol');
  if (protocol) {
    protocol.addEventListener('change', () => {
      const group = protocol.dataset.group;
      if (!group) return;
      window.vpn.setPin({ group, signature: protocol.value || null })
        .then((pins) => { state.pins = pins || {}; })
        .catch((err) => showToast(errText(err && err.message), 'error'));
    });
  }

  const wirePort = (id, key, errorId, errKey) => {
    const input = $(id);
    const errEl = $(errorId);
    input.addEventListener('change', () => {
      const raw = input.value.trim();
      const n = /^\d+$/.test(raw) ? parseInt(raw, 10) : NaN;
      // main silently ignores a port that would collide with the other local
      // listener (mixed proxy, xray's mixedPort+1 and the clash API must all
      // differ); flag it here so an unsaved value is never shown as accepted
      const other = key === 'mixedPort' ? state.settings.clashPort : state.settings.mixedPort;
      const conflict = key === 'mixedPort'
        ? (n === other || n + 1 === other)
        : (n === other || n === other + 1);
      if (Number.isInteger(n) && n > 0 && n < 65536 && !conflict) {
        input.classList.remove('has-error');
        errEl.hidden = true;
        window.vpn.setSettings({ [key]: n }).catch(() => {});
      } else {
        input.classList.add('has-error');
        errEl.textContent = t(errKey);
        errEl.hidden = false;
      }
    });
  };
  wirePort('#s-mixed-port', 'mixedPort', '#settings-error', 'settings.mixedPortErr');
  wirePort('#s-clash-port', 'clashPort', '#settings-error', 'settings.clashPortErr');
}

/* ---------- warp ---------- */

function renderWarp() {
  const w = state.warp || {};
  const sw = $('#warp-switch');
  if (sw) sw.setAttribute('aria-checked', String(!!w.enabled));
  const el = $('#warp-status');
  if (!el) return;
  el.dataset.on = String(!!w.enabled && !w.busy);
  if (w.busy) {
    el.textContent = t('warp.status.registering');
  } else if (w.enabled && w.registered) {
    const m = state.settings.warpMode;
    let mode = '';
    if (m === 'psiphon') {
      mode = ` · ${t('warp.modePsiphon')}${state.settings.psiphonCountry ? ' (' + state.settings.psiphonCountry + ')' : ''}`;
    } else if (m === 'warpplus') {
      mode = ` · ${t('warp.modeWarpPlus')}`;
    } else if (m === 'warpserver') {
      mode = ` · ${t('warp.modeWarpServer')}`;
    }
    el.textContent = (w.server ? t('warp.status.activeServer', { server: w.server }) : t('warp.status.active')) + mode;
  } else if (w.registered) {
    el.textContent = t('warp.status.registered');
  } else {
    el.textContent = t('warp.status.off');
  }
}

function renderWarpMode() {
  const group = $('#warp-mode-group');
  if (!group) return;
  const modes = ['wireguard', 'warpserver', 'warpplus', 'psiphon'];
  const mode = modes.includes(state.settings.warpMode) ? state.settings.warpMode : 'wireguard';
  group.querySelectorAll('.seg-btn').forEach((b) => {
    b.setAttribute('aria-checked', String(b.dataset.value === mode));
  });
  const hint = $('#warp-mode-hint');
  if (hint) hint.textContent = t(`warp.hint${mode.charAt(0).toUpperCase()}${mode.slice(1)}`);
  const countryField = $('#warp-country-field');
  if (countryField) countryField.hidden = mode !== 'psiphon';
  const sel = $('#warp-country');
  if (sel && document.activeElement !== sel) sel.value = state.settings.psiphonCountry || 'AT';
}

function initWarpMode() {
  const group = $('#warp-mode-group');
  if (!group) return;
  group.querySelectorAll('.seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (btn.getAttribute('aria-checked') === 'true') return;
      const before = state.settings.warpMode;
      state.settings.warpMode = btn.dataset.value;
      renderWarpMode();
      renderWarp();
      commitSetting({ warpMode: btn.dataset.value }, () => {
        state.settings.warpMode = before;
        renderWarpMode();
        renderWarp();
      });
    });
  });
  const sel = $('#warp-country');
  if (sel) {
    sel.addEventListener('change', () => {
      const before = state.settings.psiphonCountry;
      state.settings.psiphonCountry = sel.value;
      renderWarp();
      commitSetting({ psiphonCountry: sel.value }, () => {
        state.settings.psiphonCountry = before;
        // renderWarpMode skips focused controls, so restore the visible value too
        sel.value = before || 'AT';
        renderWarpMode();
        renderWarp();
      });
    });
  }
}

function initWarp() {
  const warpSwitch = $('#warp-switch');
  if (!warpSwitch) return;
  warpSwitch.addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    // registration hits the network: ignore clicks while a toggle is in flight
    if (btn.classList.contains('is-busy') || (state.warp && state.warp.busy)) return;
    const next = btn.getAttribute('aria-checked') !== 'true';
    btn.setAttribute('aria-checked', String(next));
    btn.classList.add('is-busy');
    state.warp = { ...(state.warp || {}), busy: true };
    renderWarp();
    try {
      const st = await window.vpn.setWarp(next);
      state.warp = { ...(st && st.warp ? st.warp : {}), busy: false };
      showToast(next ? t('warp.toast.on') : t('warp.toast.off'));
    } catch (err) {
      state.warp = { ...(state.warp || {}), busy: false, enabled: !next };
      showToast(errText(err && err.message), 'error');
    } finally {
      btn.classList.remove('is-busy');
      renderWarp();
    }
  });
}

/* ---------- app vpn (picker + routing diagram) ---------- */

const APP_ROUTE_PREFIXES = ['profile:', 'group:', 'sub:'];

function escHtml(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function appCatalogList() {
  return (Array.isArray(state.appCatalog) && state.appCatalog.length) ? state.appCatalog : DEFAULT_APP_CATALOG;
}

function appMeta(id) {
  return appCatalogList().find((a) => a.id === id) || { id, name: id, icon: null, monogram: null, keywords: [] };
}

function appGlyph(meta) {
  if (meta && meta.icon && ICONS[meta.icon]) return icon(meta.icon);
  const mono = (meta && meta.monogram) || String((meta && meta.id) || '?').slice(0, 2).toUpperCase();
  return `<span class="app-monogram">${escHtml(mono)}</span>`;
}

function appRouteData() {
  const r = state.appRoutes || {};
  return {
    groups: Array.isArray(r.groups) ? r.groups : [],
    subscriptions: Array.isArray(r.subscriptions) ? r.subscriptions : []
  };
}

function profileById(id) {
  return state.profiles.find((p) => p.id === id) || null;
}

function selectedProfile() {
  return profileById(state.selectedId) || state.profiles[0] || null;
}

function normalizeRouteToken(value) {
  const v = typeof value === 'string' ? value.trim() : '';
  if (v === 'direct' || v === 'auto') return v;
  for (const prefix of APP_ROUTE_PREFIXES) {
    if (v.startsWith(prefix) && v.length > prefix.length) return v;
  }
  return 'auto';
}

function appVpnState() {
  const av = state.settings.appVpn && typeof state.settings.appVpn === 'object' ? state.settings.appVpn : {};
  const valid = new Set(appCatalogList().map((a) => a.id));
  const apps = Array.isArray(av.apps) ? [...new Set(av.apps)].filter((a) => valid.has(a)) : [];
  const srcRoutes = av.routes && typeof av.routes === 'object' ? av.routes : {};
  const routes = {};
  for (const id of apps) routes[id] = normalizeRouteToken(srcRoutes[id]);
  const rawPrimary = normalizeRouteToken(av.primary);
  return {
    enabled: av.enabled === true,
    apps,
    routes,
    primary: rawPrimary === 'direct' ? 'auto' : rawPrimary,
    rest: av.rest === 'proxy' ? 'proxy' : 'direct'
  };
}

function routeLabel(token, kind) {
  if (kind === 'rest') return token === 'proxy' ? t('apps.viaVpn') : t('apps.direct');
  const tkn = normalizeRouteToken(token);
  if (tkn === 'direct') return t('apps.direct');
  if (tkn === 'auto') {
    const sel = selectedProfile();
    return sel && sel.name ? sel.name : t('apps.primaryAuto');
  }
  if (tkn.startsWith('group:')) {
    const g = appRouteData().groups.find((x) => x.value === tkn);
    if (g && g.label) return g.label;
  } else if (tkn.startsWith('sub:')) {
    const s = appRouteData().subscriptions.find((x) => x.value === tkn);
    if (s && s.label) return s.label;
  } else if (tkn.startsWith('profile:')) {
    const p = profileById(tkn.slice('profile:'.length));
    if (p && p.name) return p.name;
  }
  return t('apps.primaryAuto');
}

function routeMenuSections(kind, appId) {
  const av = appVpnState();
  const data = appRouteData();
  const subLabel = (subId) => {
    if (!subId) return '';
    const s = data.subscriptions.find((x) => x.value === `sub:${subId}`);
    return s ? s.label : '';
  };
  if (kind === 'rest') {
    return [{
      heading: null,
      options: [
        { value: 'direct', label: t('apps.direct'), hint: t('apps.restDirectHint') },
        { value: 'proxy', label: t('apps.viaVpn'), hint: t('apps.restProxyHint') }
      ]
    }];
  }
  const general = [];
  if (kind !== 'primary') general.push({ value: 'direct', label: t('apps.direct'), hint: t('apps.directHint') });
  const sel = selectedProfile();
  general.push({ value: 'auto', label: t('apps.primaryAuto'), hint: sel && sel.name ? sel.name : '' });
  const sections = [{ heading: t('apps.headingGeneral'), options: general }];
  if (data.groups.length) {
    sections.push({
      heading: t('apps.headingServers'),
      options: data.groups.map((g) => ({
        value: g.value,
        label: g.label || g.value,
        hint: subLabel(g.subId)
      }))
    });
  }
  if (data.subscriptions.length) {
    sections.push({
      heading: t('apps.headingSubs'),
      options: data.subscriptions.map((s) => ({
        value: s.value,
        label: s.label || s.value,
        hint: t('apps.subHint')
      }))
    });
  }
  void av;
  void appId;
  return sections;
}

function appSearchText(meta) {
  const fa = (I18N.fa && I18N.fa[`apps.${meta.id}`]) || '';
  const en = (I18N.en && I18N.en[`apps.${meta.id}`]) || '';
  const kw = Array.isArray(meta.keywords) ? meta.keywords.join(' ') : '';
  return `${fa} ${en} ${meta.id} ${kw} ${meta.name || ''}`.toLowerCase();
}

function applyAppSearch() {
  const grid = $('#appvpn-grid');
  if (!grid) return;
  const q = String(state.appsQuery || '').trim().toLowerCase();
  let shown = 0;
  for (const tile of grid.querySelectorAll('.app-tile')) {
    const meta = appMeta(tile.dataset.app);
    const hit = !q || appSearchText(meta).includes(q);
    tile.hidden = !hit;
    if (hit) shown += 1;
  }
  const none = $('#apps-no-results');
  if (none) none.hidden = shown > 0;
}

function renderAppAdmin() {
  const badge = $('#appvpn-admin-badge');
  if (badge) {
    badge.hidden = false;
    badge.textContent = state.elevated ? t('apps.adminOk') : t('apps.adminNo');
    badge.dataset.ok = String(!!state.elevated);
  }
  const account = $('#apps-bar-account');
  if (account) {
    account.setAttribute('aria-label', state.elevated ? t('apps.adminOk') : t('apps.elevateBtn'));
    account.title = state.elevated ? t('apps.adminOk') : t('apps.elevateBtn');
  }
}

function renderAppsBusy() {
  const btn = $('#apps-connect-best');
  if (!btn) return;
  btn.classList.toggle('is-busy', !!state.appsBusy);
  btn.disabled = !!state.appsBusy;
  const label = btn.querySelector('.btn-text');
  if (label) label.textContent = state.appsBusy ? t('apps.connecting') : t('apps.connectBest');
}

function renderAppPicker(av) {
  const grid = $('#appvpn-grid');
  if (grid) {
    const cat = appCatalogList();
    const lang = state.settings.lang === 'en' ? 'en' : 'fa';
    const sig = `${lang}|${cat.map((a) => a.id).join(',')}`;
    if (grid.dataset.sig !== sig) {
      grid.dataset.sig = sig;
      grid.innerHTML = '';
      for (const meta of cat) {
        const label = t(`apps.${meta.id}`);
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'app-tile';
        btn.dataset.app = meta.id;
        btn.setAttribute('aria-pressed', 'false');
        btn.setAttribute('aria-label', label);
        btn.title = label;
        const brand = meta.icon && ICONS[meta.icon] ? ` data-brand="${escHtml(meta.icon)}"` : '';
        btn.innerHTML = `<span class="app-tile-icon"${brand} aria-hidden="true">${appGlyph(meta)}</span>`
          + `<span class="app-tile-name">${escHtml(label)}</span>`
          + `<span class="app-tile-check" aria-hidden="true">${icon('check')}</span>`;
        grid.appendChild(btn);
      }
    }
    for (const tile of grid.querySelectorAll('.app-tile')) {
      const meta = appMeta(tile.dataset.app);
      const label = t(`apps.${meta.id}`);
      tile.setAttribute('aria-pressed', String(av.apps.includes(meta.id)));
      tile.setAttribute('aria-label', label);
      tile.title = label;
    }
    applyAppSearch();
  }
  const emptyHint = $('#apps-empty-hint');
  if (emptyHint) emptyHint.hidden = !state.appsHint || av.apps.length > 0;
  const input = $('#apps-search');
  if (input && input.value !== state.appsQuery) input.value = state.appsQuery;
}

let appsMenuTrigger = null;
let appsMenuTarget = null;

function closeRouteMenu(returnFocus) {
  const menu = $('#apps-route-menu');
  const trig = appsMenuTrigger;
  appsMenuTrigger = null;
  appsMenuTarget = null;
  state.appsMenu = null;
  if (menu) {
    if (!menu.hidden) {
      menu.hidden = true;
      menu.innerHTML = '';
    }
  }
  document.querySelectorAll('.route-select[aria-expanded="true"]').forEach((b) => {
    b.setAttribute('aria-expanded', 'false');
  });
  if (returnFocus && trig && trig.isConnected && typeof trig.focus === 'function') {
    trig.focus({ preventScroll: true });
  }
}

function positionRouteMenu() {
  const menu = $('#apps-route-menu');
  const btn = appsMenuTrigger;
  if (!menu || menu.hidden || !btn || !btn.isConnected) return;
  const r = btn.getBoundingClientRect();
  const mw = menu.offsetWidth || 220;
  const mh = menu.offsetHeight || 160;
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  let left = r.left;
  if (left + mw > vw - 8) left = vw - mw - 8;
  if (left < 8) left = 8;
  let top = r.bottom + 4;
  if (top + mh > vh - 8) top = r.top - mh - 4;
  if (top < 8) top = 8;
  menu.style.left = `${Math.round(left)}px`;
  menu.style.top = `${Math.round(top)}px`;
}

function openRouteMenu(btn) {
  const menu = $('#apps-route-menu');
  if (!menu || !btn) return;
  if (appsMenuTrigger === btn && !menu.hidden) {
    closeRouteMenu(true);
    return;
  }
  closeRouteMenu(false);
  const kind = btn.dataset.routeSelect;
  const appId = btn.dataset.app || null;
  const sections = routeMenuSections(kind, appId);
  const current = kind === 'rest'
    ? (btn.dataset.value === 'proxy' ? 'proxy' : 'direct')
    : normalizeRouteToken(btn.dataset.value);
  const menuName = kind === 'app' ? t(`apps.${appId}`) : t(kind === 'rest' ? 'apps.otherApps' : 'apps.vpnEntry');
  menu.innerHTML = '';
  let selectedBtn = null;
  for (const sec of sections) {
    if (sec.heading) {
      const h = document.createElement('div');
      h.className = 'route-menu-heading';
      h.setAttribute('role', 'presentation');
      h.textContent = sec.heading;
      menu.appendChild(h);
    }
    for (const opt of sec.options) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'route-option';
      b.setAttribute('role', 'option');
      b.dataset.value = opt.value;
      const isSel = opt.value === current;
      b.setAttribute('aria-selected', String(isSel));
      b.tabIndex = -1;
      b.innerHTML = `<span class="route-option-text">`
        + `<span class="route-option-label">${escHtml(opt.label)}</span>`
        + (opt.hint ? `<span class="route-option-hint">${escHtml(opt.hint)}</span>` : '')
        + `</span><span class="route-option-check" aria-hidden="true">${icon('check')}</span>`;
      menu.appendChild(b);
      if (isSel) selectedBtn = b;
    }
  }
  menu.setAttribute('aria-label', t('apps.routeMenuAria', { name: menuName }));
  menu.dataset.kind = kind;
  menu.dataset.app = appId || '';
  menu.hidden = false;
  appsMenuTrigger = btn;
  appsMenuTarget = { kind, appId };
  state.appsMenu = { kind, appId };
  btn.setAttribute('aria-expanded', 'true');
  positionRouteMenu();
  const focusTarget = selectedBtn || menu.querySelector('.route-option');
  if (focusTarget) focusTarget.focus({ preventScroll: true });
}

function renderAppRouting(av) {
  const nodesEl = $('#apps-app-nodes');
  if (nodesEl) {
    const sig = av.apps.join(',');
    if (nodesEl.dataset.sig !== sig) {
      nodesEl.dataset.sig = sig;
      nodesEl.innerHTML = '';
      for (const id of av.apps) {
        const meta = appMeta(id);
        const node = document.createElement('div');
        node.className = 'apps-node';
        node.dataset.node = 'app';
        node.dataset.app = id;
        const brand = meta.icon && ICONS[meta.icon] ? ` data-brand="${escHtml(meta.icon)}"` : '';
        node.innerHTML = `<span class="apps-node-icon"${brand} aria-hidden="true">${appGlyph(meta)}</span>`
          + '<div class="apps-node-body">'
          + `<span class="apps-node-caption">${escHtml(t(`apps.${id}`))}</span>`
          + `<button type="button" class="route-select" data-route-select="app" data-app="${escHtml(id)}" aria-haspopup="listbox" aria-expanded="false">`
          + '<span class="route-select-label"></span>'
          + `<span class="route-select-chevron" aria-hidden="true">${icon('chevron-down')}</span>`
          + '</button></div>';
        nodesEl.appendChild(node);
      }
    }
    for (const node of nodesEl.querySelectorAll('[data-node="app"]')) {
      const id = node.dataset.app;
      const cap = node.querySelector('.apps-node-caption');
      if (cap) cap.textContent = t(`apps.${id}`);
      const btn = node.querySelector('.route-select');
      if (!btn) continue;
      const token = av.routes[id] || 'auto';
      btn.dataset.value = token;
      btn.setAttribute('aria-label', t('apps.routeMenuAria', { name: t(`apps.${id}`) }));
      const lbl = btn.querySelector('.route-select-label');
      if (lbl) lbl.textContent = routeLabel(token, 'app');
      node.dataset.active = String(token !== 'direct');
    }
  }

  const primaryBtn = document.querySelector('[data-route-select="primary"]');
  if (primaryBtn) {
    primaryBtn.dataset.value = av.primary;
    primaryBtn.setAttribute('aria-label', t('apps.routeMenuAria', { name: t('apps.vpnEntry') }));
    const lbl = primaryBtn.querySelector('.route-select-label');
    if (lbl) lbl.textContent = routeLabel(av.primary, 'primary');
  }
  const primaryNode = document.querySelector('[data-node="primary"]');
  if (primaryNode) primaryNode.dataset.active = 'true';

  const restBtn = document.querySelector('[data-route-select="rest"]');
  if (restBtn) {
    restBtn.dataset.value = av.rest;
    restBtn.setAttribute('aria-label', t('apps.routeMenuAria', { name: t('apps.otherApps') }));
    const lbl = restBtn.querySelector('.route-select-label');
    if (lbl) lbl.textContent = routeLabel(av.rest, 'rest');
  }
  const restNode = document.querySelector('[data-node="rest"]');
  if (restNode) restNode.dataset.active = String(av.rest === 'proxy');

  const elevateRow = $('#appvpn-elevate-row');
  if (elevateRow) elevateRow.hidden = !!state.elevated;
  const hasRoute = av.rest === 'proxy' || av.apps.some((id) => (av.routes[id] || 'auto') !== 'direct');
  const warn = $('#apps-route-warn');
  if (warn) warn.hidden = hasRoute;
  renderAppsBusy();
}

function renderAppVpn() {
  const view = $('#view-apps');
  if (!view) return;
  const av = appVpnState();
  if (state.appsStep !== 'picker' && state.appsStep !== 'routing') {
    state.appsStep = (av.enabled && av.apps.length) ? 'routing' : 'picker';
  }
  closeRouteMenu(false);
  const onRouting = state.appsStep === 'routing';
  const picker = $('#apps-picker');
  const routing = $('#apps-routing');
  if (picker) picker.hidden = onRouting;
  if (routing) routing.hidden = !onRouting;
  renderAppAdmin();
  if (onRouting) {
    renderAppRouting(av);
    if (!view.hidden) scheduleWires();
  } else {
    renderAppPicker(av);
  }
}

let wiresFrame = null;
function scheduleWires() {
  if (wiresFrame) return;
  wiresFrame = requestAnimationFrame(() => {
    wiresFrame = null;
    drawWires();
  });
}

function drawWires() {
  const svg = $('#apps-wires');
  const diagram = $('#apps-diagram');
  if (!svg || !diagram) return;
  const view = $('#view-apps');
  if (view && view.hidden) return;
  if ($('#apps-routing') && $('#apps-routing').hidden) return;
  const drect = diagram.getBoundingClientRect();
  if (drect.width < 40 || drect.height < 40) return;
  const user = $('#apps-user-node');
  const targets = [
    document.querySelector('[data-node="primary"]'),
    ...document.querySelectorAll('#apps-app-nodes [data-node="app"]'),
    document.querySelector('[data-node="rest"]')
  ].filter(Boolean);
  if (!user || !targets.length) {
    svg.innerHTML = '';
    return;
  }
  const W = Math.round(drect.width);
  const H = Math.round(drect.height);
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  const ur = user.getBoundingClientRect();
  const x1 = ur.right - drect.left - 4;
  const y1 = ur.top + ur.height / 2 - drect.top;
  let out = '';
  for (const node of targets) {
    const r = node.getBoundingClientRect();
    const x2 = r.left - drect.left;
    const y2 = r.top + r.height / 2 - drect.top;
    const bend = Math.max(24, (x2 - x1) * 0.55);
    const active = node.dataset.active === 'true';
    const cls = active ? ' class="is-active"' : '';
    const d = `M ${x1.toFixed(1)} ${y1.toFixed(1)} C ${(x1 + bend).toFixed(1)} ${y1.toFixed(1)}, ${(x2 - bend).toFixed(1)} ${y2.toFixed(1)}, ${x2.toFixed(1)} ${y2.toFixed(1)}`;
    out += `<path d="${d}"${cls}/>`
      + `<circle cx="${x1.toFixed(1)}" cy="${y1.toFixed(1)}" r="3"${cls}/>`
      + `<circle cx="${x2.toFixed(1)}" cy="${y2.toFixed(1)}" r="3.5"${cls}/>`;
  }
  svg.innerHTML = out;
}

let appsSaveSeq = 0;
async function saveAppVpn(patch, revert) {
  const seq = ++appsSaveSeq;
  try {
    const s = await window.vpn.setSettings({ appVpn: patch });
    if (seq === appsSaveSeq && s && typeof s === 'object') {
      state.settings = { ...state.settings, ...s };
    }
    return true;
  } catch (err) {
    if (seq === appsSaveSeq && revert) state.settings.appVpn = revert;
    showToast(errText(err && err.message), 'error');
    return false;
  }
}

async function toggleApp(id) {
  const prev = appVpnState();
  const av = appVpnState();
  const on = av.apps.includes(id);
  av.apps = on ? av.apps.filter((a) => a !== id) : [...av.apps, id];
  if (on) delete av.routes[id];
  else if (!av.routes[id]) av.routes[id] = 'auto';
  state.appsHint = false;
  state.settings.appVpn = av;
  renderAppVpn();
  await saveAppVpn({ apps: av.apps }, prev);
  renderAppVpn();
}

async function appsNext() {
  const prev = appVpnState();
  const av = appVpnState();
  if (!av.apps.length) {
    state.appsHint = true;
    renderAppVpn();
    showToast(t('apps.empty'), 'error');
    return;
  }
  state.settings.appVpn = { ...av, enabled: true };
  state.appsStep = 'routing';
  state.appsQuery = '';
  closeRouteMenu(false);
  renderAppVpn();
  const ok = await saveAppVpn({ enabled: true, apps: av.apps }, prev);
  if (!ok) {
    state.appsStep = 'picker';
    renderAppVpn();
    return;
  }
  renderAppVpn();
}

async function pickRoute(kind, appId, value) {
  closeRouteMenu(false);
  const prev = appVpnState();
  const av = appVpnState();
  let patch;
  if (kind === 'primary') {
    av.primary = value === 'direct' ? 'auto' : normalizeRouteToken(value);
    patch = { primary: av.primary };
  } else if (kind === 'rest') {
    av.rest = value === 'proxy' ? 'proxy' : 'direct';
    patch = { rest: av.rest };
  } else {
    av.routes[appId] = normalizeRouteToken(value);
    patch = { routes: { [appId]: av.routes[appId] } };
  }
  state.settings.appVpn = av;
  renderAppVpn();
  await saveAppVpn(patch, prev);
  renderAppVpn();
}

async function connectApps() {
  if (state.appsBusy) return;
  const av = appVpnState();
  if (!av.apps.length) {
    showToast(t('err.appvpn-no-apps'), 'error');
    return;
  }
  const hasRoute = av.rest === 'proxy' || av.apps.some((id) => (av.routes[id] || 'auto') !== 'direct');
  if (!hasRoute) {
    showToast(t('err.appvpn-no-route'), 'error');
    return;
  }
  if (!state.elevated) {
    showToast(t('err.appvpn-elevation'), 'error');
    const el = $('#appvpn-elevate');
    if (el && typeof el.focus === 'function') el.focus();
    return;
  }
  state.appsBusy = true;
  closeRouteMenu(false);
  renderAppsBusy();
  try {
    const saved = await window.vpn.setSettings({
      appVpn: {
        enabled: true,
        apps: av.apps,
        routes: av.routes,
        primary: av.primary,
        rest: av.rest
      }
    });
    if (saved && typeof saved === 'object') state.settings = { ...state.settings, ...saved };
    if (state.status === 'connected' || state.status === 'connecting') {
      try { await window.vpn.disconnect(); } catch { /* already down */ }
    }
    let best = null;
    try {
      best = await window.vpn.pickBestAppServer();
    } catch { /* fall back to the current selection */ }
    if (best && best.ok && best.id) {
      state.selectedId = best.id;
      const p = profileById(best.id);
      if (p) state.pings[best.id] = best.ms;
    }
    renderAppVpn();
    await window.vpn.connect();
    if (best && best.ok && best.id && best.ms != null) {
      const p = profileById(best.id);
      showToast(t('apps.bestToast', { name: p && p.name ? p.name : '', ms: Math.round(best.ms) }));
    } else {
      showToast(t('apps.connectedToast'));
    }
  } catch (err) {
    showToast(errText(err && err.message), 'error');
  } finally {
    state.appsBusy = false;
    renderAppsBusy();
    renderAppVpn();
  }
}

async function requestElevation() {
  try {
    const r = await window.vpn.relaunchElevated();
    if (r && r.ok) showToast(t('apps.elevating'));
    else if (r && r.alreadyElevated) showToast(t('apps.adminOk'));
    else showToast(t('err.elevation-failed'), 'error');
  } catch (err) {
    showToast(errText(err && err.message), 'error');
  }
}

function initAppVpn() {
  const view = $('#view-apps');
  if (!view) return;
  const search = $('#apps-search');
  if (search) {
    search.addEventListener('input', () => {
      state.appsQuery = search.value || '';
      applyAppSearch();
    });
  }
  view.addEventListener('click', (e) => {
    const opt = e.target.closest('.route-option');
    if (opt) {
      const menu = $('#apps-route-menu');
      const kind = (menu && menu.dataset.kind) || (appsMenuTarget && appsMenuTarget.kind);
      const appId = (menu && menu.dataset.app) || (appsMenuTarget && appsMenuTarget.appId) || null;
      if (kind) pickRoute(kind, appId, opt.dataset.value);
      return;
    }
    const select = e.target.closest('.route-select');
    if (select) {
      openRouteMenu(select);
      return;
    }
    const tile = e.target.closest('.app-tile');
    if (tile) {
      toggleApp(tile.dataset.app);
      return;
    }
    if (e.target.closest('#apps-next')) {
      appsNext();
      return;
    }
    if (e.target.closest('#apps-back')) {
      state.appsStep = 'picker';
      closeRouteMenu(false);
      renderAppVpn();
      const input = $('#apps-search');
      if (input && typeof input.focus === 'function') input.focus({ preventScroll: true });
      return;
    }
    if (e.target.closest('#apps-connect-best')) {
      connectApps();
      return;
    }
    if (e.target.closest('#appvpn-elevate')) {
      requestElevation();
      return;
    }
    if (e.target.closest('#apps-bar-settings')) {
      selectView('settings');
      return;
    }
    if (e.target.closest('#apps-bar-account')) {
      if (state.elevated) showToast(t('apps.adminOk'));
      else requestElevation();
    }
  });
  view.addEventListener('keydown', (e) => {
    const select = e.target.closest('.route-select');
    if (select && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
      e.preventDefault();
      openRouteMenu(select);
    }
  });
  const menu = $('#apps-route-menu');
  if (menu) {
    menu.addEventListener('keydown', (e) => {
      const opts = Array.from(menu.querySelectorAll('.route-option'));
      if (!opts.length) return;
      const idx = opts.indexOf(document.activeElement);
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        opts[(idx + 1 + opts.length) % opts.length].focus();
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        opts[(idx - 1 + opts.length) % opts.length].focus();
      } else if (e.key === 'Home') {
        e.preventDefault();
        opts[0].focus();
      } else if (e.key === 'End') {
        e.preventDefault();
        opts[opts.length - 1].focus();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        closeRouteMenu(true);
      } else if (e.key === 'Tab') {
        closeRouteMenu(false);
      }
    });
  }
  document.addEventListener('mousedown', (e) => {
    if (!state.appsMenu) return;
    if (e.target.closest && (e.target.closest('#apps-route-menu') || e.target.closest('[data-route-select]'))) return;
    closeRouteMenu(false);
  }, true);
  window.addEventListener('resize', () => {
    if (state.appsMenu) closeRouteMenu(false);
    scheduleWires();
  });
  const main = $('#main');
  if (main) {
    main.addEventListener('scroll', () => {
      if (state.appsMenu) closeRouteMenu(false);
    }, { passive: true });
  }
  if (typeof ResizeObserver === 'function') {
    const diagram = $('#apps-diagram');
    if (diagram) {
      const ro = new ResizeObserver(() => scheduleWires());
      ro.observe(diagram);
    }
  }
}

/* ---------- theme ---------- */

const THEME_VALUES = ['blue', 'red', 'purple', 'green', 'cyan', 'amber', 'rose'];

function applyTheme() {
  const theme = THEME_VALUES.includes(state.settings.theme) ? state.settings.theme : 'blue';
  document.documentElement.dataset.theme = theme;
  document.querySelectorAll('.theme-swatch').forEach((b) => {
    b.setAttribute('aria-checked', String(b.dataset.value === theme));
  });
}

function initTheme() {
  document.querySelectorAll('.theme-swatch').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (btn.getAttribute('aria-checked') === 'true') return;
      const before = state.settings.theme;
      state.settings.theme = btn.dataset.value;
      applyTheme();
      commitSetting({ theme: btn.dataset.value }, () => {
        state.settings.theme = before;
        applyTheme();
      });
    });
  });
}

/* ---------- backup ---------- */

function initBackup() {
  $('#backup-export').addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    btn.classList.add('is-loading');
    try {
      const r = await window.vpn.exportBackup();
      if (r && r.ok) showToast(t('toast.backupExported'));
    } catch (err) {
      showToast(errText(err && err.message), 'error');
    } finally {
      btn.classList.remove('is-loading');
    }
  });
  $('#backup-import').addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    btn.classList.add('is-loading');
    try {
      const r = await window.vpn.importBackup();
      if (r && r.ok) {
        showToast(r.added ? t('toast.backupImported', { n: r.added }) : t('toast.backupNone'), r.added ? undefined : 'error');
      }
    } catch (err) {
      showToast(errText(err && err.message), 'error');
    } finally {
      btn.classList.remove('is-loading');
    }
  });
}

/* ---------- version ---------- */

function renderVersion() {
  const v = `v${state.version || '0.0.0'}`;
  const el = $('#version-value');
  if (el && el.textContent !== v) el.textContent = v;
  const side = $('#side-version');
  if (side && side.textContent !== v) side.textContent = v;
  // keep the update view's installed-version cell in sync after hydrate
  const upd = $('#update-current-version');
  const known = (currentUpdateStatus && currentUpdateStatus.currentVersion) || state.version;
  if (upd && known) {
    const label = versionLabel(known);
    if (upd.textContent !== label) upd.textContent = label;
  }
}

/* ---------- logs ---------- */

const logUi = { wrap: null, dot: null };

function appendLog(line, isError) {
  if (!logUi.wrap) {
    logUi.wrap = $('#log-lines');
    logUi.dot = $('#nav-logs-dot');
  }
  const wrap = logUi.wrap;
  if (!wrap) return;
  const visible = state.view === 'logs';
  // only follow the tail if the reader is already at the bottom; a hidden
  // log pane has no layout to measure, so skip the scroll reads entirely
  const nearBottom = !visible || wrap.scrollHeight - wrap.scrollTop - wrap.clientHeight <= 24;
  const div = document.createElement('div');
  div.className = isError ? 'log-line log-line-error' : 'log-line';
  div.textContent = line;
  wrap.appendChild(div);
  while (wrap.childElementCount > 400) wrap.removeChild(wrap.firstChild);
  if (visible && nearBottom) wrap.scrollTop = wrap.scrollHeight;
  // unread marker on the sidebar while another view is open
  if (!visible && logUi.dot && logUi.dot.hidden) logUi.dot.hidden = false;
}

function initLog() {
  const clear = $('#log-clear');
  if (clear) {
    clear.addEventListener('click', () => {
      $('#log-lines').textContent = '';
    });
  }
}

/* ---------- import actions ---------- */

function initImport() {
  const linksInput = $('#links-input');
  const subInput = $('#sub-url');
  linksInput.addEventListener('input', () => linksInput.classList.remove('has-error'));
  subInput.addEventListener('input', () => subInput.classList.remove('has-error'));

  $('#links-add').addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    btn.classList.add('is-loading');
    btn.disabled = true;
    try {
      const r = await window.vpn.addLinks(linksInput.value);
      if (r.added && r.failed) {
        showToast(t('toast.addedFailed', { a: r.added, b: r.failed }));
        linksInput.value = '';
        linksInput.classList.add('has-error');
        requestPings();
      } else if (r.added) {
        toastAdded(r.added);
        linksInput.value = '';
        requestPings();
      } else if (r.failed) {
        showToast(t('toast.failed', { n: r.failed }), 'error');
        linksInput.classList.add('has-error');
      } else {
        showToast(t('err.no-supported-links'), 'error');
        linksInput.classList.add('has-error');
      }
    } catch (err) {
      showToast(errText(err && err.message), 'error');
      linksInput.classList.add('has-error');
    } finally {
      btn.classList.remove('is-loading');
      btn.disabled = false;
    }
  });

  $('#sub-add').addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    btn.classList.add('is-loading');
    btn.disabled = true;
    try {
      const r = await window.vpn.addSubscription(subInput.value);
      toastAdded(r.added);
      subInput.value = '';
      requestPings();
    } catch (err) {
      showToast(errText(err && err.message), 'error');
      subInput.classList.add('has-error');
    } finally {
      btn.classList.remove('is-loading');
      btn.disabled = false;
    }
  });

  $('#empty-import-btn').addEventListener('click', () => {
    selectView('import');
    selectTab('links');
    $('#links-input').focus();
  });
}

/* ---------- connect ---------- */

function initConnect() {
  $('#connect-btn').addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    btn.classList.remove('is-rippling');
    void btn.offsetWidth;
    btn.classList.add('is-rippling');
    setTimeout(() => btn.classList.remove('is-rippling'), 420);
    // block a re-entrant click until a status event (or failure) lands
    btn.disabled = true;
    if (state.status === 'connected') {
      try {
        await window.vpn.disconnect();
        if (state.status === 'connected') renderStatus();
      } catch (err) {
        renderStatus();
        showToast(errText(err && err.message), 'error');
      }
    } else if (state.status === 'disconnected' || state.status === 'error') {
      state.status = 'connecting';
      renderStatus();
      try {
        await window.vpn.connect();
        if (state.status === 'disconnected' || state.status === 'error') renderStatus();
      } catch (err) {
        state.status = 'error';
        renderStatus();
        showToast(errText(err && err.message), 'error');
      }
    } else {
      renderStatus();
    }
  });
}

/* ---------- language ---------- */

function initLang() {
  document.querySelectorAll('.lang-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const before = state.settings.lang;
      state.settings.lang = btn.dataset.lang;
      applyLang();
      commitSetting({ lang: btn.dataset.lang }, () => {
        state.settings.lang = before;
        applyLang();
      });
    });
  });
}

/* ---------- window controls (in-app title bar) ---------- */

let winMaximized = false;

// refresh the custom window-control glyphs + labels (follows the UI language
// and the current maximize state; called on boot, on maximize changes and on
// every language switch)
function syncWinControls() {
  const min = $('#win-min');
  const max = $('#win-max');
  const close = $('#win-close');
  if (min) min.title = t('aria.winMin');
  if (close) {
    close.title = t('aria.winClose');
    close.setAttribute('aria-label', close.title);
  }
  if (max) {
    const label = t(winMaximized ? 'aria.winRestore' : 'aria.winMax');
    max.title = label;
    max.setAttribute('aria-label', label);
    const g = max.querySelector('.tb-glyph');
    if (g) g.innerHTML = icon(winMaximized ? 'restore' : 'maximize');
  }
}

function initWindowControls() {
  const min = $('#win-min');
  const max = $('#win-max');
  const close = $('#win-close');
  if (!min || !close) return;
  syncWinControls();
  if (window.vpn && typeof window.vpn.minimizeWindow === 'function') {
    min.addEventListener('click', () => { try { window.vpn.minimizeWindow(); } catch { /* noop */ } });
  }
  if (window.vpn && typeof window.vpn.toggleMaximize === 'function') {
    max.addEventListener('click', () => { try { window.vpn.toggleMaximize(); } catch { /* noop */ } });
    // double-click on the drag region toggles maximize like a native title bar
    const tb = document.querySelector('.topbar');
    if (tb) {
      tb.addEventListener('dblclick', (e) => {
        if (e.target.closest('button, .chip, .lang-switch, .titlebar-controls, #page-name')) return;
        try { window.vpn.toggleMaximize(); } catch { /* noop */ }
      });
    }
    if (typeof window.vpn.onMaximize === 'function') {
      window.vpn.onMaximize((maximized) => {
        winMaximized = !!maximized;
        syncWinControls();
      });
    }
  }
  if (window.vpn && typeof window.vpn.closeWindow === 'function') {
    close.addEventListener('click', () => { try { window.vpn.closeWindow(); } catch { /* noop */ } });
  }
}

/* ---------- update (banner + topbar chip + update view) ---------- */

let currentUpdateStatus = null;
let updateActionBusy = false;
let updateCheckAt = 0;

function formatUpdateDate(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  try {
    return new Intl.DateTimeFormat(state.settings.lang === 'en' ? 'en-US' : 'fa-IR', {
      year: 'numeric', month: 'short', day: 'numeric'
    }).format(d);
  } catch { return ''; }
}

function formatUpdateEta(sec) {
  if (sec == null || !Number.isFinite(sec) || sec < 0) return '—';
  const total = Math.round(sec);
  if (total < 60) return t('update.etaSec', { s: Math.max(1, total) });
  return t('update.etaMin', { m: Math.floor(total / 60), s: total % 60 });
}

function updateHeroCopy(s) {
  const mode = s.status || 'unknown';
  if (mode === 'available') {
    return {
      icon: 'download',
      spin: false,
      title: t('update.available', { version: s.version }),
      sub: s.portable ? t('update.portableNote') : t('update.availableSub')
    };
  }
  if (mode === 'checking') return { icon: 'refresh-cw', spin: true, title: t('update.checking'), sub: '' };
  if (mode === 'current') return { icon: 'check', spin: false, title: t('update.current'), sub: t('update.currentSub') };
  if (mode === 'downloading') {
    return {
      icon: 'download',
      spin: false,
      title: t('update.downloading', { percent: s.percent || 0 }),
      sub: t('update.fastNote')
    };
  }
  if (mode === 'installing') return { icon: 'refresh-cw', spin: true, title: t('update.installing'), sub: t('update.installingSub') };
  if (mode === 'error') return { icon: 'x', spin: false, title: t('update.error'), sub: t('update.errorSub') };
  if (mode === 'dev') return { icon: 'terminal', spin: false, title: t('update.dev'), sub: t('update.devSub') };
  return { icon: 'refresh-cw', spin: false, title: t('update.unknownTitle'), sub: t('update.unknownSub') };
}

function versionLabel(v) {
  if (!v) return '-';
  return `v${String(v).replace(/^v/, '')}`;
}

function renderUpdateView(s, mode) {
  const current = s.currentVersion || state.version || '';
  setElText($('#update-current-version'), versionLabel(current));

  // the "latest" cell only claims a new version when one is actually known
  const hasNew = mode === 'available' || mode === 'downloading' || mode === 'installing'
    || (mode === 'error' && !!s.version && (!!s.setupUrl || !!s.portableUrl));
  const latest = s.version || (mode === 'current' ? current : '');
  const latestCell = $('#update-latest-cell');
  if (latestCell) latestCell.dataset.state = hasNew ? 'available' : (mode === 'current' ? 'current' : 'unknown');
  setElText($('#update-latest-version'), latest ? versionLabel(latest) : (mode === 'checking' ? '…' : '-'));

  const badge = $('#update-state-badge');
  if (badge) {
    badge.dataset.state = mode;
    setElText(badge, t(`update.state.${mode}`));
  }

  const hero = $('#update-hero');
  const copy = updateHeroCopy(s);
  if (hero) hero.dataset.state = mode;
  const heroIcon = $('#update-hero-icon');
  if (heroIcon) {
    if (heroIcon.dataset.icon !== copy.icon) {
      heroIcon.dataset.icon = copy.icon;
      heroIcon.innerHTML = icon(copy.icon);
    }
    heroIcon.classList.toggle('is-spinning', !!copy.spin);
  }
  setElText($('#update-hero-title'), copy.title);
  setElText($('#update-hero-sub'), copy.sub);

  // release meta: publish date + installer size
  const meta = $('#update-release-meta');
  if (meta) {
    const bits = [];
    const date = formatUpdateDate(s.publishedAt);
    if (date) bits.push(t('update.published', { date }));
    const size = Number(s.portable ? (s.portableSize || s.setupSize) : (s.setupSize || s.portableSize)) || 0;
    if (size > 0) bits.push(t('update.fileSize', { size: fmtUsage(size) }));
    meta.textContent = bits.join(' · ');
    meta.hidden = bits.length === 0;
  }

  // download progress (multi-connection transfer stats from main)
  const showProgress = mode === 'downloading' || mode === 'installing';
  const prog = $('#update-progress');
  if (prog) prog.hidden = !showProgress;
  if (showProgress) {
    const pct = mode === 'installing' ? 100 : Math.max(0, Math.min(100, Number(s.percent) || 0));
    const pctRounded = Math.round(pct);
    setElText($('#update-progress-percent'), `${pctRounded}%`);
    const fill = $('#update-progress-fill');
    if (fill) fill.style.width = `${pct}%`;
    const track = $('#update-progress-track');
    if (track) {
      track.setAttribute('aria-valuenow', String(pctRounded));
      track.setAttribute('aria-valuetext', `${pctRounded}%`);
    }
    const total = Number(s.total) || 0;
    const done = Math.max(0, Number(s.downloaded) || 0);
    setElText($('#update-progress-bytes'), total > 0
      ? `${fmtUsage(Math.min(done, total))} / ${fmtUsage(total)}`
      : (done > 0 ? fmtUsage(done) : '—'));
    setElText($('#update-progress-speed'), s.speedBps > 0 && mode === 'downloading' ? fmtSpeed(s.speedBps) : '—');
    setElText($('#update-progress-eta'), mode === 'installing' ? '—' : formatUpdateEta(s.etaSec));
    const conn = $('#update-progress-conn');
    if (conn) {
      const n = Number(s.connections) || 0;
      conn.textContent = n > 1 && mode === 'downloading' ? t('update.connCount', { n }) : '';
      conn.hidden = !(n > 1 && mode === 'downloading');
    }
  }

  // release notes (plain text so markdown bullets never become layout surprises)
  const notesBlock = $('#update-notes-block');
  const notesEl = $('#update-notes');
  const notes = String(s.releaseNotes || '').trim();
  if (notesBlock) notesBlock.hidden = !notes;
  if (notesEl) setElText(notesEl, notes);

  // technical failure detail (codes like update-timeout)
  const errDetail = $('#update-error-detail');
  if (errDetail) {
    const showErr = mode === 'error' && !!s.message;
    errDetail.textContent = showErr ? t('update.errorDetail', { message: String(s.message) }) : '';
    errDetail.hidden = !showErr;
  }

  const portable = !!s.portable;
  const primary = $('#update-view-primary');
  const primaryText = $('#update-view-primary-text');
  const directBtn = $('#update-view-direct');
  const checkBtn = $('#update-view-check');
  let showPrimary = false;
  let primaryLabel = '';
  let primaryBusy = false;
  let primaryDisabled = false;
  if (mode === 'available' && !portable) {
    showPrimary = true;
    primaryLabel = t('update.download');
    primaryBusy = updateActionBusy;
    primaryDisabled = updateActionBusy;
  } else if (mode === 'error' && s.setupUrl && !portable) {
    showPrimary = true;
    primaryLabel = t('update.download');
    primaryBusy = updateActionBusy;
    primaryDisabled = updateActionBusy;
  } else if (mode === 'downloading' || mode === 'installing') {
    showPrimary = true;
    primaryLabel = mode === 'installing' ? t('update.installing') : t('update.downloading', { percent: s.percent || 0 });
    primaryBusy = true;
    primaryDisabled = true;
  }
  if (primary) {
    primary.hidden = !showPrimary;
    primary.disabled = primaryDisabled;
    primary.classList.toggle('is-loading', primaryBusy);
    setElText(primaryText, primaryLabel);
  }
  if (directBtn) {
    directBtn.hidden = !(mode === 'available' || mode === 'error');
    directBtn.disabled = updateActionBusy;
  }
  if (checkBtn) {
    const checking = mode === 'checking';
    checkBtn.disabled = checking || updateActionBusy || mode === 'downloading' || mode === 'installing';
    checkBtn.classList.toggle('is-loading', checking);
  }
  const portableNote = $('#update-portable-note');
  if (portableNote) portableNote.hidden = !(portable && (mode === 'available' || mode === 'error' || mode === 'downloading'));
  const fastNote = $('#update-fast-note');
  if (fastNote) fastNote.hidden = !(mode === 'available' || mode === 'error' || mode === 'downloading') || portable;
}

function renderUpdateStatus(st, manual) {
  if (st) currentUpdateStatus = st;
  const s = currentUpdateStatus || { status: 'unknown' };
  const banner = $('#update-banner');
  const text = $('#update-banner-text');
  const sub = $('#update-banner-sub');
  const primary = $('#update-primary-btn');
  const direct = $('#update-direct-btn');
  const retry = $('#update-retry-btn');
  const details = $('#update-details-btn');
  const chip = $('#update-btn');
  const dot = $('#nav-update-dot');

  const mode = s.status || 'unknown';

  // sidebar marker: something to look at while another view is open
  if (dot) {
    const actionable = mode === 'available' || mode === 'downloading' || mode === 'installing' || mode === 'error';
    dot.hidden = !actionable || state.view === 'update';
  }

  // topbar chip: doubles as a shortcut to the update view
  if (chip) {
    const label = mode === 'available' && s.version ? `v${s.version}`
      : mode === 'downloading' ? `${Math.round(Number(s.percent) || 0)}%`
        : mode === 'installing' ? t('update.state.installing') : '';
    chip.hidden = !label;
    if (label && chip.dataset.label !== label) {
      chip.dataset.label = label;
      chip.textContent = '';
      const dotEl = document.createElement('span');
      dotEl.className = 'chip-dot';
      dotEl.setAttribute('aria-hidden', 'true');
      chip.append(dotEl, document.createTextNode(label));
    }
    if (label) chip.title = t('update.checkBtn');
  }

  renderUpdateView(s, mode);

  if (mode === 'current' || mode === 'unknown' || mode === 'dev') {
    if (mode === 'current' && manual && !s.notified) showToast(t('update.current'));
    banner.hidden = true;
    return;
  }
  banner.hidden = false;
  primary.hidden = true;
  direct.hidden = true;
  retry.hidden = true;
  if (details) details.hidden = false;
  if (mode === 'checking') {
    text.textContent = t('update.checking');
    sub.textContent = '';
  } else if (mode === 'available') {
    text.textContent = t('update.available', { version: s.version });
    sub.textContent = s.portable ? t('update.portableNote') : t('update.availableSub');
    primary.hidden = false;
    primary.disabled = updateActionBusy;
    primary.textContent = s.portable ? t('update.direct') : t('update.download');
    // portable builds only ever have the browser action; don't show it twice
    direct.hidden = !!s.portable;
    direct.textContent = t('update.direct');
  } else if (mode === 'downloading') {
    text.textContent = t('update.downloading', { percent: s.percent || 0 });
    const total = Number(s.total) || 0;
    const done = Number(s.downloaded) || 0;
    const bits = [];
    if (total > 0) bits.push(`${fmtUsage(Math.min(done, total))} / ${fmtUsage(total)}`);
    if (s.speedBps > 0) bits.push(fmtSpeed(s.speedBps));
    if (s.etaSec != null) bits.push(formatUpdateEta(s.etaSec));
    sub.textContent = bits.length ? bits.join(' · ') : t('update.downloadingSub');
  } else if (mode === 'installing') {
    text.textContent = t('update.installing');
    sub.textContent = t('update.installingSub');
  } else if (mode === 'error') {
    text.textContent = t('update.error');
    sub.textContent = t('update.errorSub');
    // keep a direct retry of the download available after a failed transfer
    if (s.setupUrl && !s.portable) {
      primary.hidden = false;
      primary.disabled = updateActionBusy;
      primary.textContent = t('update.download');
    }
    direct.hidden = false;
    direct.textContent = t('update.direct');
    retry.hidden = false;
    retry.textContent = t('update.retry');
  }
}

async function runUpdateCheck(manual) {
  if (updateActionBusy) return;
  const btn = $('#update-view-check');
  const retry = $('#update-retry-btn');
  updateCheckAt = Date.now();
  if (btn) { btn.disabled = true; btn.classList.add('is-loading'); }
  if (retry) retry.disabled = true;
  try {
    const st = await window.vpn.checkUpdate();
    if (st) renderUpdateStatus(st, !!manual);
  } catch (e) {
    if (manual) showToast(errText(e && e.message), 'error');
  } finally {
    if (btn) btn.classList.remove('is-loading');
    if (retry) retry.disabled = false;
    renderUpdateStatus(null, false);
  }
}

async function runUpdateDownload() {
  const st = currentUpdateStatus || {};
  if (st.portable) { window.vpn.openDirect().catch(() => {}); return; }
  if (updateActionBusy) return;
  updateActionBusy = true;
  renderUpdateStatus(null, false);
  try {
    const res = await window.vpn.downloadInstall();
    if (res && res.ok === false && res.reason && res.reason !== 'dev' && res.reason !== 'no-update') {
      showToast(errText(res.message || res.reason), 'error');
    }
  } catch (e) {
    showToast(errText(e && e.message), 'error');
  } finally {
    updateActionBusy = false;
    renderUpdateStatus(null, false);
  }
}

function openUpdateDirect() {
  window.vpn.openDirect().catch(() => {});
}

function onOpenUpdateView() {
  const dot = $('#nav-update-dot');
  if (dot) dot.hidden = true;
  if (currentUpdateStatus) renderUpdateStatus(null, false);
  const mode = (currentUpdateStatus && currentUpdateStatus.status) || 'unknown';
  const stale = Date.now() - updateCheckAt > 60000;
  // opening the page looks for updates again, throttled, never during a transfer
  if (!updateActionBusy && stale && ['unknown', 'current', 'available', 'error', 'dev'].includes(mode)) {
    runUpdateCheck(false);
  }
}

function initUpdate() {
  const bind = (sel, fn) => {
    const el = $(sel);
    if (el) el.addEventListener('click', fn);
  };
  bind('#update-primary-btn', () => runUpdateDownload());
  bind('#update-direct-btn', () => openUpdateDirect());
  bind('#update-retry-btn', () => runUpdateCheck(true));
  bind('#update-details-btn', () => selectView('update'));
  bind('#update-btn', () => selectView('update'));
  bind('#update-view-primary', () => runUpdateDownload());
  bind('#update-view-direct', () => openUpdateDirect());
  bind('#update-view-check', () => runUpdateCheck(true));
  window.vpn.onUpdateStatus?.((st) => renderUpdateStatus(st, false));
  renderUpdateStatus(currentUpdateStatus || { status: 'unknown' }, false);
}

/* ---------- demo fallback (no preload / gate harness) ---------- */

function installDemoApi() {
  const badge = document.getElementById('demo-badge');
  if (badge) badge.hidden = false;
  let demoStCancelled = false;
  const listeners = {};
  const emit = (ch, payload) => (listeners[ch] || []).forEach((cb) => cb(payload));
  const profiles = [
    { id: 'demo-1', type: 'vless', name: 'Demo Reality', server: 'demo.example.com', server_port: 443 },
    { id: 'demo-2', type: 'vmess', name: 'Demo WS', server: 'vm.example.com', server_port: 443 }
  ];
  const api = {
    _stopTraffic: null,
    getState: async () => ({
      profiles,
      selectedId: profiles[0] ? profiles[0].id : null,
      subscriptions: [],
      settings: state.settings,
      warp: { registered: false, enabled: false },
      version: '0.1.4-demo',
      status: state.status,
      elevated: state.elevated === true,
      pings: { 'demo-1': 42, 'demo-2': 88 },
      appCatalog: DEFAULT_APP_CATALOG,
      appRoutes: {
        groups: [
          { value: 'group:-::demo.example.com', label: 'Demo Reality', subId: null, profileIds: ['demo-1'] },
          { value: 'group:-::vm.example.com', label: 'Demo WS', subId: null, profileIds: ['demo-2'] }
        ],
        subscriptions: []
      }
    }),
    relaunchElevated: async () => {
      state.elevated = true;
      emit('app:state-changed', await api.getState());
      return { ok: true };
    },
    pickBestAppServer: async () => {
      const best = profiles[0];
      if (!best) throw new Error('no-profile');
      state.selectedId = best.id;
      emit('app:state-changed', await api.getState());
      return { ok: true, id: best.id, ms: 42 };
    },
    addLinks: async () => ({ added: 0, failed: 0 }),
    addManual: async () => {
      profiles.push({ id: `demo-${Date.now()}`, type: 'trojan', name: 'Demo Manual', server: 'm.example.com', server_port: 443 });
      emit('app:state-changed', await api.getState());
      return { added: 1, failed: 0 };
    },
    removeProfile: async (id) => {
      const idx = profiles.findIndex((p) => p.id === id);
      if (idx >= 0) profiles.splice(idx, 1);
      if (state.selectedId === id) state.selectedId = profiles[0] ? profiles[0].id : null;
      emit('app:state-changed', await api.getState());
      return { ok: true };
    },
    selectProfile: async (id) => {
      state.selectedId = id;
      emit('app:state-changed', await api.getState());
      return { ok: true };
    },
    addSubscription: async () => ({ added: 4, failed: 0 }),
    refreshSubscription: async () => ({ added: 4, failed: 0 }),
    removeSubscription: async () => ({ ok: true }),
    pingAll: async () => ({ done: profiles.length }),
    cancelSpeedtest: async () => { demoStCancelled = true; return { ok: true }; },
    runSpeedtest: async (mode, testId) => {
      demoStCancelled = false;
      const emit = (payload) => (listeners['speedtest:progress'] || []).forEach((cb) => cb({}, testId ? { ...payload, id: testId } : payload));
      const wait = async (ms) => {
        const end = Date.now() + ms;
        while (Date.now() < end) {
          if (demoStCancelled) throw new Error('aborted');
          await new Promise((r) => setTimeout(r, 25));
        }
      };
      const result = {
        mode, viaVpn: mode === 'vpn',
        pingMs: 24, downMbps: 87.3, upMbps: 21.6,
        downBytes: 25165824, upBytes: 12582912
      };
      emit({ stage: 'ping', pingMs: 24 });
      await wait(500);
      emit({ stage: 'download', progress: 15, mbps: 60 });
      await wait(350);
      emit({ stage: 'download', progress: 100, mbps: 87.3 });
      await wait(250);
      emit({ stage: 'upload', progress: 25, mbps: 15 });
      await wait(350);
      emit({ stage: 'upload', progress: 100, mbps: 21.6 });
      emit({ stage: 'done', result });
      return result;
    },
    connect: async () => {
      if (state.status === 'connected' || state.status === 'connecting') throw new Error('already-running');
      state.status = 'connecting';
      emit('core:status', { status: 'connecting' });
      await new Promise((r) => setTimeout(r, 900));
      state.status = 'connected';
      emit('core:status', { status: 'connected' });
      emit('core:latency', { ms: 42 });
      let n = 0;
      const iv = setInterval(() => {
        n += 1;
        emit('core:traffic', { up: 12000 + n * 1300, down: 45000 + n * 9000 });
        if (n > 30) clearInterval(iv);
      }, 1000);
      api._stopTraffic = () => clearInterval(iv);
      return true;
    },
    disconnect: async () => {
      if (api._stopTraffic) api._stopTraffic();
      state.status = 'disconnected';
      emit('core:status', { status: 'disconnected' });
      return true;
    },
    testLatency: async () => emit('core:latency', { ms: 42 }),
    installUpdate: async () => ({ ok: true }),
    checkUpdate: async () => ({ status: 'current', version: 'demo' }),
    getUpdateState: async () => ({ status: 'unknown' }),
    downloadInstall: async () => ({ ok: false, reason: 'demo' }),
    openDirect: async () => ({ ok: true }),
    setSettings: async (patch) => {
      // mirror main's merge semantics: appVpn is partial-merged, not replaced
      if (patch.appVpn && typeof patch.appVpn === 'object') {
        const cur = state.settings.appVpn || { enabled: false, apps: [], routes: {}, primary: 'auto', rest: 'direct' };
        const pv = patch.appVpn;
        const apps = Array.isArray(pv.apps) ? pv.apps : (cur.apps || []);
        const routes = pv.routes && typeof pv.routes === 'object'
          ? { ...(cur.routes || {}), ...pv.routes }
          : (cur.routes || {});
        const next = {
          enabled: typeof pv.enabled === 'boolean' ? pv.enabled : !!cur.enabled,
          apps,
          routes: {},
          primary: 'primary' in pv ? (pv.primary === 'direct' ? 'auto' : pv.primary) : (cur.primary || 'auto'),
          rest: 'rest' in pv ? (pv.rest === 'proxy' ? 'proxy' : 'direct') : (cur.rest || 'direct')
        };
        for (const id of apps) next.routes[id] = (routes[id] && routes[id] !== 'direct') ? routes[id] : (routes[id] || 'auto');
        state.settings.appVpn = next;
      }
      for (const k of Object.keys(patch)) {
        if (k !== 'appVpn') state.settings[k] = patch[k];
      }
      emit('app:state-changed', await api.getState());
      return state.settings;
    },
    setWarp: async (enabled) => {
      if (enabled) {
        profiles.unshift({ id: 'warp-cloudflare', type: 'wireguard', name: 'Warp (Cloudflare)', server: '162.159.193.10', server_port: 2408, isWarp: true });
        state.selectedId = 'warp-cloudflare';
      } else {
        const idx = profiles.findIndex((p) => p.id === 'warp-cloudflare');
        if (idx >= 0) profiles.splice(idx, 1);
        if (state.selectedId === 'warp-cloudflare') state.selectedId = profiles[0] ? profiles[0].id : null;
      }
      emit('app:state-changed', await api.getState());
      return { ...state, warp: { registered: enabled, enabled } };
    },
    exportBackup: async () => ({ ok: false, canceled: true }),
    importBackup: async () => ({ ok: false, canceled: true }),
    onStatus: (cb) => { (listeners['core:status'] = listeners['core:status'] || []).push(cb); return () => {}; },
    onLog: (cb) => { (listeners['core:log'] = listeners['core:log'] || []).push(cb); return () => {}; },
    onTraffic: (cb) => { (listeners['core:traffic'] = listeners['core:traffic'] || []).push(cb); return () => {}; },
    onLatency: (cb) => { (listeners['core:latency'] = listeners['core:latency'] || []).push(cb); return () => {}; },
    onPings: (cb) => { (listeners['pings:result'] = listeners['pings:result'] || []).push(cb); return () => {}; },
    onSpeedtestProgress: (cb) => { (listeners['speedtest:progress'] = listeners['speedtest:progress'] || []).push(cb); return () => {}; },
    onUpdateReady: (cb) => { (listeners['app:update-ready'] = listeners['app:update-ready'] || []).push(cb); return () => {}; },
    onUpdateStatus: (cb) => { (listeners['app:update-status'] = listeners['app:update-status'] || []).push(cb); return () => {}; },
    onState: (cb) => { (listeners['app:state-changed'] = listeners['app:state-changed'] || []).push(cb); return () => {}; }
  };
  window.vpn = api;
}

if (!window.vpn) installDemoApi();

/* ---------- speedtest ---------- */

const GAUGE_CIRC = 2 * Math.PI * 52; // r=52 in the 120x120 gauge svg

// overall progress sweep across the three stages (aligned to the ring bands:
// ping 34°, download 155°, upload 155° with small gaps => 0.105 / 0.542)
const ST_SEG = { ping: [0, 0.105], download: [0.105, 0.542], upload: [0.542, 1] };

/* ---- speed units (conversion/formatting lives in src/speedunit.js) ---- */

const SU = window.SpeedUnit || {
  UNITS: ['mbps', 'kbs', 'mbs', 'gbs'],
  normalize: () => 'mbps',
  convert: (m) => (m == null || !Number.isFinite(m) || m < 0 ? null : m),
  format: (v) => (v == null ? '—' : String(Math.round(v * 10) / 10)),
  formatSpeed(m) { const v = this.convert(m); return this.format(v); }
};

function speedUnit() {
  return SU.normalize(state.settings.speedUnit);
}

function speedUnitLabel(unit) {
  return t(`unit.${unit}`);
}

function formatMs(value) {
  if (value == null || !Number.isFinite(value) || value < 0) return '—';
  return value >= 100 ? String(Math.round(value)) : String(Math.round(value * 10) / 10);
}

// "Animations: off" stops JS-driven motion too; "force" (the default when the
// setting is on) wins over the OS reduced-motion preference, matching the CSS.
function motionOff() {
  const m = document.documentElement.dataset.motion;
  if (m === 'off') return true;
  if (m === 'force') return false;
  return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
}

/* One rAF engine drives the ring arc, the glowing bead on its tip and the
   rolling readout. Progress events only move the targets; critically damped
   springs integrate toward them, so irregular network ticks never make the
   dial jump and the arc, tip and number always move in lockstep.
   pct is OVERALL progress 0..1 across the three ring bands. */
const clampPct = (p) => Math.max(0, Math.min(1, Number.isFinite(p) ? p : 0));
const GAUGE_STIFF = 85;    // arc + bead spring
const NUMBER_STIFF = 110;  // readout spring

let gaugeRaf = null;
let gaugeLast = 0;
let gaugeCur = 0;
let gaugeGoal = 0;
let gaugeVel = 0;
let gaugeSweep = null;

let numKind = null; // 'speed' (raw Mbps) | 'ping' (ms) | null
let numRawCur = 0;
let numRawGoal = 0;
let numRawVel = 0;

function renderGauge(p) {
  const fill = $('#gauge-fill');
  if (fill) fill.style.strokeDashoffset = String(GAUGE_CIRC * (1 - p));
  // the bead sits at local 3 o'clock = visual 12 o'clock (svg rotated -90deg);
  // the same 360deg sweep as the arc keeps it glued to the arc's leading edge
  const knob = $('#gauge-knob');
  if (knob) knob.setAttribute('transform', `rotate(${(360 * p).toFixed(2)} 60 60)`);
}

function gaugeRawText(raw) {
  if (numKind === 'ping') return formatMs(raw);
  const u = speedUnit();
  return SU.format(SU.convert(raw, u), u);
}

function writeGaugeNumber() {
  const num = $('#speedtest-value');
  const unitEl = $('#speedtest-unit');
  const wrap = $('#speedtest-value-wrap');
  if (!num) return;
  if (!numKind) {
    if (num.textContent !== '—') num.textContent = '—';
    if (wrap) wrap.dataset.len = '1';
    if (unitEl && unitEl.textContent !== '') unitEl.textContent = '';
    return;
  }
  const text = gaugeRawText(numRawCur);
  const unit = numKind === 'ping' ? 'ms' : speedUnitLabel(speedUnit());
  if (num.textContent !== text) {
    num.textContent = text;
    if (wrap) wrap.dataset.len = String(text.length);
  }
  if (unitEl && unitEl.textContent !== unit) unitEl.textContent = unit;
}

// one clock for every spring (performance.now, never mixed with the rAF stamp
// so a frame can never look negative/zero and fall back to a fake 16.7ms step)
function gaugeTick() {
  gaugeRaf = null;
  const now = performance.now();
  const dt = gaugeLast ? Math.min(48, Math.max(0, now - gaugeLast)) : 16.667;
  gaugeLast = now;
  const dtS = dt / 1000;
  let busy = false;

  if (gaugeSweep) {
    const sw = gaugeSweep;
    const t = Math.min(1, (now - sw.t0) / sw.dur);
    const e = 1 - Math.pow(1 - t, 3);
    gaugeCur = sw.from + (sw.to - sw.from) * e;
    gaugeVel = 0;
    renderGauge(gaugeCur);
    if (t < 1) busy = true;
    else {
      gaugeGoal = gaugeCur;
      gaugeSweep = null;
      if (sw.done) sw.done();
    }
  } else {
    const c = 2 * Math.sqrt(GAUGE_STIFF);
    const acc = (gaugeGoal - gaugeCur) * GAUGE_STIFF - gaugeVel * c;
    gaugeVel += acc * dtS;
    gaugeCur += gaugeVel * dtS;
    if (Math.abs(gaugeGoal - gaugeCur) < 0.0002 && Math.abs(gaugeVel) < 0.001) {
      gaugeCur = gaugeGoal;
      gaugeVel = 0;
    } else busy = true;
    renderGauge(gaugeCur);
  }

  if (numKind) {
    const c = 2 * Math.sqrt(NUMBER_STIFF);
    const acc = (numRawGoal - numRawCur) * NUMBER_STIFF - numRawVel * c;
    numRawVel += acc * dtS;
    numRawCur += numRawVel * dtS;
    const sameText = gaugeRawText(numRawCur) === gaugeRawText(numRawGoal);
    const slow = Math.abs(numRawVel) < Math.max(0.04, Math.abs(numRawGoal) * 0.0004);
    if (sameText && slow) {
      numRawCur = numRawGoal;
      numRawVel = 0;
    } else busy = true;
    writeGaugeNumber();
  }

  if (busy) gaugeRaf = requestAnimationFrame(gaugeTick);
  else gaugeLast = 0;
}

function gaugeFrameRequest() {
  if (!gaugeRaf) {
    // start the clock when the goal changed, not on the first callback, so the
    // opening spring step matches real elapsed time on high-refresh displays
    if (!gaugeLast) gaugeLast = performance.now();
    gaugeRaf = requestAnimationFrame(gaugeTick);
  }
}

function stopGaugeLoop() {
  if (gaugeRaf) { cancelAnimationFrame(gaugeRaf); gaugeRaf = null; }
  gaugeLast = 0;
  gaugeSweep = null;
  gaugeVel = 0;
}

// follow live progress (cancels any one-shot sweep)
function gaugeTrack(pct) {
  gaugeSweep = null;
  gaugeGoal = clampPct(pct);
  if (motionOff()) {
    gaugeLast = 0;
    gaugeVel = 0;
    gaugeCur = gaugeGoal;
    renderGauge(gaugeCur);
    return;
  }
  gaugeFrameRequest();
}

// one-shot eased sweep (completion landing)
function gaugeSweepTo(pct, dur, done) {
  const to = clampPct(pct);
  if (gaugeRaf) { cancelAnimationFrame(gaugeRaf); gaugeRaf = null; }
  gaugeLast = 0;
  gaugeVel = 0;
  if (motionOff() || !dur) {
    gaugeSweep = null;
    gaugeCur = gaugeGoal = to;
    renderGauge(to);
    if (done) done();
    return;
  }
  gaugeSweep = { from: gaugeCur, to, t0: performance.now(), dur, done };
  gaugeGoal = to;
  gaugeFrameRequest();
}

// jump straight to a value with no animation (start / reset)
function gaugeSnap(pct) {
  stopGaugeLoop();
  gaugeCur = gaugeGoal = clampPct(pct);
  renderGauge(gaugeCur);
}

// drive the big readout: raw megabits/s with kind 'speed' or milliseconds with
// kind 'ping'; null clears it back to the placeholder
function setGaugeNumber(raw, kind) {
  if (raw == null || !Number.isFinite(raw) || raw < 0) {
    numKind = null;
    numRawCur = 0;
    numRawGoal = 0;
    numRawVel = 0;
    writeGaugeNumber();
    return;
  }
  const nextKind = kind === 'ping' ? 'ping' : 'speed';
  const goal = Math.max(0, raw);
  if (motionOff()) {
    numKind = nextKind;
    numRawCur = numRawGoal = goal;
    numRawVel = 0;
    writeGaugeNumber();
    return;
  }
  if (numKind !== nextKind) { numRawCur = 0; numRawVel = 0; }
  numKind = nextKind;
  numRawGoal = goal;
  gaugeFrameRequest();
}

// normalizes the measured server record (Cloudflare meta or LibreSpeed entry)
// into the pieces shown on the speedtest card
function speedtestServerInfo(server) {
  if (!server) return null;
  const place = server.city && server.country ? `${server.city}, ${server.country}`
    : server.city || server.country || '';
  const name = place || server.name || server.host || '';
  if (!name) return null;
  const provider = server.provider === 'librespeed' ? 'LibreSpeed'
    : server.provider === 'cloudflare' ? 'Cloudflare' : '';
  const isp = server.isp && server.isp !== name && server.isp !== place ? String(server.isp) : '';
  const host = server.host && server.host !== name ? String(server.host) : '';
  const ip = server.ip && server.ip !== host ? String(server.ip) : '';
  return { name: String(name), isp, provider, host, ip };
}

function speedtestServerText(server) {
  const info = speedtestServerInfo(server);
  if (!info) return '';
  return [info.name, info.isp, info.host, info.ip].filter(Boolean).join(' · ');
}

function setElText(el, text) {
  if (el && el.textContent !== text) el.textContent = text;
}

function renderSpeedtestServer() {
  const el = $('#speedtest-server');
  if (!el) return;
  const info = speedtestServerInfo(state.speedtest.server);
  if (!info) {
    el.hidden = true;
    return;
  }
  const label = el.querySelector('.speedtest-server-label');
  setElText(label, t('speedtest.server'));
  const provider = $('#speedtest-server-provider');
  if (provider) {
    setElText(provider, info.provider);
    provider.hidden = !info.provider;
  }
  setElText($('#speedtest-server-name'), [info.name, info.isp].filter(Boolean).join(' · '));
  const meta = $('#speedtest-server-meta');
  if (meta) {
    const parts = [info.host, info.ip].filter(Boolean);
    // rebuild only when the host/ip pair actually changed
    const sig = parts.join('|');
    if (meta.dataset.sig !== sig) {
      meta.dataset.sig = sig;
      meta.replaceChildren();
      parts.forEach((part, i) => {
        if (i) {
          const sep = document.createElement('span');
          sep.className = 'speedtest-server-sep';
          sep.setAttribute('aria-hidden', 'true');
          sep.textContent = '·';
          meta.append(sep);
        }
        const b = document.createElement('bdi');
        b.dir = 'ltr';
        b.textContent = part;
        meta.append(b);
      });
    }
    meta.hidden = parts.length === 0;
  }
  el.hidden = false;
}

function setSpeedtestVolume(id, bytes) {
  const el = $(id);
  if (el) el.textContent = bytes != null && Number.isFinite(bytes) && bytes > 0 ? fmtUsage(Math.round(bytes)) : '';
}

function bumpTile(el) {
  if (!el) return;
  el.classList.remove('st-bump');
  void el.offsetWidth;
  el.classList.add('st-bump');
}

/* ---- result tiles ---- */

function speedCell(mbps) {
  const u = speedUnit();
  if (mbps == null || !Number.isFinite(mbps) || mbps < 0) return { text: null, unit: '' };
  return { text: SU.formatSpeed(mbps, u), unit: speedUnitLabel(u) };
}

function pingCell(ms) {
  if (ms == null || !Number.isFinite(ms) || ms < 0) return { text: null, unit: '' };
  return { text: String(Math.round(ms)), unit: 'ms' };
}

// sets a result tile and (optionally) pops it only when the value changed
// (number and unit live in separate spans: .st-value + .st-unit)
function setSpeedtestTile(id, cell, bump) {
  const el = $(id);
  if (!el) return;
  const text = cell && cell.text != null ? String(cell.text) : '—';
  const unit = cell && cell.text != null ? (cell.unit || '') : '';
  const changed = el.textContent !== text;
  if (changed) el.textContent = text;
  if (el.dataset.len !== String(text.length)) el.dataset.len = String(text.length);
  const row = el.closest('.st-numrow');
  const unitEl = row ? row.querySelector('.st-unit') : null;
  if (unitEl && unitEl.textContent !== unit) unitEl.textContent = unit;
  if (bump && changed) bumpTile(el);
}

function renderSpeedtestTiles() {
  const st = state.speedtest;
  const r = st.result || st.partial || {};
  setSpeedtestTile('#speedtest-ping', pingCell(r.pingMs), false);
  setSpeedtestTile('#speedtest-down', speedCell(r.downMbps), false);
  setSpeedtestTile('#speedtest-up', speedCell(r.upMbps), false);
  setSpeedtestVolume('#speedtest-down-vol', r.downBytes);
  setSpeedtestVolume('#speedtest-up-vol', r.upBytes);
}

// re-label everything speed-related when the unit setting changes
function refreshSpeedUnit() {
  writeGaugeNumber();
  renderSpeedtestTiles();
}

// dial ticks drawn once inside the ring (major tick every 30deg, aligned with
// the 12 o'clock start after the svg's -90deg rotation)
function buildGaugeTicks() {
  const g = $('#gauge-ticks');
  if (!g || g.childNodes.length) return;
  let minor = '';
  let major = '';
  for (let i = 0; i < 60; i++) {
    const a = (i * 6 * Math.PI) / 180;
    const isMajor = i % 5 === 0;
    const r1 = isMajor ? 40.5 : 42.5;
    const r2 = 45;
    const d = `M${(60 + r1 * Math.cos(a)).toFixed(2)} ${(60 + r1 * Math.sin(a)).toFixed(2)}`
      + `L${(60 + r2 * Math.cos(a)).toFixed(2)} ${(60 + r2 * Math.sin(a)).toFixed(2)}`;
    if (isMajor) major += d;
    else minor += d;
  }
  const add = (cls, d) => {
    const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    p.setAttribute('class', cls);
    p.setAttribute('d', d);
    g.appendChild(p);
  };
  add('gauge-tick gauge-tick-minor', minor);
  add('gauge-tick gauge-tick-major', major);
}

/* ---- stage label ---- */

function speedtestStageText() {
  const st = state.speedtest;
  if (!st.running) return st.result ? t('speedtest.done') : t('speedtest.ready');
  if (st.stage === 'download') return t('speedtest.downloading');
  if (st.stage === 'upload') return t('speedtest.uploading');
  return t('speedtest.pinging');
}

function renderSpeedtestStage() {
  const el = $('#speedtest-stage');
  if (!el) return;
  const text = speedtestStageText();
  if (el.textContent === text) return;
  el.textContent = text;
  if (motionOff()) return;
  el.classList.remove('is-entering');
  void el.offsetWidth;
  el.classList.add('is-entering');
}

// stop any running gauge/number animation and put the dial back to rest
function resetSpeedtestGauge() {
  numKind = null;
  numRawCur = 0;
  numRawGoal = 0;
  numRawVel = 0;
  gaugeSnap(0);
  writeGaugeNumber();
  const g = $('#speedtest-gauge');
  if (g) {
    delete g.dataset.complete;
    g.dataset.phase = '';
    g.dataset.active = 'false';
    g.dataset.retired = 'true';
  }
}

// after a result lands: the readout rolls to the download result while the arc
// sweeps home to full, then retires so the three coloured bands are revealed
function settleSpeedtestGauge(downMbps) {
  const st = state.speedtest;
  st.settling = true;
  // mark the finish in the same task that fills the tiles (the "complete"
  // flag starts the settle pulse immediately); the sweep still owns when the
  // arc retires and the phase changes to done
  const gauge = $('#speedtest-gauge');
  if (gauge) gauge.dataset.complete = 'true';
  if (downMbps != null && Number.isFinite(downMbps)) setGaugeNumber(downMbps, 'speed');
  gaugeSweepTo(1, 560, () => {
    st.settling = false;
    const g = $('#speedtest-gauge');
    if (!g) return;
    g.dataset.phase = 'done';
    g.dataset.retired = 'true';
    g.dataset.complete = 'true';
  });
}

// toggles the gauge centre between the live/final number and the GO button
function syncGaugeCenter() {
  const st = state.speedtest;
  const wrap = $('#speedtest-value-wrap');
  if (wrap) wrap.hidden = !(st.running || !!st.result);
  const go = $('#speedtest-start');
  if (go) go.hidden = st.running;
}

function speedtestPhase(phase, overallPct) {
  state.speedtest.stage = phase;
  const gauge = $('#speedtest-gauge');
  if (gauge) gauge.dataset.phase = phase;
  renderSpeedtestStage();
  if (overallPct != null) gaugeTrack(overallPct);
}

function speedtestErrorText(message) {
  const raw = String(message || '');
  const m = (raw.split(':').pop() || '').trim() || raw;
  const dict = state.settings.lang === 'en' ? I18N.en : I18N.fa;
  const key = `speedtest.err.${m}`;
  if (Object.prototype.hasOwnProperty.call(dict, key)) return dict[key];
  return t('speedtest.err.generic');
}

function renderSpeedtest() {
  const st = state.speedtest;
  const mode = st.mode === 'vpn' ? 'vpn' : 'direct';
  const connected = state.status === 'connected';
  const gauge = $('#speedtest-gauge');
  if (gauge) {
    gauge.dataset.active = String(st.running);
    // while a result is still settling, the completion sweep owns phase/retired
    if (!st.running && !st.settling) {
      const settled = !!st.result;
      gauge.dataset.phase = settled ? 'done' : '';
      gauge.dataset.retired = 'true';
      if (settled) {
        if (gauge.dataset.complete !== 'true') gauge.dataset.complete = 'true';
      } else {
        delete gauge.dataset.complete;
      }
    }
  }
  const group = $('#speedtest-mode');
  if (group) {
    group.querySelectorAll('.seg-btn').forEach((b) => {
      b.setAttribute('aria-checked', String(b.dataset.value === mode));
      b.disabled = st.running;
    });
    const vpnBtn = group.querySelector('[data-value="vpn"]');
    if (vpnBtn && !st.running) vpnBtn.disabled = !connected;
  }
  const hint = $('#speedtest-mode-hint');
  if (hint) hint.textContent = !connected && !st.running ? t('speedtest.vpnDisabledHint') : '';
  const badge = $('#speedtest-mode-badge');
  if (badge) {
    badge.textContent = t(mode === 'vpn' ? 'speedtest.badgeVpn' : 'speedtest.badgeDirect');
    badge.hidden = false;
  }
  const btn = $('#speedtest-start');
  if (btn) {
    btn.disabled = st.running;
    btn.classList.toggle('is-loading', st.running);
    btn.classList.toggle('is-restart', !st.running && !!st.result);
    btn.hidden = st.running;
    const status = $('#speedtest-status');
    if (status) {
      status.textContent = st.running ? t('speedtest.running')
        : st.result ? t('speedtest.again') : t('speedtest.start');
    }
  }
  const cancelBtn = $('#speedtest-cancel');
  if (cancelBtn) cancelBtn.hidden = !st.running;
  syncGaugeCenter();
  renderSpeedtestTiles();
  renderSpeedtestServer();
  renderSpeedtestStage();
}

function handleSpeedtestProgress(p) {
  if (!p || !p.stage) return;
  const st = state.speedtest;
  // ignore progress events from an older/cancelled test (generation token
  // echoed back by main via testId)
  if (p.id) {
    if (!st.running || p.id !== st.testId) return;
  }
  if (p.stage === 'ping') {
    st.partial = st.partial || {};
    st.partial.pingMs = p.pingMs;
    if (p.pingMs != null) {
      setSpeedtestTile('#speedtest-ping', pingCell(p.pingMs), true);
      setGaugeNumber(p.pingMs, 'ping');
    }
    speedtestPhase('ping', ST_SEG.ping[1]);
  } else if (p.stage === 'server') {
    st.server = p.server || null;
    renderSpeedtestServer();
  } else if (p.stage === 'download') {
    const prog = Math.max(0, Math.min(1, (p.progress || 0) / 100));
    if (p.mbps != null && Number.isFinite(p.mbps)) setGaugeNumber(p.mbps, 'speed');
    speedtestPhase('download', ST_SEG.download[0] + (ST_SEG.download[1] - ST_SEG.download[0]) * prog);
  } else if (p.stage === 'download-done') {
    st.partial = st.partial || {};
    st.partial.downMbps = p.downMbps;
    st.partial.downBytes = p.downBytes;
    setSpeedtestTile('#speedtest-down', speedCell(p.downMbps), true);
    setSpeedtestVolume('#speedtest-down-vol', p.downBytes);
  } else if (p.stage === 'upload') {
    const prog = Math.max(0, Math.min(1, (p.progress || 0) / 100));
    if (p.mbps != null && Number.isFinite(p.mbps)) setGaugeNumber(p.mbps, 'speed');
    speedtestPhase('upload', ST_SEG.upload[0] + (ST_SEG.upload[1] - ST_SEG.upload[0]) * prog);
  } else if (p.stage === 'upload-done') {
    st.partial = st.partial || {};
    st.partial.upMbps = p.upMbps;
    st.partial.upBytes = p.upBytes;
    setSpeedtestTile('#speedtest-up', speedCell(p.upMbps), true);
    setSpeedtestVolume('#speedtest-up-vol', p.upBytes);
  } else if (p.stage === 'done') {
    st.running = false;
    st.result = p.result || null;
    st.settling = !!st.result;
    st.stage = null;
    st.error = null;
    st.testId = null;
    st.partial = null;
    const doneErrEl = $('#speedtest-error');
    if (doneErrEl) doneErrEl.hidden = true;
    if (st.result) {
      if (st.result.server) st.server = st.result.server;
      renderSpeedtest();
      settleSpeedtestGauge(st.result.downMbps);
    } else {
      renderSpeedtest();
    }
    showToast(t('speedtest.done'));
  } else if (p.stage === 'error') {
    st.running = false;
    st.settling = false;
    st.stage = null;
    st.error = p.message || 'generic';
    st.testId = null;
    st.partial = null;
    resetSpeedtestGauge();
    const errEl = $('#speedtest-error');
    if (errEl) {
      errEl.textContent = speedtestErrorText(st.error);
      errEl.hidden = false;
    }
    renderSpeedtest();
  }
}

function initSpeedtest() {
  buildGaugeTicks();
  // speed unit picker lives on the speedtest page: reuses the shared segmented
  // radiogroup (arrow keys + roving tabindex) and re-renders the dial + tiles
  // as soon as it changes
  unitSeg = initSegmented('speedunit', speedUnit(), (picked) => {
    const before = speedUnit();
    const next = SU.normalize(picked);
    if (next === before) {
      if (unitSeg) unitSeg.set(before);
      return;
    }
    state.settings.speedUnit = next;
    refreshSpeedUnit();
    commitSetting({ speedUnit: next }, () => {
      state.settings.speedUnit = before;
      if (unitSeg) unitSeg.set(before);
      refreshSpeedUnit();
    });
  });
  const group = $('#speedtest-mode');
  if (group) {
    group.querySelectorAll('.seg-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (state.speedtest.running) return;
        state.speedtest.mode = btn.dataset.value === 'vpn' ? 'vpn' : 'direct';
        const errEl = $('#speedtest-error');
        if (errEl) errEl.hidden = true;
        renderSpeedtest();
      });
    });
  }
  const startBtn = $('#speedtest-start');
  if (startBtn) startBtn.addEventListener('click', async () => {
    const st = state.speedtest;
    if (st.running) return;
    const mode = st.mode === 'vpn' ? 'vpn' : 'direct';
    const errEl = $('#speedtest-error');
    if (mode === 'vpn' && state.status !== 'connected') {
      if (errEl) { errEl.textContent = t('speedtest.err.not-connected'); errEl.hidden = false; }
      return;
    }
    if (typeof window.vpn.runSpeedtest !== 'function') {
      if (errEl) { errEl.textContent = t('speedtest.err.generic'); errEl.hidden = false; }
      return;
    }
    const testId = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    st.running = true;
    st.settling = false;
    st.result = null;
    st.partial = {};
    st.error = null;
    st.server = null;
    st.stage = 'ping';
    st.testId = testId;
    if (errEl) errEl.hidden = true;
    // reset the board, then let the ring glide into the ping band
    const gEl = $('#speedtest-gauge');
    if (gEl) { delete gEl.dataset.complete; gEl.dataset.phase = 'ping'; gEl.dataset.retired = 'false'; }
    const srvEl = $('#speedtest-server');
    if (srvEl) srvEl.hidden = true;
    gaugeSnap(0);
    setGaugeNumber(null);
    renderSpeedtest();
    gaugeTrack(ST_SEG.ping[1]);
    try {
      const result = await window.vpn.runSpeedtest(mode, testId);
      // a cancelled/superseded test must not touch the board any more
      if (st.testId !== testId) return;
      if (result && result.error === 'busy') {
        // main-side already had a test in flight; never leave the board spinning
        st.running = false;
        st.settling = false;
        st.stage = null;
        st.testId = null;
        st.partial = null;
        resetSpeedtestGauge();
        if (errEl) { errEl.textContent = t('speedtest.err.busy'); errEl.hidden = false; }
        renderSpeedtest();
        return;
      }
      // handles a demo/polyfill API that returns the result without streaming
      if (result && result.pingMs != null && !state.speedtest.result) {
        st.result = result;
        st.running = false;
        st.settling = true;
        st.stage = null;
        st.testId = null;
        st.partial = null;
        if (result.server) st.server = result.server;
        if (errEl) errEl.hidden = true;
        renderSpeedtest();
        settleSpeedtestGauge(result.downMbps);
        showToast(t('speedtest.done'));
      }
    } catch (err) {
      // progress 'error' event may have already rendered the failure
      if (st.testId !== testId) return;
      st.running = false;
      st.settling = false;
      st.stage = null;
      st.testId = null;
      st.partial = null;
      st.error = (err && err.message) || 'generic';
      resetSpeedtestGauge();
      if (errEl) {
        errEl.textContent = speedtestErrorText(st.error);
        errEl.hidden = false;
      } else {
        showToast(speedtestErrorText(st.error), 'error');
      }
      renderSpeedtest();
    }
  });
  const cancelBtn = $('#speedtest-cancel');
  if (cancelBtn) cancelBtn.addEventListener('click', async () => {
    if (!state.speedtest.running) return;
    cancelBtn.disabled = true;
    try {
      if (typeof window.vpn.cancelSpeedtest === 'function') await window.vpn.cancelSpeedtest();
    } catch { /* main reports the failure through the error event */ }
    finally { cancelBtn.disabled = false; }
  });
  if (window.vpn && typeof window.vpn.onSpeedtestProgress === 'function') {
    window.vpn.onSpeedtestProgress(handleSpeedtestProgress);
  }
  renderSpeedtest();
}

/* ---------- pings ---------- */

function initPings() {
  $('#ping-refresh').addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    btn.classList.add('is-loading');
    try {
      await window.vpn.pingAll();
    } catch (err) {
      showToast(errText(err && err.message), 'error');
    } finally {
      btn.disabled = false;
      btn.classList.remove('is-loading');
    }
  });
}

/* ---------- boot ---------- */

function hydrate(data) {
  state.status = data.status || state.status;
  if (data.sessionUsage !== undefined) receiveSessionUsage(data.sessionUsage);
  if (typeof data.trafficSupported === 'boolean') state.trafficSupported = data.trafficSupported;
  state.profiles = data.profiles || [];
  state.selectedId = data.selectedId;
  state.pins = data.pins || {};  state.subscriptions = data.subscriptions || [];
  state.settings = { ...state.settings, ...(data.settings || {}) };
  state.warp = { ...state.warp, ...(data.warp || {}) };
  if (data.version) state.version = data.version;
  state.pings = data.pings || {};
  state.elevated = data.elevated === true;
  if (Array.isArray(data.appCatalog) && data.appCatalog.length) state.appCatalog = data.appCatalog;
  if (data.appRoutes && typeof data.appRoutes === 'object') {
    state.appRoutes = {
      groups: Array.isArray(data.appRoutes.groups) ? data.appRoutes.groups : [],
      subscriptions: Array.isArray(data.appRoutes.subscriptions) ? data.appRoutes.subscriptions : []
    };
  }
}

async function boot() {
  if (!window.vpn) {
    document.body.textContent = 'preload failed';
    return;
  }
  initViews();
  initTabs();
  initManualForm();
  initSettings();
  initWarp();
  initWarpMode();
  initAppVpn();
  initTheme();
  initBackup();
  initLog();
  initImport();
  initPasteImport();
  initConnect();
  initLang();
  initWindowControls();
  initPings();
  initSpeedtest();
  initUpdate();

  try {
    hydrate(await window.vpn.getState());
  } catch { /* first render with defaults */ }
  applyLang();
  applyTheme();
  renderSettings();
  renderWarp();
  renderWarpMode();
  renderAppVpn();
  renderVersion();
  requestPings();
  updateServersBadge();

  window.vpn.onState((data) => {
    hydrate(data);
    renderStatus();
    renderServers();
    renderSubs();
    renderSettings();
    renderWarp();
    renderWarpMode();
    renderAppVpn();
    renderVersion();
    updateServersBadge();
  });
  window.vpn.onStatus(({ status, trafficSupported, sessionUsage }) => {
    state.status = status;
    if (sessionUsage !== undefined) receiveSessionUsage(sessionUsage);
    if (typeof trafficSupported === 'boolean') state.trafficSupported = trafficSupported;
    renderStatus();
    renderSpeedtest();
  });
  window.vpn.onTraffic(receiveTraffic);
  window.vpn.onUsage?.((usage) => { receiveSessionUsage(usage); renderTraffic(); });
  setInterval(renderTraffic, 1000);
  window.vpn.onLatency(({ ms }) => {
    // late latency events arriving after disconnect must not overwrite the
    // reset placeholder with a stale value
    if (state.status !== 'connected') return;
    state.latency = ms;
    const el = $('#stat-latency');
    if (el) el.textContent = ms == null ? '—' : `${ms} ms`;
  });
  window.vpn.onPings(({ id, ms }) => {
    state.pings[id] = ms;
    const el = document.querySelector(`[data-ping-id="${id}"]`);
    if (el) setPingBadge(el, ms);
  });
  window.vpn.onLog(({ line }) => {
    appendLog(line, /error|fatal|failed/i.test(line));
  });
  // cached update status first (no network); main's own check lands shortly
  window.vpn.getUpdateState?.().then((st) => renderUpdateStatus(st, false)).catch(() => {});
  runSplash();
}

/* ---------- launch splash (Riot-style) ---------- */

// Types the brand name under the logo after the UI is ready, then fades the
// overlay away. When Animations is off (or the OS asks for reduced motion) the
// name appears instantly and the overlay clears at once; any input skips it.
function runSplash() {
  const splash = document.getElementById('splash');
  if (!splash) return;
  const nameEl = document.getElementById('splash-name');
  const BRAND = 'KTG';
  const reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  // data-motion is the app-level override: "off" is instant, "force" wins over
  // the OS preference (same convention as the CSS reduced-motion rules)
  const motion = document.documentElement.dataset.motion;
  const instant = motion === 'off' || (reduced && motion !== 'force');
  let finished = false;
  let typeTimer = null;
  let beatTimer = null;
  const finish = () => {
    if (finished) return;
    finished = true;
    clearTimeout(typeTimer);
    clearTimeout(beatTimer);
    if (nameEl) nameEl.textContent = BRAND;
    document.removeEventListener('pointerdown', finish, true);
    document.removeEventListener('keydown', finish, true);
    splash.setAttribute('data-state', 'hide');
    // let the fade-out finish before removing it from the layout/a11y tree
    setTimeout(() => {
      splash.remove();
    }, instant ? 30 : 500);
  };
  // one-shot dismissal: click or any key skips straight to the app
  document.addEventListener('pointerdown', finish, true);
  document.addEventListener('keydown', finish, true);
  if (instant) {
    if (nameEl) nameEl.textContent = BRAND;
    finish();
    return;
  }
  if (nameEl) nameEl.textContent = '';
  let i = 0;
  const typeChar = () => {
    if (finished) return;
    i += 1;
    if (nameEl) nameEl.textContent = BRAND.slice(0, i);
    if (i < BRAND.length) {
      typeTimer = setTimeout(typeChar, 150);
    } else {
      // small beat once the full name is visible, then reveal the app
      beatTimer = setTimeout(finish, 500);
    }
  };
  typeTimer = setTimeout(typeChar, 420);
}

boot();
