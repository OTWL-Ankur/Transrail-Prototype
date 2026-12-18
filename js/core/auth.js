/* ==========================================================================
   auth.js — portal session (browser session storage)
   The portal opens on the sign-in screen; a successful sign-in lasts for the
   browser tab session. Signing out clears it and returns to sign-in.
   ========================================================================== */
window.App = window.App || {};

(function (App) {
  'use strict';

  const C = App.config;
  const KEY = C.storage.session;
  let memory = null; // fallback when session storage is unavailable

  function read() {
    try {
      const raw = sessionStorage.getItem(KEY);
      return raw ? JSON.parse(raw) : memory;
    } catch (e) {
      return memory;
    }
  }

  App.auth = {
    isSignedIn() {
      const s = read();
      return !!(s && s.user);
    },
    userId() {
      const s = read();
      return (s && s.user) || C.brand.user.id;
    },
    signedInAt() {
      const s = read();
      return s && s.at ? new Date(s.at) : null;
    },
    signIn(userId) {
      memory = { user: userId, at: new Date().toISOString() };
      try { sessionStorage.setItem(KEY, JSON.stringify(memory)); } catch (e) { /* memory fallback */ }
    },
    signOut() {
      memory = null;
      try {
        sessionStorage.removeItem(KEY);
        sessionStorage.removeItem('trl-dash-filters');
      } catch (e) { /* ignore */ }
      history.replaceState(null, '', '#/login');
      location.reload();
    },
  };
})(window.App);
