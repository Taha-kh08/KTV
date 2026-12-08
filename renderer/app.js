'use strict';

/* TahaVPN renderer: state, i18n (fa/en), rendering, events. */

const ICONS = {
  power: '<path d="M12 2v10"/><path d="M18.4 6.6a9 9 0 1 1-12.77.04"/>',
  shield: '<path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/>',
  'arrow-up': '<path d="M12 19V5"/><path d="m5 12 7-7 7 7"/>',
  'arrow-down': '<path d="M12 5v14"/><path d="m19 12-7 7-7-7"/>',
  activity: '<path d="M22 12h-2.48a2 2 0 0 0-1.93 1.46l-2.35 8.36a.25.25 0 0 1-.48 0L9.24 2.18a.25.25 0 0 0-.48 0l-2.35 8.36A2 2 0 0 1 4.49 12H2"/>',
  'trash-2': '<path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><line x1="10" x2="10" y1="11" y2="17"/><line x1="14" x2="14" y1="11" y2="17"/>',
  'refresh-cw': '<path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M8 16H3v5"/>',
  terminal: '<polyline points="4 17 10 11 4 5"/><line x1="12" x2="20" y1="19" y2="19"/>',
  'chevron-down': '<path d="m6 9 6 6 6-6"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
  server: '<rect width="20" height="8" x="2" y="2" rx="2" ry="2"/><rect width="20" height="8" x="2" y="14" rx="2" ry="2"/><line x1="6" x2="6.01" y1="6" y2="6"/><line x1="6" x2="6.01" y1="18" y2="18"/>'
};

function icon(name) {
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ''}</svg>`;
}

document.querySelectorAll('[data-icon]').forEach((el) => {
  el.innerHTML = icon(el.getAttribute('data-icon'));
});

const I18N = {
  fa: {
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
    'toast.removed': 'کانفیگ حذف شد',
    'toast.refreshed': 'اشتراک به‌روزرسانی شد',
    'toast.subRemoved': 'اشتراک حذف شد',
    'delete.confirm': 'حذف؟',
    'sub.delete': 'حذف اشتراک',
    'sub.refresh': 'به‌روزرسانی اشتراک',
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
    'settings.mixedPort': 'پورت پروکسی (SOCKS/HTTP)',
    'settings.clashPort': 'پورت API داخلی',
    'settings.mixedPortErr': 'پورت پروکسی نامعتبر است',
    'settings.clashPortErr': 'پورت API نامعتبر است',
    'logs.title': 'لاگ‌ها',
    'aria.traffic': 'ترافیک',
    'aria.importMethod': 'روش افزودن',
    'aria.type': 'نوع پروتکل',
    'aria.security': 'امنیت',
    'aria.network': 'شبکه',
    'aria.flow': 'Flow',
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
    'warp.enable': 'حالت Warp',
    'warp.enableHint': 'اتصال از طریق شبکه Cloudflare Warp؛ بدون نیاز به سرور شخصی',
    'warp.aria': 'فعال‌سازی Warp',
    'warp.status.off': 'با فعال‌سازی، کانفیگ Warp ساخته و به سرورها اضافه می‌شود',
    'warp.status.registered': 'حساب Warp ساخته شده؛ کلید را بزنید تا فعال شود',
    'warp.status.active': 'فعال — ترافیک از شبکه Warp عبور می‌کند',
    'warp.status.activeServer': 'فعال — سرور: {server}',
    'warp.status.registering': 'در حال ساخت کانفیگ Warp…',
    'warp.toast.on': 'Warp فعال شد',
    'warp.toast.off': 'Warp غیرفعال شد',
    'theme.blue': 'آبی مشکی',
    'theme.red': 'قرمز مشکی',
    'theme.purple': 'بنفش مشکی',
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
    'err.bad-backup': 'فایل پشتیبان معتبر نیست'
  },
  en: {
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
    'toast.removed': 'Config removed',
    'toast.refreshed': 'Subscription updated',
    'toast.subRemoved': 'Subscription removed',
    'delete.confirm': 'Delete?',
    'sub.delete': 'Delete subscription',
    'sub.refresh': 'Refresh subscription',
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
    'settings.mixedPort': 'Proxy port (SOCKS/HTTP)',
    'settings.clashPort': 'Internal API port',
    'settings.mixedPortErr': 'Invalid proxy port',
    'settings.clashPortErr': 'Invalid API port',
    'logs.title': 'Logs',
    'aria.traffic': 'Traffic',
    'aria.importMethod': 'Import method',
    'aria.type': 'Protocol type',
    'aria.security': 'Security',
    'aria.network': 'Network',
    'aria.flow': 'Flow',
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
    'warp.enable': 'Warp mode',
    'warp.enableHint': 'Connect through the Cloudflare Warp network; no personal server needed',
    'warp.aria': 'Enable Warp',
    'warp.status.off': 'Enabling creates a Warp config and adds it to your servers',
    'warp.status.registered': 'Warp account created; flip the switch to activate',
    'warp.status.active': 'Active — traffic goes through the Warp network',
    'warp.status.activeServer': 'Active — server: {server}',
    'warp.status.registering': 'Creating Warp config…',
    'warp.toast.on': 'Warp enabled',
    'warp.toast.off': 'Warp disabled',
    'theme.blue': 'Blue / Black',
    'theme.red': 'Red / Black',
    'theme.purple': 'Purple / Black',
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
    'err.bad-backup': 'The backup file is not valid'
  }
};

const state = {
  status: 'disconnected',
  profiles: [],
  selectedId: null,
  subscriptions: [],
  settings: { lang: 'fa', mixedPort: 2080, clashPort: 9090, autoProxy: true, theme: 'blue' },
  warp: { registered: false, enabled: false },
  version: '0.0.0',
  traffic: { up: 0, down: 0 },
  latency: null,
  pings: {},
  tab: 'links',
  manual: { type: 'vless', security: 'none', network: 'tcp', flow: 'none' }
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

/* ---------- toast ---------- */

let toastTimer = null;
function showToast(text, kind) {
  const el = $('#toast');
  el.textContent = text;
  el.classList.toggle('toast-error', kind === 'error');
  el.classList.add('is-visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('is-visible'), 3200);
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
}

function applyLang() {
  const lang = state.settings.lang === 'en' ? 'en' : 'fa';
  document.documentElement.lang = lang;
  document.documentElement.dir = lang === 'fa' ? 'rtl' : 'ltr';
  document.querySelectorAll('.lang-btn').forEach((b) => {
    b.setAttribute('aria-checked', String(b.dataset.lang === lang));
  });
  applyStaticI18n();
  renderStatus();
  renderServers();
  renderSubs();
  renderWarp();
  renderManualVisibility();
  renderManualSecurityLabels();
  if (currentUpdateStatus) renderUpdateStatus(currentUpdateStatus, false);
}

/* ---------- status ---------- */

function renderStatus() {
  const s = state.status;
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
    meta.textContent = t('hero.meta.selected', { name: `${selected.name} ` });
    const addr = document.createElement('span');
    addr.setAttribute('dir', 'ltr');
    addr.textContent = `(${selected.server}:${selected.server_port})`;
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
}

/* ---------- servers ---------- */

let deleteTimers = new Map();

function renderServers() {
  const list = $('#server-list');
  const empty = $('#servers-empty');
  list.textContent = '';
  const profiles = state.profiles || [];
  $('#servers-count').textContent = String(profiles.length);
  empty.hidden = profiles.length > 0;

  for (const p of profiles) {
    const li = document.createElement('li');
    li.className = 'server-row';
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

    list.appendChild(li);
  }
}

/* ---------- subscriptions ---------- */

function renderSubs() {
  const list = $('#sub-list');
  list.textContent = '';
  for (const s of state.subscriptions || []) {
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

function renderSettings() {
  $('#autoproxy-switch').setAttribute('aria-checked', String(!!state.settings.autoProxy));
  const mixed = $('#s-mixed-port');
  const clash = $('#s-clash-port');
  if (document.activeElement !== mixed) mixed.value = String(state.settings.mixedPort);
  if (document.activeElement !== clash) clash.value = String(state.settings.clashPort);
}

function initSettings() {
  $('#autoproxy-switch').addEventListener('click', async (e) => {
    const next = e.currentTarget.getAttribute('aria-checked') !== 'true';
    e.currentTarget.setAttribute('aria-checked', String(next));
    try {
      await window.vpn.setSettings({ autoProxy: next });
    } catch (err) {
      showToast(errText(err && err.message), 'error');
    }
  });

  const wirePort = (id, key, errorId, errKey) => {
    const input = $(id);
    const errEl = $(errorId);
    input.addEventListener('change', () => {
      const raw = input.value.trim();
      const n = /^\d+$/.test(raw) ? parseInt(raw, 10) : NaN;
      if (Number.isInteger(n) && n > 0 && n < 65536) {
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
    el.textContent = w.server ? t('warp.status.activeServer', { server: w.server }) : t('warp.status.active');
  } else if (w.registered) {
    el.textContent = t('warp.status.registered');
  } else {
    el.textContent = t('warp.status.off');
  }
}

function initWarp() {
  $('#warp-switch').addEventListener('click', async (e) => {
    const btn = e.currentTarget;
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

/* ---------- theme ---------- */

const THEME_VALUES = ['blue', 'red', 'purple'];

function applyTheme() {
  const theme = THEME_VALUES.includes(state.settings.theme) ? state.settings.theme : 'blue';
  document.documentElement.dataset.theme = theme;
  document.querySelectorAll('.theme-swatch').forEach((b) => {
    b.setAttribute('aria-checked', String(b.dataset.value === theme));
  });
}

function initTheme() {
  document.querySelectorAll('.theme-swatch').forEach((btn) => {
    btn.addEventListener('click', async () => {
      if (btn.getAttribute('aria-checked') === 'true') return;
      state.settings.theme = btn.dataset.value;
      applyTheme();
      try { await window.vpn.setSettings({ theme: btn.dataset.value }); } catch { /* noop */ }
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
  const el = $('#version-value');
  if (el) el.textContent = `v${state.version || '0.0.0'}`;
}

/* ---------- logs ---------- */

function appendLog(line, isError) {
  const wrap = $('#log-lines');
  const div = document.createElement('div');
  div.className = isError ? 'log-line log-line-error' : 'log-line';
  div.textContent = line;
  wrap.appendChild(div);
  while (wrap.children.length > 250) wrap.removeChild(wrap.firstChild);
  wrap.scrollTop = wrap.scrollHeight;
}

function initLog() {
  $('#log-toggle').addEventListener('click', (e) => {
    const btn = e.currentTarget;
    const panel = $('#log-panel');
    const open = btn.getAttribute('aria-expanded') !== 'true';
    btn.setAttribute('aria-expanded', String(open));
    panel.hidden = !open;
  });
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
      if (r.added) {
        toastAdded(r.added);
        linksInput.value = '';
        requestPings();
      }
      if (r.failed) {
        showToast(t('toast.failed', { n: r.failed }), 'error');
        linksInput.classList.add('has-error');
      }
      if (!r.added && !r.failed) {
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
    selectTab('links');
    $('#panel-links').scrollIntoView({ block: 'center' });
    $('#links-input').focus();
  });
}

/* ---------- connect ---------- */

function initConnect() {
  $('#connect-btn').addEventListener('click', async () => {
    if (state.status === 'connected') {
      try { await window.vpn.disconnect(); } catch (e) { showToast(errText(e && e.message), 'error'); }
    } else if (state.status === 'disconnected' || state.status === 'error') {
      try { await window.vpn.connect(); } catch (e) { showToast(errText(e && e.message), 'error'); }
    }
  });
}

/* ---------- language ---------- */

function initLang() {
  document.querySelectorAll('.lang-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      state.settings.lang = btn.dataset.lang;
      applyLang();
      try { await window.vpn.setSettings({ lang: btn.dataset.lang }); } catch { /* noop */ }
    });
  });
}

/* ---------- update banner ---------- */

let currentUpdateStatus = null;

function renderUpdateStatus(st, manual) {
  if (st) currentUpdateStatus = st;
  const s = currentUpdateStatus || { status: 'unknown' };
  const banner = $('#update-banner');
  const text = $('#update-banner-text');
  const sub = $('#update-banner-sub');
  const primary = $('#update-primary-btn');
  const direct = $('#update-direct-btn');
  const retry = $('#update-retry-btn');
  const chip = $('#update-btn');

  const mode = s.status || 'unknown';
  if (mode === 'current' || mode === 'unknown' || mode === 'dev') {
    if (mode === 'current' && manual && !s.notified) showToast(t('update.current'));
    banner.hidden = true;
    chip.hidden = true;
    return;
  }
  banner.hidden = false;
  primary.hidden = true;
  direct.hidden = true;
  retry.hidden = true;
  chip.hidden = true;
  if (mode === 'checking') {
    text.textContent = t('update.checking');
    sub.textContent = '';
  } else if (mode === 'available') {
    text.textContent = t('update.available', { version: s.version });
    sub.textContent = t('update.availableSub');
    primary.hidden = false;
    primary.disabled = false;
    primary.textContent = s.portable ? t('update.direct') : t('update.download');
    direct.hidden = false;
    direct.textContent = t('update.direct');
    chip.hidden = false;
    chip.innerHTML = `<span class="chip-dot" aria-hidden="true"></span>v${s.version}`;
    chip.title = t('update.checkBtn');
  } else if (mode === 'downloading') {
    text.textContent = t('update.downloading', { percent: s.percent || 0 });
    sub.textContent = t('update.downloadingSub');
  } else if (mode === 'installing') {
    text.textContent = t('update.installing');
    sub.textContent = t('update.installingSub');
  } else if (mode === 'error') {
    text.textContent = t('update.error');
    sub.textContent = t('update.errorSub');
    // keep a direct retry of the download available after a failed transfer
    if (s.setupUrl && !s.portable) {
      primary.hidden = false;
      primary.disabled = false;
      primary.textContent = t('update.download');
    }
    direct.hidden = false;
    direct.textContent = t('update.direct');
    retry.hidden = false;
    retry.textContent = t('update.retry');
  }
}

function initUpdate() {
  const chip = $('#update-btn');
  const primary = $('#update-primary-btn');
  const direct = $('#update-direct-btn');
  const retry = $('#update-retry-btn');

  primary.addEventListener('click', async () => {
    if ((currentUpdateStatus || {}).portable) { window.vpn.openDirect().catch(() => {}); return; }
    primary.disabled = true;
    try { await window.vpn.downloadInstall(); } catch (e) { primary.disabled = false; showToast(errText(e && e.message), 'error'); }
  });
  direct.addEventListener('click', () => { window.vpn.openDirect().catch(() => {}); });
  retry.addEventListener('click', async () => {
    retry.disabled = true;
    try { renderUpdateStatus(await window.vpn.checkUpdate(), true); } catch (e) { showToast(errText(e && e.message), 'error'); }
    retry.disabled = false;
  });
  chip.addEventListener('click', async () => {
    if ((currentUpdateStatus || {}).portable) { window.vpn.openDirect().catch(() => {}); return; }
    chip.disabled = true;
    try { await window.vpn.downloadInstall(); } catch (e) { showToast(errText(e && e.message), 'error'); }
    chip.disabled = false;
  });
  window.vpn.onUpdateStatus?.((st) => renderUpdateStatus(st, false));
}

/* ---------- demo fallback (no preload / gate harness) ---------- */

function installDemoApi() {
  const badge = document.getElementById('demo-badge');
  if (badge) badge.hidden = false;
  const listeners = {};
  const emit = (ch, payload) => (listeners[ch] || []).forEach((cb) => cb({}, payload));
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
      status: state.status
    }),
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
      Object.assign(state.settings, patch);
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
    onUpdateReady: (cb) => { (listeners['app:update-ready'] = listeners['app:update-ready'] || []).push(cb); return () => {}; },
    onUpdateStatus: (cb) => { (listeners['app:update-status'] = listeners['app:update-status'] || []).push(cb); return () => {}; },
    onState: (cb) => { (listeners['app:state-changed'] = listeners['app:state-changed'] || []).push(cb); return () => {}; }
  };
  window.vpn = api;
}

if (!window.vpn) installDemoApi();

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
  state.profiles = data.profiles || [];
  state.selectedId = data.selectedId;
  state.subscriptions = data.subscriptions || [];
  state.settings = { ...state.settings, ...(data.settings || {}) };
  state.warp = { ...state.warp, ...(data.warp || {}) };
  if (data.version) state.version = data.version;
  state.pings = data.pings || {};
}

async function boot() {
  if (!window.vpn) {
    document.body.textContent = 'preload failed';
    return;
  }
  initTabs();
  initManualForm();
  initSettings();
  initWarp();
  initTheme();
  initBackup();
  initLog();
  initImport();
  initConnect();
  initLang();
  initPings();
  initUpdate();

  try {
    hydrate(await window.vpn.getState());
  } catch { /* first render with defaults */ }
  applyLang();
  applyTheme();
  renderSettings();
  renderWarp();
  renderVersion();
  requestPings();

  window.vpn.onState((data) => {
    hydrate(data);
    renderStatus();
    renderServers();
    renderSubs();
    renderSettings();
    renderWarp();
    renderVersion();
  });
  window.vpn.onStatus(({ status }) => {
    state.status = status;
    renderStatus();
    if (status !== 'connected') {
      state.traffic = { up: 0, down: 0 };
      $('#stat-up').textContent = '0 B/s';
      $('#stat-down').textContent = '0 B/s';
    }
  });
  window.vpn.onTraffic(({ up, down }) => {
    state.traffic = { up, down };
    $('#stat-up').textContent = fmtSpeed(up);
    $('#stat-down').textContent = fmtSpeed(down);
  });
  window.vpn.onLatency(({ ms }) => {
    state.latency = ms;
    $('#stat-latency').textContent = ms == null ? '-' : `${ms} ms`;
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
}

boot();
