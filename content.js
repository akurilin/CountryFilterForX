// Watches the X timeline and replies, looks up where each author's account is based,
// and hides or blurs posts from the countries / regions you ticked.
(() => {
  const R = window.XCF_REGIONS;
  const DAY_MS = 86_400_000;
  // Where an account is based rarely changes, so known locations are kept for a
  // long time. Handles can be renamed and reused, so entries still expire.
  const KNOWN_LOCATION_MAX_AGE_MS = 180 * DAY_MS;
  // X may add a location later, so "no location" answers are rechecked sooner.
  const NO_LOCATION_MAX_AGE_MS = 7 * DAY_MS;
  // A failed recheck waits this long before the next try; the old entry stays in use.
  const REFRESH_RETRY_MS = 10 * 60_000;
  // Rechecks wait behind new accounts and X's allowance (15-minute windows), so
  // give them longer than a normal check before giving up on the reply.
  const REFRESH_BRIDGE_TIMEOUT_MS = 20 * 60_000;
  const LOOKUP_PRIORITY = { NEW: 'new', REFRESH: 'refresh' };
  const CACHE_MAX = 25000;
  const BRIDGE_TIMEOUT_MS = 120_000;
  const SKIPPED_RETRY_MS = 1_000;
  const RATE_LIMIT_FALLBACK_MS = 5 * 60_000;
  const LOOKUP_RETRY_MS = 2 * 60_000;
  const NOT_FOUND_RETRY_MS = 60 * 60_000;
  const SPINNER_SPOKES = 8;
  const AUTHOR_HEADER = '[data-testid="User-Name"]';
  const QUOTED_POST = '[data-slot="embedded-tweet-frame"], .embedded-tweet';
  const PROFILE_PATH = /^\/([A-Za-z0-9_]{1,15})$/;
  const RESERVED_PATHS = new Set([
    'home', 'explore', 'notifications', 'messages', 'search', 'settings',
    'compose', 'login', 'logout', 'signup', 'tos', 'privacy', 'i', 'jobs', 'lists', 'bookmarks'
  ]);
  const LOOKUP_STATUS = {
    PENDING: { text: '', label: 'Checking account location' },
    WAITING: { text: 'Waiting to retry', label: 'Waiting to retry the location check' },
    FAILED: { text: '!', label: 'Location check failed. The extension will retry.' },
    UNAVAILABLE: { text: '?', label: 'X did not provide an account location' }
  };

  let settings = {
    enabled: true,
    mode: 'hide',        // 'hide' | 'blur'
    selected: [],        // region names, countries or exact labels
    useVia: true,        // also match on "Connected via"
    showTags: true,      // location and check status next to names
    allow: []            // handles that are never hidden
  };
  let cache = {};        // handle(lower) -> { h, n, l, v, t, b }
  const pendingLookups = new Map(); // handle -> posts using the current request
  const lookupRetries = new Map(); // handle -> retry time and status
  const refreshing = new Set(); // handles with a background recheck in flight
  const refreshRetryAt = new Map(); // handle -> earliest next recheck after a failure
  let dirty = false;
  let myHandle = null;

  // ---------- page bridge ----------
  let reqId = 0;
  const waiting = new Map();
  window.addEventListener('xcf-res', ev => {
    try {
      const { id, res } = JSON.parse(ev.detail);
      const cb = waiting.get(id);
      if (cb) { waiting.delete(id); cb(res); }
    } catch (_) {}
  });
  function ask(type, handle, { priority = LOOKUP_PRIORITY.NEW, timeoutMs = BRIDGE_TIMEOUT_MS } = {}) {
    return new Promise(resolve => {
      const id = ++reqId;
      const timer = setTimeout(() => {
        waiting.delete(id);
        if (type === 'lookup') {
          console.debug('[Country Filter for X] No reply to account check', { waitMs: timeoutMs, priority });
        }
        resolve({ error: 'timeout' });
      }, timeoutMs);
      waiting.set(id, res => {
        clearTimeout(timer);
        resolve(res);
      });
      window.dispatchEvent(new CustomEvent('xcf-req', { detail: JSON.stringify({ id, type, handle, priority }) }));
    });
  }

  // ---------- storage ----------
  function isStale(entry) {
    const maxAge = entry.l ? KNOWN_LOCATION_MAX_AGE_MS : NO_LOCATION_MAX_AGE_MS;
    return Date.now() - (entry.t || 0) >= maxAge;
  }

  function storeAccount(key, res) {
    const old = cache[key] || {};
    cache[key] = { h: res.handle, n: res.name, l: res.loc, v: res.via, t: Date.now(), b: old.b || 0 };
    saveSoon();
  }

  function saveSoon() {
    if (dirty) return;
    dirty = true;
    setTimeout(() => {
      dirty = false;
      const keys = Object.keys(cache);
      if (keys.length > CACHE_MAX) {
        keys.sort((a, b) => (cache[a].t || 0) - (cache[b].t || 0));
        for (const k of keys.slice(0, keys.length - CACHE_MAX)) delete cache[k];
      }
      chrome.storage.local.set({ acc: cache }).catch(() => {});
    }, 3000);
  }

  // Filtered-post counts per location. Increments are batched and merged into
  // storage so several X tabs don't overwrite each other.
  let pendingCounts = {};
  let statsTimer = null;
  function bumpHidden(loc) {
    pendingCounts[loc] = (pendingCounts[loc] || 0) + 1;
    if (statsTimer) return;
    statsTimer = setTimeout(async () => {
      statsTimer = null;
      const add = pendingCounts; pendingCounts = {};
      const day = new Date().toISOString().slice(0, 10);
      try {
        const d = await chrome.storage.local.get('stats');
        let st = d.stats || {};
        if (st.day !== day) st = { ...st, day, hidden: 0, today: {} };
        st.today = st.today || {}; st.total = st.total || {};
        for (const [k, n] of Object.entries(add)) {
          st.today[k] = (st.today[k] || 0) + n;
          st.total[k] = (st.total[k] || 0) + n;
          st.hidden = (st.hidden || 0) + n;
          st.totalHidden = (st.totalHidden || 0) + n;
        }
        if (!st.since) st.since = Date.now();
        await chrome.storage.local.set({ stats: st });
      } catch (_) {}
    }, 2000);
  }

  // ---------- matching ----------
  function verdict(entry) {
    if (!entry || !settings.enabled || !settings.selected.length) return null;
    const allow = settings.allow.map(a => a.toLowerCase().replace(/^@/, ''));
    if (allow.includes(entry.h.toLowerCase())) return null;
    if (myHandle && entry.h.toLowerCase() === myHandle) return null;
    let hit = R.matchesAny(entry.l, settings.selected);
    if (hit) return entry.l;
    if (settings.useVia) {
      const place = R.viaPlace(entry.v);
      if (place && R.matchesAny(place, settings.selected)) return place + ' (via app store)';
    }
    return null;
  }

  // ---------- DOM ----------
  function isQuotedArticle(article) {
    return Boolean(article.parentElement?.closest('article') || article.closest(QUOTED_POST));
  }

  function owns(article, el) {
    return Boolean(el) && el.closest('article') === article && !el.closest(QUOTED_POST);
  }

  function tweetArticles(root = document) {
    if (!root.querySelectorAll) return [];
    const legacy = root.querySelectorAll('article[data-testid="tweet"]');
    if (legacy.length) return legacy;
    const out = [];
    for (const art of root.querySelectorAll('article')) {
      if (!isQuotedArticle(art)) out.push(art);
    }
    return out;
  }

  function profileHandleFromLink(link) {
    const m = link?.getAttribute('href')?.match(PROFILE_PATH);
    if (!m) return null;
    return RESERVED_PATHS.has(m[1].toLowerCase()) ? null : m[1];
  }

  function authorLink(header) {
    const links = Array.from(header.querySelectorAll('a[href^="/"]'))
      .filter(link => Boolean(profileHandleFromLink(link)));
    // Prefer the display-name link over the avatar link (which wraps an <img>).
    return links.find(link => !link.querySelector('img')) || links[0] || null;
  }

  function authorHeader(article) {
    const legacy = article.querySelector(AUTHOR_HEADER);
    if (legacy && owns(article, legacy)) return legacy;
    // x-web feed posts and replies wrap author + timestamp in .x-middot-group.
    for (const group of article.querySelectorAll('.x-middot-group')) {
      if (owns(article, group) && authorLink(group)) return group;
    }
    // x-web focal/opened posts use a stacked header with display name + @handle links.
    for (const link of article.querySelectorAll('a[href^="/"]')) {
      if (!owns(article, link)) continue;
      const handle = profileHandleFromLink(link);
      if (!handle) continue;
      if (link.textContent.trim().toLowerCase() !== '@' + handle.toLowerCase()) continue;
      const container = link.parentElement?.parentElement;
      if (!container || !owns(article, container)) continue;
      const sameHref = Array.from(container.querySelectorAll('a[href^="/"]'))
        .filter(a => a.getAttribute('href')?.toLowerCase() === '/' + handle.toLowerCase());
      if (sameHref.length >= 2) return container;
    }
    return null;
  }

  function authorHandle(article) {
    const header = authorHeader(article);
    const link = header && authorLink(header);
    return profileHandleFromLink(link);
  }

  function findMyHandle() {
    const direct = document.querySelector('[data-testid="AppTabBar_Profile_Link"], a[aria-label="Profile"][href^="/"]');
    const directHandle = profileHandleFromLink(direct);
    if (directHandle) { myHandle = directHandle.toLowerCase(); return; }
    for (const link of document.querySelectorAll('a[href^="/"]')) {
      if (link.closest('article')) continue;
      if (link.textContent.trim() === 'Profile') {
        const handle = profileHandleFromLink(link);
        if (handle) { myHandle = handle.toLowerCase(); return; }
      }
    }
  }

  function isOpenedPost(article) {
    if (!/\/status\//.test(location.pathname)) return false;
    if (article.getAttribute('tabindex') === '-1') return true;
    const parent = article.parentElement;
    return Boolean(parent && parent.getAttribute('tabindex') === '-1' && parent.getAttribute('role') !== 'link');
  }

  function feedCell(article) {
    const legacy = article.closest('[data-testid="cellInnerDiv"]');
    if (legacy) return legacy;
    const parent = article.parentElement;
    if (parent && parent.matches('[role="link"][data-navigation-stop], [role="link"][data-href]')) return parent;
    return null;
  }

  function tagRow(article, header) {
    if (!isOpenedPost(article) && getComputedStyle(header).flexDirection !== 'column') return header;
    // In a stacked header, the first non-avatar profile link holds the display name.
    const name = authorLink(header);
    if (!name) return header;
    return name.parentElement === header ? name : name.parentElement;
  }

  function clear(article) {
    const cell = feedCell(article);
    if (cell && cell.dataset.xcfHidden) { cell.style.display = ''; delete cell.dataset.xcfHidden; }
    if (article.dataset.xcfHidden) { article.style.display = ''; delete article.dataset.xcfHidden; }
    article.classList.remove('xcf-blurred');
    article.querySelectorAll(':scope > .xcf-cover').forEach(n => n.remove());
    article.querySelectorAll('.xcf-tag').forEach(n => { if (owns(article, n)) n.remove(); });
  }

  // "🇯🇵 Japan", "🇯🇵 Japan · via 🇺🇸 United States", or "Africa" (regions have no flag).
  function withFlag(place) {
    const flag = R.flagFor(place);
    return flag ? flag + ' ' + place : place;
  }

  function tagText(entry) {
    const parts = [];
    if (entry.l) parts.push(withFlag(entry.l));
    const place = R.viaPlace(entry.v);
    if (place && R.norm(place) !== R.norm(entry.l)) parts.push('via ' + withFlag(place));
    return parts.join(' · ');
  }

  function addTag(article, text, title, { status, highlight = false } = {}) {
    if (!settings.showTags) return;
    const header = authorHeader(article);
    if (!header) return;
    const row = tagRow(article, header);
    const previous = header.querySelector('.xcf-tag');
    // Keep the tag in place when a viewport retry reports the same status.
    if (previous?.parentElement === row && previous.title === title && previous.textContent === text) return;
    const tag = document.createElement('span');
    tag.className = 'xcf-tag';
    if (row !== header) tag.classList.add('xcf-tag-by-name');
    if (highlight) tag.classList.add('xcf-tag-filtered');
    tag.textContent = text;
    tag.title = title;
    if (status && status !== LOOKUP_STATUS.WAITING) {
      tag.classList.add('xcf-tag-status');
      if (status === LOOKUP_STATUS.PENDING) {
        // Draw the sunflower with fixed spokes so it stays still in the feed.
        tag.classList.add('xcf-tag-pending');
        for (let i = 0; i < SPINNER_SPOKES; i++) tag.appendChild(document.createElement('span'));
      }
      tag.setAttribute('role', 'img');
      tag.setAttribute('aria-label', title);
    }
    if (previous?.parentElement === row) previous.replaceWith(tag);
    else {
      previous?.remove();
      row.appendChild(tag);
    }
  }

  function showLookupStatus(article, status) {
    if (settings.enabled) addTag(article, status.text, status.label, { status });
  }

  function apply(article) {
    const handle = article.dataset.xcfH;
    if (!handle) return;
    const key = handle.toLowerCase();
    const entry = cache[key];
    clear(article);
    if (!settings.enabled) return;
    if (!entry) {
      const status = pendingLookups.get(key)?.has(article) ? LOOKUP_STATUS.PENDING : lookupRetries.get(key)?.status;
      if (status && article.__xcfWatched) showLookupStatus(article, status);
      return;
    }
    const why = verdict(entry);
    const opened = isOpenedPost(article);
    // Mark the filter match on the tag so the opened post stays readable.
    const highlight = opened && Boolean(why);
    const text = tagText(entry);
    if (text) {
      const title = 'Account based in: ' + (entry.l || 'unknown')
        + (entry.v ? '\nConnected via: ' + entry.v : '')
        + (highlight ? '\nMatches your feed filter' : '');
      addTag(article, text, title, { highlight });
    } else showLookupStatus(article, LOOKUP_STATUS.UNAVAILABLE);
    if (!why || opened || article.dataset.xcfShown === handle) return;

    if (settings.mode === 'hide') {
      const cell = feedCell(article);
      if (cell) { cell.style.display = 'none'; cell.dataset.xcfHidden = '1'; }
      else { article.style.display = 'none'; article.dataset.xcfHidden = '1'; }
    } else {
      article.classList.add('xcf-blurred');
      const cover = document.createElement('div');
      cover.className = 'xcf-cover';
      const label = document.createElement('span');
      label.textContent = 'Blurred · ' + why;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = 'Show';
      btn.addEventListener('click', e => {
        e.preventDefault(); e.stopPropagation();
        article.dataset.xcfShown = handle;
        apply(article);
      });
      cover.append(label, btn);
      article.prepend(cover);
    }
    if (article.dataset.xcfCounted !== handle) { article.dataset.xcfCounted = handle; bumpHidden(why); }
  }

  async function checkAccount(article, handle) {
    const key = handle.toLowerCase();
    const retry = lookupRetries.get(key);
    if (retry && retry.at > Date.now()) {
      showLookupStatus(article, retry.status);
      return;
    }
    showLookupStatus(article, LOOKUP_STATUS.PENDING);
    const pending = pendingLookups.get(key);
    if (pending) {
      pending.add(article);
      return;
    }

    // Each attempt records the current posts so a successful retry updates them.
    const articles = new Set([article]);
    pendingLookups.set(key, articles);
    const res = await ask('lookup', handle);
    pendingLookups.delete(key);
    if (res?.ok) {
      storeAccount(key, res);
      lookupRetries.delete(key);
    } else if (res?.error === 'skipped') {
      lookupRetries.set(key, { at: Date.now() + SKIPPED_RETRY_MS, status: LOOKUP_STATUS.WAITING });
    } else if (res?.error === 'ratelimit') {
      const at = res.until || Date.now() + RATE_LIMIT_FALLBACK_MS;
      lookupRetries.set(key, { at, status: LOOKUP_STATUS.WAITING });
      chrome.storage.local.set({ rl: at }).catch(() => {});
    } else {
      const at = Date.now() + (res?.error === 'notfound' ? NOT_FOUND_RETRY_MS : LOOKUP_RETRY_MS);
      lookupRetries.set(key, { at, status: LOOKUP_STATUS.FAILED });
    }

    for (const art of articles) {
      if (!art.isConnected || art.dataset.xcfH?.toLowerCase() !== key) continue;
      if (res?.ok) finishArticle(art);
      else showLookupStatus(art, lookupRetries.get(key).status);
    }
  }

  // Rechecks an expired entry in the background. Posts keep using the old entry
  // meanwhile, so a filtered account doesn't reappear while lookups are paused.
  async function refreshAccount(handle) {
    const key = handle.toLowerCase();
    if (refreshing.has(key) || (refreshRetryAt.get(key) || 0) > Date.now()) return;
    refreshing.add(key);
    const res = await ask('lookup', handle, { priority: LOOKUP_PRIORITY.REFRESH, timeoutMs: REFRESH_BRIDGE_TIMEOUT_MS });
    refreshing.delete(key);
    if (!res?.ok) { refreshRetryAt.set(key, Date.now() + REFRESH_RETRY_MS); return; }
    refreshRetryAt.delete(key);
    storeAccount(key, res);
    // The location may have changed, so redo every post by this author.
    tweetArticles(document).forEach(art => {
      if (art.dataset.xcfH?.toLowerCase() === key) apply(art);
    });
  }

  function finishArticle(article) {
    viewport.unobserve(article);
    article.__xcfWatched = false;
    article.dataset.xcfDone = '1';
    apply(article);
  }

  // Look accounts up only when their post is on screen or about to be.
  const viewport = new IntersectionObserver(items => {
    if (!settings.enabled) return;
    for (const it of items) {
      if (!it.isIntersecting) continue;
      const art = it.target;
      const handle = art.dataset.xcfH;
      if (!handle) continue;
      const key = handle.toLowerCase();
      if (cache[key]) finishArticle(art);
      else checkAccount(art, handle);
    }
  }, { rootMargin: '400px 0px' });

  // Retry on-screen posts whose lookup was deferred (rate limit, skipped).
  setInterval(() => {
    tweetArticles(document).forEach(art => {
      if (art.__xcfWatched) { viewport.unobserve(art); viewport.observe(art); }
    });
  }, 20000);

  function scan(root) {
    if (!settings.enabled) return;
    const arts = tweetArticles(root);
    for (const art of arts) {
      const handle = authorHandle(art);
      if (!handle) continue;
      if (art.dataset.xcfH !== handle) {
        if (art.dataset.xcfH) { clear(art); delete art.dataset.xcfShown; }
        delete art.dataset.xcfDone;
        art.dataset.xcfH = handle;
      } else if (art.dataset.xcfDone === '1') continue;
      const key = handle.toLowerCase();
      const entry = cache[key];
      if (entry) {
        finishArticle(art);
        if (isStale(entry)) refreshAccount(handle);
      } else if (!art.__xcfWatched) { art.__xcfWatched = true; viewport.observe(art); }
    }
  }

  function reapplyAll() {
    tweetArticles(document).forEach(art => {
      if (!settings.enabled) { clear(art); return; }
      if (art.dataset.xcfH) apply(art);
    });
    scan(document);
  }

  let scheduled = false;
  const observer = new MutationObserver(() => {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(() => {
      scheduled = false;
      if (!myHandle) findMyHandle();
      scan(document);
    });
  });

  // ---------- messages from the account list page ----------
  chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
    if (msg && msg.type === 'xcf-block' && msg.handle) {
      ask('block', msg.handle).then(res => {
        if (res && res.ok) {
          const key = msg.handle.toLowerCase();
          if (cache[key]) { cache[key].b = Date.now(); saveSoon(); }
        }
        reply(res);
      });
      return true;
    }
  });

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    if (changes.settings) { settings = { ...settings, ...(changes.settings.newValue || {}) }; reapplyAll(); }
    if (changes.acc && changes.acc.newValue && !dirty) {
      // keep blocked marks written by the list page
      const incoming = changes.acc.newValue;
      for (const k of Object.keys(incoming)) if (cache[k] && incoming[k].b) cache[k].b = incoming[k].b;
    }
  });

  chrome.storage.local.get(['settings', 'acc']).then(data => {
    settings = { ...settings, ...(data.settings || {}) };
    cache = data.acc || {};
    observer.observe(document.documentElement, { childList: true, subtree: true });
    scan(document);
  });
})();
