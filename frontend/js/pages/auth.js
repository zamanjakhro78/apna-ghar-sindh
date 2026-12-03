(function () {
  'use strict';

  let googleReady = false;

  function redirectAfterAuth(user) {
    const next = qs('next');
    if (next && /^[\w.\-]+\.html(\?.*)?$/.test(next)) {
      window.location.href = next;
      return;
    }
    if (user.role === 'admin') window.location.href = 'admin.html';
    else if (user.role === 'agent') window.location.href = 'agent-panel.html';
    else window.location.href = 'dashboard.html';
  }

  function loadGoogleScript() {
    return new Promise((resolve, reject) => {
      if (window.google && window.google.accounts) {
        resolve();
        return;
      }
      const s = document.createElement('script');
      s.src = 'https://accounts.google.com/gsi/client';
      s.async = true;
      s.defer = true;
      s.onload = resolve;
      s.onerror = reject;
      document.head.appendChild(s);
    });
  }

  async function initGoogleButton() {
    const wraps = document.querySelectorAll('#googleBtnWrap');
    const containers = document.querySelectorAll('#googleBtnContainer');
    if (!wraps.length) return;

    try {
      const res = await api.get('/auth/google-client-id');
      const clientId = res.data && res.data.clientId;
      if (!clientId) return;

      await loadGoogleScript();
      googleReady = true;

      window.google.accounts.id.initialize({
        client_id: clientId,
        callback: handleGoogleCredential,
      });

      wraps.forEach((w) => {
        w.style.display = 'block';
      });
      containers.forEach((c) => {
        window.google.accounts.id.renderButton(c, {
          theme: 'outline',
          size: 'large',
          width: 320,
          text: 'continue_with',
        });
      });
    } catch (err) {}
  }

  async function handleGoogleCredential(response) {
    try {
      const res = await api.post('/auth/google', { credential: response.credential });
      saveSession(res.data.token, res.data.user);
      showToast('Welcome!');
      redirectAfterAuth(res.data.user);
    } catch (err) {
      showToast(err.message, true);
    }
  }

  function initLogin() {
    const form = document.getElementById('loginForm');
    if (!form) return;

    const errBox = document.getElementById('loginError');
    const btn = document.getElementById('loginSubmit');

    form.addEventListener('submit', async function (e) {
      e.preventDefault();
      errBox.style.display = 'none';

      const email = document.getElementById('email').value.trim();
      const password = document.getElementById('password').value;

      if (!email || !password) {
        errBox.textContent = 'Email and password are both required.';
        errBox.style.display = 'block';
        return;
      }

      btn.disabled = true;
      btn.textContent = 'Logging in…';
      try {
        const res = await api.post('/auth/login', { email, password });
        saveSession(res.data.token, res.data.user);
        showToast('Welcome back!');
        redirectAfterAuth(res.data.user);
      } catch (err) {
        errBox.textContent = err.message;
        errBox.style.display = 'block';
      } finally {
        btn.disabled = false;
        btn.textContent = 'Login';
      }
    });
  }

  const ROLE_HINTS = {
    user: 'Buyers can browse, save favourites and send inquiries.',
    agent: 'Agent accounts can list properties and are reviewed by an admin.',
  };

  function initRegister() {
    const form = document.getElementById('registerForm');
    if (!form) return;

    const otpForm = document.getElementById('otpForm');
    const errBox = document.getElementById('registerError');
    const otpErr = document.getElementById('otpError');
    const btn = document.getElementById('registerSubmit');
    const otpBtn = document.getElementById('otpSubmit');
    const resendBtn = document.getElementById('otpResend');
    let role = 'user';
    let payload = null;
    let timer = null;

    const preset = qs('role');
    function setRole(r) {
      role = r;
      form
        .querySelectorAll('.role-btn')
        .forEach((x) => x.classList.toggle('is-active', x.dataset.role === r));
      const hint = document.getElementById('roleHint');
      if (hint) hint.textContent = ROLE_HINTS[r] || '';
      const extra = document.getElementById('agentFields');
      if (extra) extra.style.display = r === 'agent' ? 'flex' : 'none';
    }

    // Cities for the agent "city you work in" dropdown
    const citySel = document.getElementById('agent_city');
    if (citySel) {
      api
        .get('/cities')
        .then((res) => {
          citySel.innerHTML =
            '<option value="">Select a city</option>' +
            (res.data || [])
              .map((c) => `<option value="${c.id}">${escapeHtml(c.name)}</option>`)
              .join('');
        })
        .catch(() => {});
    }
    form
      .querySelectorAll('.role-btn')
      .forEach((b) => b.addEventListener('click', () => setRole(b.dataset.role)));
    if (['agent'].includes(preset)) setRole(preset);

    function showErr(box, msg) {
      box.textContent = msg;
      box.style.display = 'block';
    }

    function startCooldown(sec) {
      clearInterval(timer);
      let left = sec;
      resendBtn.disabled = true;
      const tick = () => {
        resendBtn.textContent = left > 0 ? `Resend code (${left}s)` : 'Resend code';
        if (left <= 0) {
          clearInterval(timer);
          resendBtn.disabled = false;
        }
        left--;
      };
      tick();
      timer = setInterval(tick, 1000);
    }

    async function requestOtp() {
      const res = await api.post('/auth/send-otp', {
        email: payload.email,
        full_name: payload.full_name,
      });
      startCooldown((res.data && res.data.resend_in) || 60);
    }

    form.addEventListener('submit', async function (e) {
      e.preventDefault();
      errBox.style.display = 'none';

      payload = {
        full_name: document.getElementById('full_name').value.trim(),
        email: document.getElementById('email').value.trim(),
        phone: document.getElementById('phone').value.trim(),
        whatsapp: document.getElementById('whatsapp').value.trim(),
        password: document.getElementById('password').value,
        role,
      };
      if (role === 'agent') {
        payload.agency_name = (document.getElementById('agency_name') || {}).value
          ? document.getElementById('agency_name').value.trim()
          : '';
        payload.city_id = Number((document.getElementById('agent_city') || {}).value) || null;
      }
      const confirm = document.getElementById('confirm').value;

      if (!payload.full_name || !payload.email || !payload.password)
        return showErr(errBox, 'Name, email and password are required.');
      if (payload.password.length < 6)
        return showErr(errBox, 'Password must be at least 6 characters.');
      if (payload.password !== confirm) return showErr(errBox, "The two passwords don't match.");
      if (role === 'agent' && !payload.city_id)
        return showErr(errBox, 'Please select the city you work in.');
      if (!document.getElementById('agree').checked)
        return showErr(errBox, 'Please accept the terms to continue.');

      btn.disabled = true;
      btn.textContent = 'Sending code…';
      try {
        await requestOtp();
        document.getElementById('otpEmail').textContent = payload.email;
        document.querySelector('#registerFormWrap h1').textContent = 'Verify your email';
        form.style.display = 'none';
        const gw = document.getElementById('googleBtnWrap');
        if (gw) gw.style.display = 'none';
        otpForm.style.display = 'flex';
        document.getElementById('otp').focus();
      } catch (err) {
        showErr(errBox, err.message);
      } finally {
        btn.disabled = false;
        btn.textContent = 'Send Verification Code';
      }
    });

    otpForm.addEventListener('submit', async function (e) {
      e.preventDefault();
      otpErr.style.display = 'none';
      const otp = document.getElementById('otp').value.trim();
      if (!/^\d{6}$/.test(otp)) return showErr(otpErr, 'Enter the 6-digit code from your email.');

      otpBtn.disabled = true;
      otpBtn.textContent = 'Verifying…';
      try {
        const res = await api.post('/auth/register', { ...payload, otp });
        saveSession(res.data.token, res.data.user);
        showToast('Account created!');
        redirectAfterAuth(res.data.user);
      } catch (err) {
        showErr(otpErr, err.message);
      } finally {
        otpBtn.disabled = false;
        otpBtn.textContent = 'Verify & Create Account';
      }
    });

    resendBtn.addEventListener('click', async () => {
      otpErr.style.display = 'none';
      resendBtn.disabled = true;
      try {
        await requestOtp();
        showToast('A new code was sent');
      } catch (err) {
        showErr(otpErr, err.message);
        resendBtn.disabled = false;
      }
    });

    document.getElementById('otpBack').addEventListener('click', () => {
      clearInterval(timer);
      otpForm.style.display = 'none';
      form.style.display = 'flex';
      document.querySelector('#registerFormWrap h1').textContent = 'Create Account';
      const gw = document.getElementById('googleBtnWrap');
      if (gw && googleReady) gw.style.display = 'block';
    });
  }

  document.addEventListener('DOMContentLoaded', function () {
    if (isLoggedIn() && getCurrentUser()) {
      redirectAfterAuth(getCurrentUser());
      return;
    }
    initLogin();
    initRegister();
    initGoogleButton();
  });
})();
