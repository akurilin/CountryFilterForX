// Runs inside x.com itself (MAIN world) so requests use your normal logged-in session.
// It looks up "About this account" data and, only when you click Block, blocks an account.
(() => {
  if (window.__xcfPage) return;
  window.__xcfPage = true;

  // Public bearer token used by the x.com web app itself.
  const WEB_BEARER = 'Bearer AAAAAAAAAAAAAAAAAAAAANRILgAAAAAAnNwIzUejRCOuH5E6I8xnZz4puTs%3D1Zv7ttfk8LF81IUq16cHjhLTvJu4FA33AGWWjCpTnA';
  const API_HOST = location.hostname.endsWith('twitter.com') ? 'https://api.twitter.com' : 'https://api.x.com';
  const ENDPOINTS = [
    { base: '/i/api/graphql', queryId: '73d-BZMyu0knQAljgKbJuQ', relayLoggedIn: true },
    { base: `${API_HOST}/graphql`, queryId: '73d-BZMyu0knQAljgKbJuQ', relayLoggedIn: true },
    { base: '/i/api/graphql', queryId: 'XRqGa7EeokUU5kppkh13EA', relayLoggedIn: false }
  ];
  let endpointIdx = 0;
  let captured = null;

  const KEEP = ['authorization', 'x-csrf-token', 'x-twitter-active-user', 'x-twitter-auth-type', 'x-twitter-client-language'];

  function promoteEndpoint(base, queryId, relayLoggedIn) {
    const existing = ENDPOINTS.findIndex(e => e.base === base && e.queryId === queryId);
    if (existing >= 0) {
      const [ep] = ENDPOINTS.splice(existing, 1);
      ENDPOINTS.unshift(ep);
    } else {
      ENDPOINTS.unshift({ base, queryId, relayLoggedIn });
    }
    endpointIdx = 0;
  }

  function capture(url, rawHeaders) {
    try {
      url = String(url || '');
      const isApi = url.includes('/i/api/') || /^https:\/\/api\.(?:x|twitter)\.com\//.test(url);
      if (!isApi) return;
      const m = url.match(/(https:\/\/api\.(?:x|twitter)\.com\/graphql|\/i\/api\/graphql)\/([\w-]+)\/AboutAccountQuery/);
      if (m) promoteEndpoint(m[1], m[2], url.includes('__relay_internal__'));
      if (!rawHeaders) return;
      const h = {};
      if (rawHeaders instanceof Headers) rawHeaders.forEach((v, k) => { h[k.toLowerCase()] = v; });
      else if (Array.isArray(rawHeaders)) rawHeaders.forEach(([k, v]) => { h[String(k).toLowerCase()] = v; });
      else for (const k of Object.keys(rawHeaders)) h[k.toLowerCase()] = rawHeaders[k];
      if (!h.authorization || !h['x-csrf-token']) return;
      const keep = {};
      for (const k of KEEP) if (h[k]) keep[k] = h[k];
      captured = keep;
    } catch (_) { /* ignore */ }
  }

  const origFetch = window.fetch;
  window.fetch = function (input, init) {
    try {
      const url = typeof input === 'string' ? input : (input && input.url) || String(input);
      capture(url, (init && init.headers) || (input instanceof Request ? input.headers : null));
    } catch (_) {}
    return origFetch.apply(this, arguments);
  };

  const XO = XMLHttpRequest.prototype;
  const origOpen = XO.open, origSet = XO.setRequestHeader, origSend = XO.send;
  XO.open = function (method, url) { this.__xcfUrl = url; this.__xcfH = {}; return origOpen.apply(this, arguments); };
  XO.setRequestHeader = function (k, v) { try { if (this.__xcfH) this.__xcfH[k] = v; } catch (_) {} return origSet.apply(this, arguments); };
  XO.send = function () { try { capture(this.__xcfUrl, this.__xcfH); } catch (_) {} return origSend.apply(this, arguments); };

  function csrf() {
    const m = document.cookie.match(/(?:^|;\s*)ct0=([^;]+)/);
    return m ? decodeURIComponent(m[1]) : null;
  }

  function headers() {
    const token = csrf();
    const h = captured ? { ...captured } : {
      'authorization': WEB_BEARER,
      'x-twitter-active-user': 'yes',
      'x-twitter-auth-type': 'OAuth2Session'
    };
    if (token) h['x-csrf-token'] = token; // always use the live cookie value
    if (!h['x-csrf-token']) return null;
    return h;
  }

  // ---------- lookup queue (gentle on X's rate limit) ----------
  const MAX_CONCURRENT = 1;
  const GAP_MS = 1200;
  const LOOKUP_TIMEOUT_MS = 15_000;
  const HTTP_BAD_REQUEST = 400;
  const HTTP_UNAUTHORIZED = 401;
  const HTTP_FORBIDDEN = 403;
  const HTTP_NOT_FOUND = 404;
  const HTTP_TOO_MANY_REQUESTS = 429;
  const RATE_LIMIT_FALLBACK_MS = 5 * 60_000;
  const MAX_PUMP_WAIT_MS = 60_000;
  const MAX_QUEUED = 25;
  // Rechecks of expired accounts only run while X reports more than this many
  // checks left, so new accounts on screen always have allowance to spare.
  const REFRESH_RESERVE = 10;
  const REFRESH_PRIORITY = 'refresh'; // matches LOOKUP_PRIORITY.REFRESH in content.js
  let active = 0, lastStart = 0, rateLimitedUntil = 0;
  let quotaLeft = null, quotaResetAt = 0; // from X's x-rate-limit-* headers
  // Two queues: accounts never checked before, and rechecks of expired ones.
  //   queue        ──┐
  //                  ├─> pump: new first; rechecks only when the queue is empty
  //   refreshQueue ──┘         and the allowance is above REFRESH_RESERVE
  const queue = [], refreshQueue = [];
  const pending = new Map();

  function spareQuota() {
    return quotaLeft === null || Date.now() >= quotaResetAt || quotaLeft > REFRESH_RESERVE;
  }

  function pump() {
    while (active < MAX_CONCURRENT && (queue.length || refreshQueue.length)) {
      if (Date.now() < rateLimitedUntil) { setTimeout(pump, Math.min(rateLimitedUntil - Date.now() + 50, MAX_PUMP_WAIT_MS)); return; }
      const wait = lastStart + GAP_MS - Date.now();
      if (wait > 0) { setTimeout(pump, wait); return; }
      // Newest first (what you are looking at now). Drop old backlog so the
      // 50-per-15-minutes allowance isn't spent on posts you scrolled past.
      while (queue.length > MAX_QUEUED) queue.shift()(true);
      while (refreshQueue.length > MAX_QUEUED) refreshQueue.shift()(true);
      let job = queue.pop();
      if (!job) {
        if (!spareQuota()) { setTimeout(pump, Math.min(quotaResetAt - Date.now() + 50, MAX_PUMP_WAIT_MS)); return; }
        job = refreshQueue.pop();
      }
      active++; lastStart = Date.now();
      job().finally(() => { active--; pump(); });
    }
  }

  async function fetchAccount(handle, key) {
    // Abort the request and response read so one stalled check cannot hold the queue.
    const signal = AbortSignal.timeout(LOOKUP_TIMEOUT_MS);
    try {
      const h = headers();
      if (!h) return { error: 'auth' };
      let lastResult = { error: 'network' };
      for (let attempt = 0; attempt < ENDPOINTS.length; attempt++) {
        const idx = (endpointIdx + attempt) % ENDPOINTS.length;
        const ep = ENDPOINTS[idx];
        const varObj = ep.relayLoggedIn
          ? { screenName: handle, __relay_internal__pv__xclientsfeaturesappviewerisloggedinrelayprovider: true }
          : { screenName: handle };
        const vars = encodeURIComponent(JSON.stringify(varObj));
        let r;
        try {
          r = await origFetch.call(window, `${ep.base}/${ep.queryId}/AboutAccountQuery?variables=${vars}`, {
            method: 'GET', credentials: 'include', headers: { ...h, 'accept-language': 'en-US,en;q=0.9' }, signal
          });
        } catch (err) {
          if (signal.aborted) return { error: 'request-timeout' };
          lastResult = { error: 'network' };
          continue;
        }
        const { status } = r;
        const resetAt = Number(r.headers.get('x-rate-limit-reset')) * 1000;
        if (status === HTTP_TOO_MANY_REQUESTS) {
          rateLimitedUntil = resetAt > Date.now() ? resetAt : Date.now() + RATE_LIMIT_FALLBACK_MS;
          quotaLeft = 0; quotaResetAt = rateLimitedUntil;
          return { error: 'ratelimit', status, until: rateLimitedUntil };
        }
        // Pause when X reports one check left to avoid using its full quota.
        const remaining = r.headers.get('x-rate-limit-remaining');
        if (remaining !== null && resetAt > Date.now()) { quotaLeft = Number(remaining); quotaResetAt = resetAt; }
        if (remaining !== null && Number(remaining) <= 1 && resetAt > Date.now()) rateLimitedUntil = resetAt;
        if (status === HTTP_UNAUTHORIZED || status === HTTP_FORBIDDEN) {
          captured = null;
          return { error: 'auth', status };
        }
        if (status === HTTP_NOT_FOUND || status === HTTP_BAD_REQUEST) {
          lastResult = { error: status === HTTP_NOT_FOUND ? 'notfound' : 'network', status };
          continue;
        }
        if (!r.ok) return { error: 'network', status };
        const data = await r.json();
        const byName = data && data.data && data.data.user_result_by_screen_name;
        if (!byName && Array.isArray(data && data.errors) && data.errors.length) {
          lastResult = { error: 'network', status };
          continue;
        }
        endpointIdx = idx;
        const user = byName && byName.result;
        if (!user) return { error: 'notfound', status };
        const sn = (user.core && user.core.screen_name) || handle;
        if (sn.toLowerCase() !== key) return { error: 'mismatch', status };
        const about = user.about_profile || {};
        return {
          ok: true,
          status,
          handle: sn,
          name: (user.core && user.core.name) || '',
          loc: about.account_based_in || '',
          via: about.source || ''
        };
      }
      return lastResult;
    } catch (_) {
      return { error: signal.aborted ? 'request-timeout' : 'network' };
    }
  }

  function lookup(handle, refresh = false) {
    const key = handle.toLowerCase();
    if (pending.has(key)) return pending.get(key);
    const queuedAt = performance.now();
    const p = new Promise(resolve => {
      (refresh ? refreshQueue : queue).push(async (skipped) => {
        const startedAt = performance.now();
        const result = skipped ? { error: 'skipped' } : await fetchAccount(handle, key);
        console.debug('[Country Filter for X] Account check', {
          result: result.error || 'ok',
          refresh,
          httpStatus: result.status,
          hasAccountLocation: result.ok ? Boolean(result.loc) : undefined,
          queueMs: Math.round(startedAt - queuedAt),
          requestMs: Math.round(performance.now() - startedAt),
          pauseMs: Math.max(0, rateLimitedUntil - Date.now())
        });
        resolve(result);
      });
      pump();
    }).finally(() => pending.delete(key));
    pending.set(key, p);
    return p;
  }

  async function block(handle) {
    const h = headers();
    if (!h) return { error: 'auth' };
    const urls = ['/i/api/1.1/blocks/create.json', `${API_HOST}/1.1/blocks/create.json`];
    let lastStatus = null;
    for (const url of urls) {
      try {
        const r = await origFetch.call(window, url, {
          method: 'POST', credentials: 'include',
          headers: { ...h, 'content-type': 'application/x-www-form-urlencoded' },
          body: 'screen_name=' + encodeURIComponent(handle)
        });
        if (r.status === HTTP_TOO_MANY_REQUESTS) return { error: 'ratelimit' };
        if (r.status === HTTP_NOT_FOUND) { lastStatus = r.status; continue; }
        if (!r.ok) return { error: 'http ' + r.status };
        return { ok: true };
      } catch (_) {
        lastStatus = null;
      }
    }
    return { error: lastStatus ? 'http ' + lastStatus : 'network' };
  }

  window.addEventListener('xcf-req', async ev => {
    let req;
    try { req = JSON.parse(ev.detail); } catch (_) { return; }
    let res;
    if (req.type === 'lookup') res = await lookup(req.handle, req.priority === REFRESH_PRIORITY);
    else if (req.type === 'block') res = await block(req.handle);
    else return;
    window.dispatchEvent(new CustomEvent('xcf-res', { detail: JSON.stringify({ id: req.id, res }) }));
  });
})();
