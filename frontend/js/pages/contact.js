document.addEventListener('DOMContentLoaded', function () {
  const form = document.getElementById('contactForm');
  const wrap = document.getElementById('contactFormWrap');
  const sent = document.getElementById('contactSent');
  const errBox = document.getElementById('contactError');
  const btn = document.getElementById('contactSubmit');

  const user = getCurrentUser();
  if (user) {
    document.getElementById('cName').value = user.full_name || '';
    document.getElementById('cEmail').value = user.email || '';
    document.getElementById('cPhone').value = user.phone || '';
  }

  form.addEventListener('submit', async function (e) {
    e.preventDefault();
    errBox.style.display = 'none';

    const name = document.getElementById('cName').value.trim();
    const email = document.getElementById('cEmail').value.trim();
    const phone = document.getElementById('cPhone').value.trim();
    const subject = document.getElementById('cSubject').value;
    const body = document.getElementById('cMessage').value.trim();

    if (!name || !email || !body) {
      errBox.textContent = 'Name, email and message are required.';
      errBox.style.display = 'block';
      return;
    }

    btn.disabled = true;
    btn.textContent = 'Sending…';
    try {
      await api.post('/inquiries', { name, email, phone, message: `[${subject}] ${body}` });
      wrap.style.display = 'none';
      sent.style.display = 'block';
    } catch (err) {
      errBox.textContent = err.message;
      errBox.style.display = 'block';
    } finally {
      btn.disabled = false;
      btn.textContent = 'Send Message';
    }
  });

  document.getElementById('contactAgain').addEventListener('click', function () {
    form.reset();
    sent.style.display = 'none';
    wrap.style.display = 'block';
  });
});
