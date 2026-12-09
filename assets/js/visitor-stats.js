(function () {
  'use strict';
  var panel = document.querySelector('.visitor-stats');
  if (!panel || !panel.dataset.endpoint) return;
  var endpoint;
  try {
    endpoint = new URL(panel.dataset.endpoint);
    if (endpoint.protocol !== 'https:' && endpoint.hostname !== 'localhost' && endpoint.hostname !== '127.0.0.1') return;
  } catch (_) { return; }

  var status = panel.querySelector('[data-stats-status]');
  var storageKey = 'visitor-stats-v1:' + endpoint.href;
  var sessionLength = 24 * 60 * 60 * 1000;
  var cacheLength = sessionLength;
  var cached = null;
  try { cached = JSON.parse(localStorage.getItem(storageKey)); } catch (_) { /* Storage is optional. */ }

  function render(data, stale) {
    if (!data || !Number.isSafeInteger(data.total) || data.total < 0 || !data.continents || !data.regions) return false;
    panel.querySelectorAll('[data-stat]').forEach(function (element) {
      var key = element.dataset.stat;
      var value = key === 'total' ? data.total : (data.continents[key] || data.regions[key] || 0);
      element.textContent = Number.isSafeInteger(value) && value >= 0 ? value.toLocaleString() : '—';
    });
    panel.querySelector('[data-stat-row="unknown"]').hidden = !data.continents.unknown;
    var since = /^\d{4}-\d{2}-\d{2}/.test(data.since || '') ? ' · since ' + data.since.slice(0, 10) : '';
    status.textContent = '24-hour visit sessions · approximate location' + since + (stale ? ' · cached' : '');
    return true;
  }

  async function load() {
    var now = Date.now();
    var sameSession = cached && typeof cached.id === 'string' && now >= cached.started && now - cached.started < sessionLength;
    var rendered = cached && render(cached.data, true);
    // Only revisit the API after 24 hours, even if a stored session started earlier.
    if (rendered && now >= cached.fetched && now - cached.fetched < cacheLength) return;
    var id = sameSession ? cached.id : (crypto.randomUUID ? crypto.randomUUID() : Array.from(crypto.getRandomValues(new Uint8Array(16)), function (v) { return v.toString(16).padStart(2, '0'); }).join(''));
    var started = sameSession ? cached.started : now;
    if (!rendered) status.textContent = 'Loading visitor statistics…';
    var controller = new AbortController();
    var timeout = setTimeout(function () { controller.abort(); }, 5000);
    try {
      // text/plain is a CORS simple request: one round trip, no OPTIONS preflight.
      var response = await fetch(endpoint.href, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain' },
        body: JSON.stringify({ id: id }),
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
        signal: controller.signal
      });
      if (!response.ok) throw new Error('Statistics unavailable');
      var data = await response.json();
      if (!render(data, false)) throw new Error('Invalid statistics');
      try {
        localStorage.setItem(storageKey, JSON.stringify({ id: id, started: started, fetched: Date.now(), data: data }));
      } catch (_) { /* Counts still work when local storage is disabled. */ }
    } catch (_) {
      if (!rendered) status.textContent = 'Visitor statistics are temporarily unavailable.';
    } finally {
      clearTimeout(timeout);
    }
  }

  if ('requestIdleCallback' in window) window.requestIdleCallback(load, { timeout: 3000 });
  else setTimeout(load, 0);
}());
