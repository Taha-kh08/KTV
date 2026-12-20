'use strict';
// Speed unit conversion + formatting shared by the renderer (window.SpeedUnit)
// and the Node test suite. The speed engine reports megabits/s; the UI shows
// whichever unit the user picked in Settings.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SpeedUnit = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  const UNITS = ['mbps', 'kbs', 'mbs', 'gbs'];
  const BYTES_PER_KB = 1024; // 1 KB = 1024 B, 1 MB = 1024 KB, 1 GB = 1024 MB

  function normalize(unit) {
    return UNITS.includes(unit) ? unit : 'mbps';
  }

  // megabits/s -> numeric value in the chosen unit (null when there is no value)
  function convert(mbps, unit) {
    if (mbps == null || !Number.isFinite(mbps) || mbps < 0) return null;
    const bytesPerSec = (mbps * 1e6) / 8;
    switch (normalize(unit)) {
      case 'kbs': return bytesPerSec / BYTES_PER_KB;
      case 'mbs': return bytesPerSec / (BYTES_PER_KB ** 2);
      case 'gbs': return bytesPerSec / (BYTES_PER_KB ** 3);
      default: return mbps;
    }
  }

  // Fixed decimals per unit keep the readout width stable while it animates:
  // speeds are shown with at most a few fractional digits and shrink as they grow.
  function format(value, unit) {
    if (value == null || !Number.isFinite(value) || value < 0) return '—';
    const u = normalize(unit);
    let decimals;
    if (u === 'kbs') decimals = value >= 100 ? 0 : 1;
    else if (u === 'gbs') decimals = value >= 100 ? 1 : value >= 1 ? 2 : 3;
    else decimals = value >= 100 ? 1 : 2;
    const factor = 10 ** decimals;
    const rounded = Math.round(value * factor) / factor;
    return rounded.toFixed(decimals);
  }

  function formatSpeed(mbps, unit) {
    return format(convert(mbps, unit), unit);
  }

  return { UNITS, BYTES_PER_KB, normalize, convert, format, formatSpeed };
});
