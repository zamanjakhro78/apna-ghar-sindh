// Forgot password: step 1 sends a 6-digit code by email, step 2 sets a new password.
(function () {
  'use strict';

  document.addEventListener('DOMContentLoaded', function () {
    const emailForm = document.getElementById('fpEmailForm');
    const resetForm = document.getElementById('fpResetForm');
    const done = document.getElementById('fpDone');
    const intro = document.getElementById('fpIntro');
    const emailInput = document.getElementById('fpEmail');
    const emailErr = document.getElementById('fpEmailError');
    const resetErr = document.getElementById('fpResetError');
    const sendBtn = document.getElementById('fpSend');
    const resetBtn = document.getElementById('fpReset');
    const resendBtn = document.getElementById('fpResend');
    const sentBox = document.getElementById('fpSent');
    let email = '';
    let timer = null;

    // Pre-fill from ?email=... (e.g. coming from the login page)
    const fromUrl = new URLSearchParams(location.search).get('email');
    if (fromUrl) emailInput.value = fromUrl;

    function showErr(box, msg) {
      box.textContent = msg;
      box.style.display = 'block';
    }

    function startCooldown(sec) {
      clearInterval(timer);
      let left = sec;
      const tick = () => {
        resendBtn.disabled = left > 0;
        resendBtn.textContent = left > 0 ? `Resend code (${left}s)` : 'Resend code';
        resendBtn.style.opacity = left > 0 ? '.55' : '1';
        if (left <= 0) clearInterval(timer);
        left--;
      };
      tick();
      timer = setInterval(tick, 1000);
    }

    async function requestCode() {
      const res = await api.post('/auth/forgot-password', { email });
      sentBox.textContent = res.message || `A reset code has been sent to ${email}.`;
      startCooldown((res.data && res.data.resend_in) || 60);
    }

    emailForm.addEventListener('submit', async function (e) {
      e.preventDefault();
      emailErr.style.display = 'none';
      email = emailInput.value.trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
        return showErr(emailErr, 'Please enter a valid email address.');
      }
      sendBtn.disabled = true;
      sendBtn.textContent = 'Sending…';
      try {
        await requestCode();
        emailForm.style.display = 'none';
        resetForm.style.display = 'flex';
        intro.textContent = 'Check your inbox (and spam folder) for the code, then choose a new password.';
        document.getElementById('fpOtp').focus();
      } catch (err) {
        showErr(emailErr, err.message);
      } finally {
        sendBtn.disabled = false;
        sendBtn.textContent = 'Send Reset Code';
      }
    });

    resendBtn.addEventListener('click', async function () {
      resetErr.style.display = 'none';
      try {
        await requestCode();
        showToast('A new code has been sent');
      } catch (err) {
        showErr(resetErr, err.message);
      }
    });

    document.getElementById('fpChange').addEventListener('click', function () {
      clearInterval(timer);
      resetForm.reset();
      resetErr.style.display = 'none';
      resetForm.style.display = 'none';
      emailForm.style.display = 'flex';
      intro.textContent =
        'Enter the email you registered with and we’ll send you a 6-digit code to reset your password.';
      emailInput.focus();
    });

    resetForm.addEventListener('submit', async function (e) {
      e.preventDefault();
      resetErr.style.display = 'none';
      const otp = document.getElementById('fpOtp').value.trim();
      const p1 = document.getElementById('fpPass').value;
      const p2 = document.getElementById('fpPass2').value;

      if (!/^\d{6}$/.test(otp)) return showErr(resetErr, 'Enter the 6-digit code from the email.');
      if (p1.length < 6) return showErr(resetErr, 'New password must be at least 6 characters.');
      if (p1 !== p2) return showErr(resetErr, 'The two passwords do not match.');

      resetBtn.disabled = true;
      resetBtn.textContent = 'Resetting…';
      try {
        await api.post('/auth/reset-password', { email, otp, new_password: p1 });
        clearInterval(timer);
        resetForm.style.display = 'none';
        intro.style.display = 'none';
        done.style.display = 'block';
      } catch (err) {
        showErr(resetErr, err.message);
      } finally {
        resetBtn.disabled = false;
        resetBtn.textContent = 'Reset Password';
      }
    });
  });
})();
