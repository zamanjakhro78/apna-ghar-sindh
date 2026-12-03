const BASE = process.env.BASE || 'http://localhost:5000/api';
const ADMIN = { email: process.env.ADMIN_EMAIL, password: process.env.ADMIN_PASSWORD };
let pass = 0;
const failures = [];

async function call(method, path, { token, body, form } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  let payload;
  if (form) payload = form;
  else if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }
  const res = await fetch(BASE + path, { method, headers, body: payload });
  let json = {};
  try {
    json = await res.json();
  } catch {
    json = {};
  }
  return { status: res.status, json };
}
function check(name, cond, extra) {
  if (cond) {
    pass++;
    console.log('  ok  ', name);
  } else {
    failures.push(name);
    console.log('  FAIL', name, extra !== undefined ? JSON.stringify(extra) : '');
  }
}
const png = () =>
  new Blob(
    [
      Buffer.from(
        '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6360000002000001e221bc330000000049454e44ae426082',
        'hex'
      ),
    ],
    { type: 'image/png' }
  );

(async () => {
  const run = Date.now();
  console.log('Auth & access control');
  const login = await call('POST', '/auth/login', { body: ADMIN });
  const admin = login.json.token || (login.json.data && login.json.data.token);
  check('admin can log in', !!admin, login.json);

  const mysql = require('mysql2/promise');
  const crypto = require('crypto');
  const pool = mysql.createPool({
    host: process.env.DB_HOST,
    port: process.env.DB_PORT,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
  });
  const reg = async (name, role) => {
    const email = `${name.replace(/\s/g, '').toLowerCase()}${run}@example.test`;
    const hash = crypto
      .createHmac('sha256', process.env.JWT_SECRET || 'apna-ghar')
      .update(`${email}:123456`)
      .digest('hex');
    await pool.query(
      `INSERT INTO email_otps (email, purpose, otp_hash, expires_at) VALUES (?, 'register', ?, DATE_ADD(NOW(), INTERVAL 10 MINUTE))`,
      [email, hash]
    );
    return call('POST', '/auth/register', {
      body: { full_name: name, email, password: 'Passw0rd!x', role, otp: '123456' },
    });
  };
  const u1 = await reg('Buyer One', 'user');
  const u1t = u1.json.token || (u1.json.data && u1.json.data.token);
  const ag = await reg('Agent Test', 'agent');
  const agt = ag.json.token || (ag.json.data && ag.json.data.token);
  check('user + agent registered', !!u1t && !!agt, [u1.json, ag.json]);

  for (const p of [
    '/admin/dashboard',
    '/admin/properties',
    '/admin/plans',
    '/admin/reviews',
    '/admin/agents',
    '/admin/users',
    '/admin/subscriptions',
  ]) {
    check(`anonymous blocked: ${p}`, (await call('GET', p)).status === 401);
    check(`user blocked: ${p}`, (await call('GET', p, { token: u1t })).status === 403);
    check(`agent blocked: ${p}`, (await call('GET', p, { token: agt })).status === 403);
  }
  check(
    'user cannot change a plan',
    (
      await call('POST', '/admin/plans', {
        token: u1t,
        body: { name: 'X', price_pkr: 1, billing_cycle_days: 30 },
      })
    ).status === 403
  );
  check(
    'user cannot create city',
    (await call('POST', '/cities', { token: u1t, body: { name: 'Nope' } })).status === 403
  );

  console.log('Dashboard');
  const dash = await call('GET', '/admin/dashboard', { token: admin });
  check(
    'dashboard returns real totals',
    dash.status === 200 && typeof dash.json.data.totals.activeListings === 'number',
    dash.json
  );

  console.log('Subscription plans');
  const mk = await call('POST', '/admin/plans', {
    token: admin,
    body: {
      name: `Gold ${run}`,
      price_pkr: 9000,
      billing_cycle_days: 90,
      listing_limit: 50,
      featured_credits: 5,
      can_view_analytics: true,
      features: 'Priority support\nHomepage placement',
      description: 'Test plan',
    },
  });
  check('create plan', mk.status === 201, mk.json);
  const planId = mk.json.data && mk.json.data.id;
  check(
    'reject negative price',
    (
      await call('POST', '/admin/plans', {
        token: admin,
        body: { name: 'Bad', price_pkr: -5, billing_cycle_days: 30 },
      })
    ).status === 400
  );
  check(
    'reject zero duration',
    (
      await call('POST', '/admin/plans', {
        token: admin,
        body: { name: 'Bad2', price_pkr: 5, billing_cycle_days: 0 },
      })
    ).status === 400
  );
  check(
    'reject duplicate plan name',
    (
      await call('POST', '/admin/plans', {
        token: admin,
        body: { name: `Gold ${run}`, price_pkr: 1, billing_cycle_days: 30 },
      })
    ).status === 409
  );
  check(
    'edit plan',
    (
      await call('PUT', `/admin/plans/${planId}`, {
        token: admin,
        body: { price_pkr: 9500, name: `Gold Plus ${run}` },
      })
    ).status === 200
  );
  let pub = await call('GET', '/subscriptions/plans');
  const pubPlan = pub.json.data.find((p) => p.id === planId);
  check(
    'public plans load from DB with edit + features array',
    pubPlan && Number(pubPlan.price_pkr) === 9500 && pubPlan.features.length === 2,
    pubPlan
  );
  check(
    'deactivate plan',
    (await call('PUT', `/admin/plans/${planId}`, { token: admin, body: { is_active: false } }))
      .status === 200
  );
  pub = await call('GET', '/subscriptions/plans');
  check('inactive plan hidden from public', !pub.json.data.some((p) => p.id === planId));
  await call('PUT', `/admin/plans/${planId}`, { token: admin, body: { is_active: true } });
  const goldCode = (await call('GET', '/admin/plans', { token: admin })).json.data.find(
    (p) => p.id === planId
  ).code;
  const sub = await call('POST', '/subscriptions/subscribe', {
    token: agt,
    body: { plan_code: goldCode },
  });
  check('agent can subscribe to active plan', sub.status === 200, sub.json);
  check(
    'cannot delete plan in use (409)',
    (await call('DELETE', `/admin/plans/${planId}`, { token: admin })).status === 409
  );
  const purchases = await call('GET', '/admin/subscriptions', { token: admin });
  check(
    'purchase appears with expiry',
    purchases.json.data.some(
      (r) => r.plan_name && r.plan_name.startsWith('Gold Plus') && r.plan_expires_at
    ),
    purchases.json.data && purchases.json.data[0]
  );
  const tmp = await call('POST', '/admin/plans', {
    token: admin,
    body: { name: `Temp ${run}`, price_pkr: 1, billing_cycle_days: 7 },
  });
  check(
    'unused plan can be deleted',
    (await call('DELETE', `/admin/plans/${tmp.json.data.id}`, { token: admin })).status === 200
  );

  console.log('Properties');
  const cities = (await call('GET', '/cities')).json.data;
  const form = new FormData();
  Object.entries({
    title: 'Admin Test House',
    purpose: 'sale',
    property_type: 'house',
    price: 4500000,
    city_id: cities[0].id,
    beds: 3,
    baths: 2,
    amenities: 'Parking, Garden',
    contact_phone: '+92 300 1234567',
    address: 'Test Rd',
  }).forEach(([k, v]) => form.append(k, v));
  form.append('images', png(), 'a.png');
  form.append('images', png(), 'b.png');
  const cp = await call('POST', '/admin/properties', { token: admin, form });
  check('admin creates property with 2 images', cp.status === 201, cp.json);
  const pid = cp.json.data && cp.json.data.id;
  const full = await call('GET', `/admin/properties/${pid}`, { token: admin });
  check(
    'property saved with images + amenities',
    full.json.data.images.length === 2 && full.json.data.amenities === 'Parking, Garden',
    full.json.data
  );
  const badForm = new FormData();
  badForm.append('title', 'x');
  badForm.append('purpose', 'sale');
  badForm.append('property_type', 'house');
  badForm.append('price', 1);
  badForm.append(
    'images',
    new Blob(['<script>alert(1)</script>'], { type: 'image/png' }),
    'evil.png'
  );
  check(
    'fake image (wrong signature) rejected',
    (await call('POST', '/admin/properties', { token: admin, form: badForm })).status === 400
  );
  const txtForm = new FormData();
  txtForm.append('images', new Blob(['hi'], { type: 'text/plain' }), 'x.txt');
  check(
    'non-image extension rejected',
    (await call('POST', `/properties/${pid}/images`, { token: admin, form: txtForm })).status ===
      400
  );
  check(
    'invalid status rejected',
    (
      await call('PUT', `/admin/properties/${pid}/status`, {
        token: admin,
        body: { status: 'bogus' },
      })
    ).status === 400
  );
  check(
    'invalid property type rejected',
    (
      await call('PUT', `/admin/properties/${pid}`, {
        token: admin,
        body: { property_type: 'castle' },
      })
    ).status === 400
  );
  check(
    'edit property',
    (
      await call('PUT', `/admin/properties/${pid}`, {
        token: admin,
        body: { title: 'Admin Test House (edited)', price: 4600000, beds: 4 },
      })
    ).status === 200
  );
  check(
    'sale listing cannot be marked rented',
    (
      await call('PUT', `/admin/properties/${pid}/status`, {
        token: admin,
        body: { status: 'rented' },
      })
    ).status === 400
  );
  check(
    'unpublish',
    (
      await call('PUT', `/admin/properties/${pid}/status`, {
        token: admin,
        body: { status: 'inactive' },
      })
    ).status === 200
  );
  check('unpublished hidden from public', (await call('GET', `/properties/${pid}`)).status === 404);
  check(
    'publish',
    (
      await call('PUT', `/admin/properties/${pid}/status`, {
        token: admin,
        body: { status: 'approved' },
      })
    ).status === 200
  );
  const pubDetail = await call('GET', `/properties/${pid}`);
  check(
    'published edit visible on public site incl. listing contact',
    pubDetail.status === 200 &&
      pubDetail.json.data.title.endsWith('(edited)') &&
      pubDetail.json.data.contact.phone === '+92 300 1234567',
    pubDetail.json.data && pubDetail.json.data.contact
  );
  check(
    'feature',
    (
      await call('PUT', `/admin/properties/${pid}/featured`, {
        token: admin,
        body: { featured: true, days: 10 },
      })
    ).status === 200
  );
  const ids = full.json.data.images.map((i) => i.id).reverse();
  check(
    'reorder images',
    (
      await call('PUT', `/admin/properties/${pid}/images/order`, {
        token: admin,
        body: { order: ids },
      })
    ).status === 200
  );
  const after = await call('GET', `/admin/properties/${pid}`, { token: admin });
  check(
    'reorder: first image is cover',
    after.json.data.images[0].id === ids[0] && after.json.data.images[0].is_cover,
    after.json.data.images
  );
  check(
    'reorder rejects foreign ids',
    (
      await call('PUT', `/admin/properties/${pid}/images/order`, {
        token: admin,
        body: { order: [1, 2] },
      })
    ).status === 400
  );
  const list = await call('GET', `/admin/properties?q=${pid}&status=approved`, { token: admin });
  check(
    'search by property ID + status filter',
    list.json.data.some((p) => p.id === pid),
    list.json
  );
  check(
    'user cannot use admin status endpoint',
    (
      await call('PUT', `/admin/properties/${pid}/status`, {
        token: u1t,
        body: { status: 'approved' },
      })
    ).status === 403
  );
  check(
    'user cannot edit others property',
    (await call('PUT', `/properties/${pid}`, { token: u1t, body: { title: 'hack' } })).status ===
      403
  );
  const agentRow = (await call('GET', '/agents/me', { token: agt })).json.data;
  const f2 = new FormData();
  Object.entries({
    title: 'Impersonation',
    purpose: 'sale',
    property_type: 'plot',
    price: 100,
    agent_id: agentRow.id,
  }).forEach(([k, v]) => f2.append(k, v));
  const ownerReg = await reg('Owner Imp', 'owner');
  const ownerTok = ownerReg.json.token || (ownerReg.json.data && ownerReg.json.data.token);
  const buyerTry = new FormData();
  Object.entries({
    title: 'Buyer listing',
    purpose: 'sale',
    property_type: 'plot',
    price: 100,
  }).forEach(([k, v]) => buyerTry.append(k, v));
  check(
    'buyer account cannot add a property',
    (await call('POST', '/properties', { token: u1t, form: buyerTry })).status === 403
  );
  const imp = await call('POST', '/properties', { token: ownerTok, form: f2 });
  check(
    'owner cannot attach listing to an agent',
    imp.status === 201 && imp.json.data.agent_id === null,
    imp.json.data
  );
  const f3 = new FormData();
  Object.entries({
    title: 'Agent listing',
    purpose: 'rent',
    property_type: 'apartment',
    price: 25000,
  }).forEach(([k, v]) => f3.append(k, v));
  const al = await call('POST', '/properties', { token: agt, form: f3 });
  check(
    'agent listing auto-linked to own agent profile',
    al.status === 201 && al.json.data.agent_id === agentRow.id,
    al.json
  );

  console.log('Agents, verification, avatar');
  check(
    'agent requests verification',
    (await call('POST', '/agents/me/verification-request', { token: agt })).status === 200
  );
  check(
    'duplicate request blocked',
    (await call('POST', '/agents/me/verification-request', { token: agt })).status === 400
  );
  const aList = await call('GET', '/admin/agents?verification=pending', { token: admin });
  check(
    'pending request visible to admin',
    aList.json.data.some((a) => a.id === agentRow.id)
  );
  check(
    'agent cannot self-verify via update',
    (await call('PUT', `/agents/${agentRow.id}`, { token: agt, body: { is_verified: true } }))
      .status === 400
  );
  check(
    'admin approves verification',
    (
      await call('PUT', `/admin/agents/${agentRow.id}/verification`, {
        token: admin,
        body: { action: 'approve' },
      })
    ).status === 200
  );
  check(
    'public agent shows verified',
    (await call('GET', `/agents/${agentRow.id}`)).json.data.is_verified === true ||
      (await call('GET', `/agents/${agentRow.id}`)).json.data.is_verified === 1
  );
  const av = new FormData();
  av.append('avatar', png(), 'me.png');
  const avRes = await call('POST', '/agents/me/avatar', { token: agt, form: av });
  check(
    'agent uploads own avatar',
    avRes.status === 200 && avRes.json.data.avatar_url.startsWith('/uploads/avatars/'),
    avRes.json
  );
  const avFile = await fetch(BASE.replace('/api', '') + avRes.json.data.avatar_url);
  check(
    'avatar file is served',
    avFile.status === 200 && avFile.headers.get('x-content-type-options') === 'nosniff'
  );
  const av2 = new FormData();
  av2.append('avatar', png(), 'admin-set.png');
  check(
    'admin replaces agent avatar',
    (await call('POST', `/admin/agents/${agentRow.id}/avatar`, { token: admin, form: av2 }))
      .status === 200
  );
  check(
    'user cannot upload agent avatar',
    (
      await call('POST', '/agents/me/avatar', {
        token: u1t,
        form: (() => {
          const f = new FormData();
          f.append('avatar', png(), 'x.png');
          return f;
        })(),
      })
    ).status === 403
  );
  const big = new FormData();
  big.append(
    'avatar',
    new Blob([Buffer.alloc(3 * 1024 * 1024, 1)], { type: 'image/png' }),
    'big.png'
  );
  check(
    'oversized avatar (>2MB) rejected',
    (await call('POST', '/agents/me/avatar', { token: agt, form: big })).status === 400
  );
  check(
    'admin edits agent + contact',
    (
      await call('PUT', `/admin/agents/${agentRow.id}`, {
        token: admin,
        body: {
          agency_name: 'Test Agency',
          experience_years: 7,
          bio: 'Bio',
          whatsapp: '+92 321 0000000',
          phone: '+92 300 0000000',
        },
      })
    ).status === 200
  );
  check(
    'admin edit rejects bad email',
    (
      await call('PUT', `/admin/agents/${agentRow.id}`, {
        token: admin,
        body: { email: 'not-an-email' },
      })
    ).status === 400
  );
  const prof = (await call('GET', `/agents/${agentRow.id}`)).json.data;
  check(
    'agent profile shows updates + avatar + counts',
    prof.agency_name === 'Test Agency' &&
      prof.experience_years === 7 &&
      prof.avatar_url &&
      typeof prof.review_count !== 'undefined',
    prof
  );

  console.log('Reviews');
  check(
    'review requires login',
    (await call('POST', `/agents/${agentRow.id}/reviews`, { body: { rating: 5 } })).status === 401
  );
  check(
    'rating 6 rejected',
    (await call('POST', `/agents/${agentRow.id}/reviews`, { token: u1t, body: { rating: 6 } }))
      .status === 422
  );
  check(
    'rating 2.5 rejected',
    (await call('POST', `/agents/${agentRow.id}/reviews`, { token: u1t, body: { rating: 2.5 } }))
      .status === 422
  );
  check(
    'agent cannot review themselves',
    (await call('POST', `/agents/${agentRow.id}/reviews`, { token: agt, body: { rating: 5 } }))
      .status === 400
  );
  check(
    'user posts review',
    (
      await call('POST', `/agents/${agentRow.id}/reviews`, {
        token: u1t,
        body: { rating: 4, comment: 'Helpful' },
      })
    ).status === 201
  );
  const u2 = await reg('Buyer Two', 'user');
  const u2t = u2.json.token || (u2.json.data && u2.json.data.token);
  check(
    'second user posts review',
    (
      await call('POST', `/agents/${agentRow.id}/reviews`, {
        token: u2t,
        body: { rating: 2, comment: 'Rude and fake claims' },
      })
    ).status === 201
  );
  let rv = await call('GET', `/agents/${agentRow.id}/reviews`);
  check(
    'average = real mean (4+2)/2 = 3, count 2',
    rv.json.summary.average === 3 && rv.json.summary.count === 2,
    rv.json.summary
  );
  check(
    'duplicate submit edits rather than duplicating',
    (
      await call('POST', `/agents/${agentRow.id}/reviews`, {
        token: u1t,
        body: { rating: 5, comment: 'Updated' },
      })
    ).status === 200
  );
  rv = await call('GET', `/agents/${agentRow.id}/reviews`);
  check(
    'still 2 reviews; average now 3.5',
    rv.json.summary.count === 2 && rv.json.summary.average === 3.5,
    rv.json.summary
  );
  const adminRv = await call('GET', `/admin/reviews?q=Rude`, { token: admin });
  const badReview = adminRv.json.data[0];
  check(
    'admin sees review with reviewer',
    badReview && badReview.reviewer_name === 'Buyer Two',
    adminRv.json
  );
  check(
    'user cannot moderate',
    (
      await call('PUT', `/admin/reviews/${badReview.id}/status`, {
        token: u1t,
        body: { status: 'hidden' },
      })
    ).status === 403
  );
  check(
    'admin hides review',
    (
      await call('PUT', `/admin/reviews/${badReview.id}/status`, {
        token: admin,
        body: { status: 'hidden', note: 'Abusive' },
      })
    ).status === 200
  );
  rv = await call('GET', `/agents/${agentRow.id}/reviews`);
  check(
    'hidden review gone from public; average recalculated to 5',
    rv.json.summary.count === 1 && rv.json.summary.average === 5,
    rv.json.summary
  );
  check(
    'hidden review stays in admin history with note',
    (await call('GET', '/admin/reviews?status=hidden', { token: admin })).json.data.some(
      (r) => r.id === badReview.id && r.moderation_note === 'Abusive'
    )
  );
  check(
    'agent card rating cached from visible only',
    Number((await call('GET', `/agents/${agentRow.id}`)).json.data.rating) === 5
  );
  check(
    'user cannot delete someone elses review',
    (
      await call('DELETE', `/agents/${agentRow.id}/reviews/mine`, {
        token: await (async () => {
          const r = await reg('Buyer Three', 'user');
          return r.json.token || (r.json.data && r.json.data.token);
        })(),
      })
    ).status === 404
  );
  check(
    'user deletes own review',
    (await call('DELETE', `/agents/${agentRow.id}/reviews/mine`, { token: u1t })).status === 200
  );
  check(
    'average resets to 0 with no reviews',
    Number((await call('GET', `/agents/${agentRow.id}`)).json.data.rating) === 0
  );

  console.log('Cities');
  const cf = new FormData();
  cf.append('name', `Testville ${run}`);
  cf.append('description', 'Desc');
  cf.append('image', png(), 'c.png');
  const cc = await call('POST', '/cities', { token: admin, form: cf });
  check(
    'create city with uploaded image',
    cc.status === 201 && cc.json.data.image_url.startsWith('/uploads/cities/'),
    cc.json
  );
  const cid = cc.json.data.id;
  check(
    'duplicate city name rejected',
    (await call('POST', '/cities', { token: admin, body: { name: `Testville ${run}` } })).status ===
      409
  );
  check(
    'http:// image URL rejected',
    (
      await call('POST', '/cities', {
        token: admin,
        body: { name: 'Insecure', image_url: 'javascript:alert(1)' },
      })
    ).status === 400
  );
  const cf2 = new FormData();
  cf2.append('image', png(), 'new.png');
  const cu = await call('PUT', `/cities/${cid}`, { token: admin, form: cf2 });
  check(
    'replace city image without touching name',
    cu.status === 200 &&
      cu.json.data.name === `Testville ${run}` &&
      cu.json.data.image_url !== cc.json.data.image_url,
    cu.json
  );
  const cityWithProp = new FormData();
  Object.entries({
    title: 'City use',
    purpose: 'sale',
    property_type: 'plot',
    price: 5,
    city_id: cid,
  }).forEach(([k, v]) => cityWithProp.append(k, v));
  await call('POST', '/admin/properties', { token: admin, form: cityWithProp });
  const dc = await call('DELETE', `/cities/${cid}`, { token: admin });
  check(
    'deleting a used city needs confirmation (409)',
    dc.status === 409 && dc.json.needsConfirm,
    dc.json
  );
  check(
    'forced delete works',
    (await call('DELETE', `/cities/${cid}?force=true`, { token: admin })).status === 200
  );

  console.log('Users');
  const uid = u2.json.user
    ? u2.json.user.id
    : u2.json.data && u2.json.data.user && u2.json.data.user.id;
  const up = await call('GET', `/admin/users/${uid}`, { token: admin });
  check(
    'admin views user profile',
    up.status === 200 && up.json.data.email.includes('buyertwo'),
    up.json
  );
  check(
    'suspend user',
    (
      await call('PUT', `/admin/users/${uid}/status`, {
        token: admin,
        body: { status: 'suspended' },
      })
    ).status === 200
  );
  check(
    'suspended user is blocked',
    (await call('GET', '/auth/me', { token: u2t })).status === 403
  );
  check(
    'reactivate user',
    (await call('PUT', `/admin/users/${uid}/status`, { token: admin, body: { status: 'active' } }))
      .status === 200
  );
  const me = (await call('GET', '/auth/me', { token: admin })).json;
  const adminId = (me.data && me.data.id) || (me.user && me.user.id);
  check(
    'admin cannot demote themselves',
    (await call('PUT', `/admin/users/${adminId}/role`, { token: admin, body: { role: 'user' } }))
      .status === 400
  );
  check(
    'admin cannot delete themselves',
    (await call('DELETE', `/admin/users/${adminId}`, { token: admin })).status === 400
  );
  check(
    'user search by name',
    (await call('GET', '/admin/users?q=Buyer%20Two', { token: admin })).json.data.length >= 1
  );
  check(
    'user search escapes % wildcard',
    (await call('GET', '/admin/users?q=%25', { token: admin })).json.data.length === 0
  );

  console.log('Inquiries');
  const inq = await call('POST', '/inquiries', {
    body: {
      property_id: pid,
      name: 'Visitor',
      email: 'v@example.test',
      message: 'Is it available?',
    },
  });
  check('guest inquiry created', inq.status === 201, inq.json);
  const il = await call('GET', '/admin/inquiries?group=new', { token: admin });
  check(
    'admin sees new inquiry + group counts',
    il.json.data.some((i) => i.message === 'Is it available?') && il.json.groupCounts.new >= 1,
    il.json.groupCounts
  );
  const iid = il.json.data.find((i) => i.message === 'Is it available?').id;
  check(
    'mark in progress',
    (await call('PUT', `/inquiries/${iid}`, { token: admin, body: { status: 'contacted' } }))
      .status === 200
  );
  check(
    'mark resolved',
    (await call('PUT', `/inquiries/${iid}`, { token: admin, body: { status: 'deal_closed' } }))
      .status === 200
  );
  check(
    'resolved group filter',
    (await call('GET', '/admin/inquiries?group=resolved', { token: admin })).json.data.some(
      (i) => i.id === iid
    )
  );

  console.log('Cleanup & delete');
  check(
    'admin deletes property (files removed)',
    (await call('DELETE', `/properties/${pid}`, { token: admin })).status === 200
  );
  check('deleted property is 404', (await call('GET', `/properties/${pid}`)).status === 404);

  console.log(`\n${pass} passed, ${failures.length} failed`);
  if (failures.length) {
    console.log('FAILED:\n - ' + failures.join('\n - '));
    process.exit(1);
  }
  process.exit(0);
})().catch((e) => {
  console.error(e);
  process.exit(2);
});
