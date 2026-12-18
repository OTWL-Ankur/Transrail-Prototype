/* ==========================================================================
   router.js — hash-based client-side routing (no page reloads)
   Routes look like  #/shipments?status=Delayed  or  #/shipments/EXP-2026-012
   ========================================================================== */
window.App = window.App || {};

(function (App) {
  'use strict';

  const U = App.utils;
  const routes = [];
  let current = null;
  let currentPage = null;
  let depth = 0;

  function compile(pattern) {
    const keys = [];
    const re = new RegExp('^' + pattern.replace(/\//g, '\\/').replace(/:(\w+)/g, (_, k) => { keys.push(k); return '([^\\/]+)'; }) + '\\/?$');
    return { re, keys };
  }

  function parseHash() {
    const raw = (location.hash || '').replace(/^#/, '') || '/dashboard';
    const qi = raw.indexOf('?');
    const path = qi >= 0 ? raw.slice(0, qi) : raw;
    const query = U.parseQuery(qi >= 0 ? raw.slice(qi + 1) : '');
    return { path: path || '/dashboard', query, raw };
  }

  function resolve() {
    const { path, query, raw } = parseHash();
    for (const r of routes) {
      const m = r.re.exec(path);
      if (m) {
        const params = {};
        r.keys.forEach((k, i) => { params[k] = decodeURIComponent(m[i + 1]); });
        return { route: r, params, query, path, raw };
      }
    }
    return null;
  }

  function render() {
    const match = resolve();
    if (!match) { router.go('/dashboard', null, true); return; }
    const view = document.getElementById('view');
    if (currentPage && typeof currentPage.destroy === 'function') {
      try { currentPage.destroy(); } catch (e) { console.error(e); }
    }
    App.ui && App.ui.closeAllPopovers && App.ui.closeAllPopovers();
    current = match;
    currentPage = match.route.page;
    view.innerHTML = '';
    view.scrollTop = 0;
    const page = document.createElement('div');
    page.className = 'page';
    view.appendChild(page);
    try {
      currentPage.render(page, { params: match.params, query: match.query, path: match.path });
    } catch (e) {
      console.error(e);
      page.innerHTML = App.ui.emptyState({ icon: 'alert', title: 'Something went wrong', text: 'This view could not be displayed. Please go back and try again.' });
    }
    if (App.shell) App.shell.onRoute(match);
  }

  const router = {
    /** Register a page module for a path pattern. */
    add(pattern, page) {
      const { re, keys } = compile(pattern);
      routes.push({ pattern, re, keys, page });
    },
    start() {
      window.addEventListener('hashchange', () => { depth++; render(); });
      if (!location.hash) history.replaceState(null, '', '#/dashboard');
      render();
    },
    /** Navigate to a path with an optional query object. */
    go(path, query, replace) {
      const hash = '#' + path + U.buildQuery(query || {});
      if (replace) { history.replaceState(null, '', hash); render(); return; }
      if (location.hash === hash) { render(); return; }
      location.hash = hash;
    },
    /** Update the query of the current route without re-rendering. */
    setQuery(query) {
      if (!current) return;
      const hash = '#' + current.path + U.buildQuery(query || {});
      history.replaceState(null, '', hash);
      current.query = Object.assign({}, query);
    },
    back(fallback) {
      if (depth > 0) { depth -= 2; history.back(); }
      else router.go(fallback || '/dashboard');
    },
    refresh() { render(); },
    get current() { return current; },
  };

  App.router = router;
})(window.App);
