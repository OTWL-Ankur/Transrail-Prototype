/* ==========================================================================
   pages/login.js — sign-in screen shown before the portal opens
   Brand panel (Transrail) on the left, sign-in form on the right.
   Any non-empty user ID and password signs in; the dashboard opens next.
   ========================================================================== */
window.App = window.App || {};

(function (App) {
  'use strict';

  const U = App.utils;
  const C = App.config;
  const esc = U.esc;
  const icon = (n, c) => App.icon(n, c);

  /** Decorative transmission line: three lattice towers with conductors. */
  function linesArt() {
    const tower = (x, h) => {
      const top = 200 - h;
      const a1 = top + 18; const a2 = top + 44;
      return `<path d="M${x - 24} 200 L${x - 5} ${top} L${x + 5} ${top} L${x + 24} 200" />
        <path d="M${x - 19} 178 L${x + 15} 150 M${x + 19} 178 L${x - 15} 150 M${x - 14} 150 L${x + 11} 118 M${x + 14} 150 L${x - 11} 118 M${x - 9} 118 L${x + 7} ${a2 + 6} M${x + 9} 118 L${x - 7} ${a2 + 6}" />
        <path d="M${x - 40} ${a1} H${x + 40} M${x - 31} ${a2} H${x + 31} M${x - 40} ${a1} L${x - 4} ${a1 - 10} M${x + 40} ${a1} L${x + 4} ${a1 - 10}" />`;
    };
    const span = (x1, x2, y, sag, cls) => `<path class="${cls || ''}" d="M${x1} ${y} Q${(x1 + x2) / 2} ${y + sag} ${x2} ${y}" />`;
    return `<svg class="login__art" viewBox="0 0 640 200" preserveAspectRatio="xMidYMax meet" aria-hidden="true" focusable="false">
      <g class="login__art-towers">${tower(110, 150)}${tower(330, 165)}${tower(550, 150)}</g>
      <g class="login__art-wires">
        ${span(-20, 70, 68, 16)}${span(150, 290, 68, 26)}${span(370, 510, 68, 26)}${span(590, 660, 68, 12)}
        ${span(-20, 79, 94, 14)}${span(141, 299, 94, 24)}${span(361, 519, 94, 24)}${span(581, 660, 94, 10)}
        ${span(150, 290, 53, 30, 'is-accent')}${span(370, 510, 53, 30, 'is-accent')}
      </g>
    </svg>`;
  }

  function mount(root, onSignedIn) {
    const b = C.brand;
    document.title = `Sign in · ${b.portalName}`;
    document.body.classList.add('is-login');
    root.innerHTML = `
      <div class="login">
        <section class="login__brand" aria-label="${esc(b.clientName)}">
          <div class="login__brand-inner">
            <img class="login__logo" src="${esc(b.logo)}" alt="${esc(b.clientShort)}">
            <div class="login__eyebrow">Export Logistics · Shipment Portal</div>
            <h1 class="login__title">Every export consignment, from plant to project site.</h1>
            <p class="login__lead">Track towers, conductors, poles and lighting shipments from Deoli, Butibori, Vadodara and Silvassa to project sites across Africa, Asia, the Middle East, Latin America and Europe.</p>
            <ul class="login__points">
              <li>${icon('ship', 'icon-sm')}<span>Live milestones for sea, air and road shipments</span></li>
              <li>${icon('file', 'icon-sm')}<span>Shipping documents and checklists in one place</span></li>
              <li>${icon('alert', 'icon-sm')}<span>Alerts on delays, customs holds and document gaps</span></li>
            </ul>
          </div>
          ${linesArt()}
          <div class="login__brand-foot">${esc(b.clientName)} · ${esc(b.clientOffice)}</div>
        </section>

        <section class="login__panel">
          <form class="login__card" id="login-form" novalidate>
            <div class="login__card-mark"><img src="${esc(b.mark)}" alt=""></div>
            <h2 class="login__card-title">Sign in</h2>
            <p class="login__card-sub">Use your ${esc(b.clientShort)} portal account to continue.</p>

            <div class="login__error hidden" id="login-error" role="alert"></div>

            <label class="login__label" for="login-user">User ID</label>
            <div class="login__field">
              ${icon('user', 'icon-sm')}
              <input id="login-user" name="user" type="text" autocomplete="username" spellcheck="false" value="${esc(b.user.id)}" required>
            </div>

            <div class="login__row">
              <label class="login__label" for="login-pass">Password</label>
              <button type="button" class="btn btn--link btn--sm" data-act="forgot" aria-expanded="false" aria-controls="login-forgot">Forgot password?</button>
            </div>
            <div class="login__field">
              ${icon('lock', 'icon-sm')}
              <input id="login-pass" name="pass" type="password" autocomplete="current-password" value="Transrail@2026" required>
              <button type="button" class="login__reveal" data-act="reveal" aria-label="Show password" aria-pressed="false">${icon('eye', 'icon-sm')}</button>
            </div>

            <div class="login__forgot hidden" id="login-forgot">
              <p>Password resets are handled by your ${esc(b.forwarderShort)} account manager. A reset link is sent to the e-mail address registered for this user ID.</p>
              <button type="button" class="btn btn--sm" data-act="request-reset">Send reset link</button>
            </div>

            <button type="submit" class="btn btn--primary login__submit" id="login-submit">
              <span class="login__submit-text">Sign in</span>${icon('arrowRight', 'icon-sm')}
            </button>

            <p class="login__secure">${icon('lock', 'icon-xs')}Access is restricted to authorised ${esc(b.clientShort)} users.</p>
          </form>
          <div class="login__foot">Operated by ${esc(b.forwarderName)} · © ${new Date().getFullYear()}</div>
        </section>
      </div>`;

    const form = root.querySelector('#login-form');
    const user = root.querySelector('#login-user');
    const pass = root.querySelector('#login-pass');
    const err = root.querySelector('#login-error');
    const submit = root.querySelector('#login-submit');
    const forgot = root.querySelector('#login-forgot');

    function showError(msg, field) {
      err.textContent = msg;
      err.classList.remove('hidden');
      [user, pass].forEach((f) => f.parentElement.classList.toggle('is-invalid', f === field));
      if (field) field.focus();
    }

    form.addEventListener('click', (e) => {
      const a = e.target.closest('[data-act]');
      if (!a) return;
      if (a.dataset.act === 'reveal') {
        const show = pass.type === 'password';
        pass.type = show ? 'text' : 'password';
        a.setAttribute('aria-pressed', String(show));
        a.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
        a.innerHTML = icon(show ? 'eyeOff' : 'eye', 'icon-sm');
      }
      if (a.dataset.act === 'forgot') {
        const open = forgot.classList.toggle('hidden') === false;
        a.setAttribute('aria-expanded', String(open));
      }
      if (a.dataset.act === 'request-reset') {
        const id = user.value.trim();
        if (!id) { showError('Enter your user ID to request a password reset.', user); return; }
        forgot.innerHTML = `<p class="login__ok">${icon('checkCircle', 'icon-sm')}<span>Reset link sent for <b>${esc(id)}</b>. Check your registered e-mail inbox.</span></p>`;
      }
    });

    [user, pass].forEach((f) => f.addEventListener('input', () => {
      f.parentElement.classList.remove('is-invalid');
      if (!err.classList.contains('hidden')) err.classList.add('hidden');
    }));

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const id = user.value.trim();
      if (!id) { showError('Enter your user ID.', user); return; }
      if (!pass.value) { showError('Enter your password.', pass); return; }
      submit.disabled = true;
      submit.classList.add('is-busy');
      submit.querySelector('.login__submit-text').textContent = 'Signing in…';
      setTimeout(() => {
        App.auth.signIn(id);
        document.body.classList.remove('is-login');
        onSignedIn();
      }, 450);
    });
  }

  App.login = { mount };
})(window.App);
