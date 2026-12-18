/* ==========================================================================
   app.js — bootstrap
   Opens on the sign-in screen; after sign-in it builds the data, renders the
   shell, registers routes and starts the router on the dashboard.
   ========================================================================== */
window.App = window.App || {};

(function (App) {
  'use strict';

  let booted = false;

  function boot() {
    if (booted) return;
    booted = true;
    document.body.classList.remove('is-login');
    App.store.init();
    App.shell.render();

    const P = App.pages;
    App.router.add('/dashboard', P.dashboard);
    App.router.add('/shipments', P.shipments);
    App.router.add('/shipments/:id', P.shipmentDetail);
    App.router.add('/documents', P.documents);
    App.router.add('/documents/:id', P.shipmentDocuments);
    App.router.add('/alerts', P.alerts);
    App.router.add('/alerts/:id', P.alertDetail);
    App.router.add('/reports', P.reports);
    App.router.start();
  }

  function start() {
    if (App.auth.isSignedIn()) {
      if (/^#\/login/.test(location.hash)) history.replaceState(null, '', '#/dashboard');
      boot();
      return;
    }
    history.replaceState(null, '', '#/login');
    App.login.mount(document.getElementById('app'), () => {
      history.replaceState(null, '', '#/dashboard');
      boot();
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})(window.App);
