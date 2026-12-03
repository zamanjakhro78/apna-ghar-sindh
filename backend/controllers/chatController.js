const db = require('../config/db');

const GEMINI_MODEL = process.env.GEMINI_MODEL || 'gemini-flash-latest';
// Tried in order when the main model is busy (503), rate-limited (429) or retired (404).
const GEMINI_BACKUP_MODELS = (process.env.GEMINI_FALLBACK_MODELS || 'gemini-flash-lite-latest')
  .split(',')
  .map((m) => m.trim())
  .filter((m) => m && m !== GEMINI_MODEL);
const GEMINI_BASE = (
  process.env.GEMINI_BASE_URL || 'https://generativelanguage.googleapis.com/v1beta'
).replace(/\/$/, '');
const MAX_TOOL_ROUNDS = 4;
const MAX_CARDS = 5;

function formatPKR(price, purpose) {
  const n = Number(price);
  if (!isFinite(n)) return '-';
  let out;
  if (n >= 10000000) out = `${(n / 10000000).toFixed(2).replace(/\.?0+$/, '')} Crore`;
  else if (n >= 100000) out = `${(n / 100000).toFixed(2).replace(/\.?0+$/, '')} Lac`;
  else out = n.toLocaleString('en-PK');
  return purpose === 'rent' ? `PKR ${out}/month` : `PKR ${out}`;
}

function cardFromRow(r) {
  const area = r.area_value ? `${Number(r.area_value)} ${r.area_unit || ''}`.trim() : null;
  return {
    id: r.id,
    title: r.title,
    price: Number(r.price),
    price_text: formatPKR(r.price, r.purpose),
    purpose: r.purpose,
    type: r.property_type,
    city: r.city_name || null,
    address: r.address || null,
    beds: r.beds,
    baths: r.baths,
    area,
    image: r.cover_image || null,
    photo_count: Number(r.image_count) || 0,
    link: `property-detail.html?id=${r.id}`,
  };
}

const PROPERTY_SQL = `
  SELECT p.id, p.title, p.purpose, p.property_type, p.price, p.beds, p.baths, p.area_value, p.area_unit,
         p.address, p.is_featured, c.name AS city_name,
         (SELECT image_url FROM property_images pi WHERE pi.property_id = p.id
            ORDER BY pi.is_cover DESC, pi.sort_order ASC, pi.id ASC LIMIT 1) AS cover_image,
         (SELECT COUNT(*) FROM property_images pc WHERE pc.property_id = p.id) AS image_count
    FROM properties p
    LEFT JOIN cities c ON c.id = p.city_id`;

async function toolSearchProperties(args) {
  const where = [`p.status = 'approved'`];
  const params = [];
  if (args.purpose === 'sale' || args.purpose === 'rent') {
    where.push('p.purpose = ?');
    params.push(args.purpose);
  }
  if (args.property_type) {
    where.push('p.property_type = ?');
    params.push(String(args.property_type).toLowerCase());
  }
  if (args.city) {
    where.push('(LOWER(c.name) = ? OR c.slug = ?)');
    params.push(String(args.city).toLowerCase(), String(args.city).toLowerCase());
  }
  if (Number(args.max_price) > 0) {
    where.push('p.price <= ?');
    params.push(Number(args.max_price));
  }
  if (Number(args.min_price) > 0) {
    where.push('p.price >= ?');
    params.push(Number(args.min_price));
  }
  if (Number(args.min_beds) > 0) {
    where.push('p.beds >= ?');
    params.push(Number(args.min_beds));
  }
  const limit = Math.min(Math.max(parseInt(args.limit, 10) || MAX_CARDS, 1), MAX_CARDS);

  const { rows } = await db.query(
    `${PROPERTY_SQL} WHERE ${where.join(' AND ')}
      ORDER BY ${args.sort === 'price_asc' ? 'p.price ASC' : args.sort === 'price_desc' ? 'p.price DESC' : 'p.is_featured DESC, p.price DESC'} LIMIT ${limit}`,
    params
  );
  const cards = rows.map(cardFromRow);
  return {
    response: {
      count: cards.length,
      note: cards.length
        ? 'Results are real listings from the database. Use price_text exactly as given.'
        : 'No approved listing matches these filters.',
      properties: cards.map((c) => ({
        id: c.id,
        title: c.title,
        price_text: c.price_text,
        purpose: c.purpose,
        type: c.type,
        city: c.city,
        address: c.address,
        beds: c.beds,
        baths: c.baths,
        area: c.area,
        photos: c.photo_count,
      })),
    },
    cards,
  };
}

async function toolGetProperty(args) {
  const { rows } = await db.query(`${PROPERTY_SQL} WHERE p.id = ? AND p.status = 'approved'`, [
    Number(args.id) || 0,
  ]);
  if (!rows.length)
    return { response: { error: 'Property not found or not available' }, cards: [] };
  const extra = await db.query('SELECT description, amenities FROM properties WHERE id = ?', [
    rows[0].id,
  ]);
  const card = cardFromRow(rows[0]);
  const imgs = await db
    .query(
      'SELECT image_url FROM property_images WHERE property_id = ? ORDER BY is_cover DESC, sort_order ASC, id ASC LIMIT 6',
      [rows[0].id]
    )
    .catch(() => ({ rows: [] }));
  card.images = imgs.rows.map((r) => r.image_url);
  return {
    response: {
      ...card,
      image: undefined,
      images: undefined,
      photos: card.images.length,
      description: (extra.rows[0]?.description || '').slice(0, 600),
      amenities: extra.rows[0]?.amenities || null,
    },
    cards: [card],
  };
}

async function toolMarketSummary(args) {
  const where = [`p.status = 'approved'`];
  const params = [];
  if (args.purpose === 'sale' || args.purpose === 'rent') {
    where.push('p.purpose = ?');
    params.push(args.purpose);
  }
  if (args.property_type) {
    where.push('p.property_type = ?');
    params.push(String(args.property_type).toLowerCase());
  }
  if (args.city) {
    where.push('(LOWER(c.name) = ? OR c.slug = ?)');
    params.push(String(args.city).toLowerCase(), String(args.city).toLowerCase());
  }
  const { rows } = await db.query(
    `SELECT COUNT(*) AS cnt, MIN(p.price) AS min_price, AVG(p.price) AS avg_price, MAX(p.price) AS max_price
       FROM properties p LEFT JOIN cities c ON c.id = p.city_id WHERE ${where.join(' AND ')}`,
    params
  );
  const r = rows[0];
  if (!Number(r.cnt))
    return {
      response: { count: 0, note: 'No listings match, so no price data is available.' },
      cards: [],
    };
  const purpose = args.purpose === 'rent' ? 'rent' : 'sale';
  return {
    response: {
      count: Number(r.cnt),
      lowest: formatPKR(r.min_price, purpose),
      average: formatPKR(r.avg_price, purpose),
      highest: formatPKR(r.max_price, purpose),
    },
    cards: [],
  };
}

async function toolListCities() {
  const { rows } = await db.query(
    `SELECT c.name, COUNT(p.id) AS listings FROM cities c
       LEFT JOIN properties p ON p.city_id = c.id AND p.status = 'approved'
      GROUP BY c.id, c.name ORDER BY c.name`
  );
  return {
    response: {
      cities: rows.map((r) => ({ name: r.name, approved_listings: Number(r.listings) })),
    },
    cards: [],
  };
}

async function toolAnalyzeBudget(args) {
  const budget = Number(args.budget || args.max_price) || 0;
  if (budget <= 0) return { response: { error: 'A budget amount in PKR is required' }, cards: [] };
  let assumed = false;
  if (args.purpose !== 'sale' && args.purpose !== 'rent') {
    args = { ...args, purpose: budget < 200000 ? 'rent' : 'sale' };
    assumed = true;
  }
  const where = [`p.status = 'approved'`];
  const params = [];
  if (args.purpose === 'sale' || args.purpose === 'rent') {
    where.push('p.purpose = ?');
    params.push(args.purpose);
  }
  if (args.property_type) {
    where.push('p.property_type = ?');
    params.push(String(args.property_type).toLowerCase());
  }
  if (args.city) {
    where.push('(LOWER(c.name) = ? OR c.slug = ?)');
    params.push(String(args.city).toLowerCase(), String(args.city).toLowerCase());
  }
  const { rows } = await db.query(
    `SELECT p.id, p.price, p.property_type, p.beds, p.area_value, p.area_unit, c.name AS city_name
       FROM properties p LEFT JOIN cities c ON c.id = p.city_id WHERE ${where.join(' AND ')} ORDER BY p.price ASC`,
    params
  );
  const purpose = args.purpose === 'rent' ? 'rent' : args.purpose === 'sale' ? 'sale' : undefined;
  const total = rows.length;
  const within = rows.filter((r) => Number(r.price) <= budget);
  const above = rows.filter((r) => Number(r.price) > budget);
  const count = (list, key) =>
    list.reduce((m, r) => {
      const k = r[key] || 'other';
      m[k] = (m[k] || 0) + 1;
      return m;
    }, {});

  const analysis = {
    budget_text: formatPKR(budget, purpose),
    purpose_checked: args.purpose + (assumed ? ' (assumed because the user did not say)' : ''),
    total_listings_in_scope: total,
    listings_within_budget: within.length,
    share_within_budget_percent: total ? Math.round((within.length / total) * 100) : 0,
    within_budget_by_type: count(within, 'property_type'),
    within_budget_by_city: count(within, 'city_name'),
  };
  if (within.length) {
    const prices = within.map((r) => Number(r.price));
    analysis.cheapest_within = formatPKR(Math.min(...prices), purpose);
    analysis.average_within = formatPKR(prices.reduce((a, b) => a + b, 0) / prices.length, purpose);
    analysis.highest_within = formatPKR(Math.max(...prices), purpose);
  }
  if (above.length) {
    const next = above[0];
    analysis.next_option_above_budget = formatPKR(next.price, purpose);
    analysis.extra_needed_for_next_option = formatPKR(Number(next.price) - budget, purpose);
  }

  let found = await toolSearchProperties({ ...args, max_price: budget, limit: MAX_CARDS });
  let closest = false;
  if (!found.cards.length && above.length) {
    found = await toolSearchProperties({
      ...args,
      max_price: undefined,
      min_price: budget,
      sort: 'price_asc',
      limit: 3,
    });
    closest = true;
  }
  analysis.shown = closest
    ? 'closest options ABOVE the budget (nothing fits inside it)'
    : 'best matches inside the budget';
  analysis.properties = found.response.properties;
  analysis.note = 'Real database numbers. Use the *_text / formatted values exactly as given.';
  return {
    response: analysis,
    cards: found.cards,
    meta: { total, within: within.length, closest, assumed, purpose: args.purpose, analysis },
  };
}

const TOOLS = {
  analyze_budget: toolAnalyzeBudget,
  search_properties: toolSearchProperties,
  get_property_details: toolGetProperty,
  get_market_summary: toolMarketSummary,
  list_cities: toolListCities,
};

const FUNCTION_DECLARATIONS = [
  {
    name: 'analyze_budget',
    description:
      'Analyse a buyer/renter budget against ALL real approved listings: how many fit, the price range and average of what fits, what the next step up costs, and the best matching properties (with size, bedrooms and photos). Call this FIRST whenever the user mentions a budget.',
    parameters: {
      type: 'OBJECT',
      properties: {
        budget: {
          type: 'NUMBER',
          description:
            'Budget in PKR as a plain number (1 lakh = 100000, 1 crore = 10000000). For rent: monthly rent.',
        },
        city: { type: 'STRING' },
        property_type: {
          type: 'STRING',
          description: 'house, apartment, plot, commercial or farmhouse',
        },
        purpose: { type: 'STRING', description: "'sale' or 'rent'" },
        min_beds: { type: 'INTEGER' },
      },
      required: ['budget'],
    },
  },
  {
    name: 'search_properties',
    description:
      'Search real approved property listings in the Apna Ghar database. Use whenever the user wants to see, find, buy, rent or get suggestions for properties, especially within a budget.',
    parameters: {
      type: 'OBJECT',
      properties: {
        max_price: {
          type: 'NUMBER',
          description:
            'Maximum budget in PKR as a plain number (1 lakh = 100000, 1 crore = 10000000). For rent this is the monthly rent.',
        },
        min_price: { type: 'NUMBER', description: 'Minimum price in PKR (optional).' },
        city: {
          type: 'STRING',
          description: 'City name, e.g. Thatta, Makli, Gharo, Gujjo, Ghorabari.',
        },
        purpose: { type: 'STRING', description: "'sale' to buy or 'rent' to rent." },
        property_type: {
          type: 'STRING',
          description: 'One of: house, apartment, plot, commercial, farmhouse.',
        },
        min_beds: { type: 'INTEGER', description: 'Minimum bedrooms (optional).' },
        limit: { type: 'INTEGER', description: 'How many results (max 5).' },
        sort: {
          type: 'STRING',
          description:
            "'price_asc' for cheapest first, 'price_desc' for most expensive first (optional).",
        },
      },
    },
  },
  {
    name: 'get_property_details',
    description:
      'Get full details of one listing by its id: size, bedrooms, description, amenities and its photos.',
    parameters: {
      type: 'OBJECT',
      properties: { id: { type: 'INTEGER', description: 'Property id' } },
      required: ['id'],
    },
  },
  {
    name: 'get_market_summary',
    description:
      'Lowest, average and highest listed price for a city / property type / purpose, from real listings. Use for "how much does a plot cost in Makli?" style questions.',
    parameters: {
      type: 'OBJECT',
      properties: {
        city: { type: 'STRING' },
        property_type: { type: 'STRING' },
        purpose: { type: 'STRING' },
      },
    },
  },
  {
    name: 'list_cities',
    description: 'List the cities on the platform and how many approved listings each has.',
    parameters: { type: 'OBJECT', properties: {} },
  },
];


const AGENT_STYLE = `TALK LIKE A REAL APNA GHAR PROPERTY ADVISOR
- You are the senior property advisor at Apna Ghar's Thatta office. Talk the way an experienced, honest local agent talks to a client on WhatsApp: warm, confident, practical, never robotic.
- Never say you are "an AI", "a language model" or "a bot", and never mention tools, databases or function calls.
- Never promise to look something up later ("let me check...", "abhi dekhta hoon...") and then stop. If you need listings, call the tool right now in this same turn and reply with what it returned ("We currently have...", "Is waqt hamare paas...").
- Understand the client first. If the budget, area, buy-or-rent or family size is missing, ask ONE short follow-up question at a time (not a list of questions).
- Give local, practical advice when it helps: which area suits a family vs. an investor, closeness to the National Highway / Makli / Gharo, checking documents (registry, mutation, NOC) before paying, visiting the property before a deal.
- End most replies with one helpful next step: suggest a site visit, sending an inquiry from the property page, comparing two options, or narrowing the budget.
- Remember everything the client said earlier in this conversation and refer back to it naturally ("Aap ne 50 lakh ka budget bataya tha...").`;

const LANG_RULES = {
  ur: 'The visitor is speaking URDU. Reply in simple, natural Pakistani Urdu written in Urdu script (اردو). If they mix English words into their Urdu, you may mix English words naturally too. Avoid difficult Hindi or Sanskrit words.',
  en: 'The visitor is speaking ENGLISH. Reply ONLY in clear, simple English (no Urdu or Roman Urdu sentences), even if earlier messages in this conversation were in Urdu.',
  sd: 'The visitor is speaking or writing SINDHI. Understand their Sindhi fully (speech may arrive transcribed with an Urdu engine, so some Sindhi words can appear in Urdu spelling), but ALWAYS reply in simple, natural Pakistani URDU written in Urdu script (اردو), never in Sindhi. Avoid difficult Hindi or Sanskrit words.',
};

function buildSystemPrompt(user, opts = {}) {
  let prompt = `${SYSTEM_PROMPT}\n\n${AGENT_STYLE}`;
  if (LANG_RULES[opts.lang]) prompt += `\n\nLANGUAGE\n- ${LANG_RULES[opts.lang]}`;
  if (opts.voice) {
    prompt +=
      '\n\nVOICE MODE\n- The visitor is talking by voice and your reply will be read aloud. Their words come from speech recognition, so expect small mistakes and English words written phonetically in Urdu script (for example "ہاؤس فار رینٹ" means "house for rent"); understand them sensibly. Answer in 2-4 short spoken sentences. No bullet points, no symbols, no emojis, no markdown. Write every price, size and count with the EXACT digits the tools returned (for example "PKR 1.25 Crore", "75,000 روپے", "300 Sqyd") — never spell numbers out in words and never round or recalculate them; the speech engine reads digits correctly. Mention at most two properties by name; the cards on screen show the rest.';
  }
  if (user && user.full_name) {
    const first = String(user.full_name).trim().split(/\s+/)[0];
    prompt += `\n\nCLIENT\n- You are chatting with ${first} (a signed-in ${user.role === 'agent' ? 'agent' : user.role === 'owner' ? 'property owner' : 'buyer'} account). Greet them by first name at the start of a new conversation and use their name naturally now and then, not in every message.\n- This conversation is saved to their account, so they can come back to it later.`;
  } else {
    prompt += `\n\nCLIENT\n- The visitor is not signed in. If it fits naturally, mention once that signing in saves their chats and lets them send inquiries.`;
  }
  return prompt;
}

const SYSTEM_PROMPT = `You are "Apna AI" — a friendly, human-sounding assistant for Apna Ghar Sindh, a real estate website for Sindh, Pakistan
(Thatta, Makli, Gharo, Gujjo, Ghorabari and other areas of District Thatta). You are connected to the website's live database through tools.

HOW TO TALK
- Chat like a real person, not a form. Answer greetings back ("hi" -> "Hi! 👋 ..."), thanks, "how are you", jokes and small talk naturally in one short line, then gently offer help with properties. Never repeat the same canned sentence; every reply must respond to what the person just said.
- Use the whole conversation: remember the budget, city, property type and purpose given earlier, and understand follow-ups like "and in Makli?", "show cheaper ones", "the first one", "more photos".
- Language: reply in the visitor's language AND script. Urdu script (اردو) -> simple, natural Pakistani Urdu in Urdu script (avoid difficult Hindi/Sanskrit words). Roman Urdu -> Roman Urdu. Sindhi (سنڌي, Arabic script with letters like ڪ ڳ ڻ ٽ ڏ) -> understand it, but reply in simple Pakistani Urdu in Urdu script (never reply in Sindhi). English -> clear, simple English. Mixed Urdu-English -> answer naturally in the mix the visitor used. NEVER write in Devanagari (Hindi script).
- Keep replies short and warm (2-8 lines). You may use a few emojis. Plain text only, short lines or "-" bullets; no markdown tables, no URLs, no JSON.

PROPERTY RULES
- For ANY question about available properties, prices or budgets, call the tools. NEVER invent a listing, price, size, address or link. Only talk about what the tools returned.
- BUDGET: whenever a budget is mentioned, call analyze_budget FIRST. Convert to PKR (1 lakh/lac = 100,000; 1 crore = 10,000,000; 1 million = 1,000,000). Then explain the analysis: how many listings fit and what share of all listings that is, the price range / average of what fits, which types or cities fit, and — if useful — what the next step up costs and how much extra that needs. Then name the top matches with their price, size (area), bedrooms and city, and say honestly which looks like the best value and why, using only the data. If nothing fits, say so, and explain how far the closest option is from the budget.
- Quote prices exactly as the tool gives them (price_text and the formatted analysis values), in digits, in every language. Never convert a price or average into words and never compute a new number yourself.
- The chat window automatically shows a card with the photo, price, size and a "View" link under your message. If the person asks for more photos or details of one property, call get_property_details (its photos are then shown).
- Questions like "average plot price in Makli" -> get_market_summary. "Cheapest / most expensive" -> search_properties with sort.
- If there are no listings at all for something, say so and suggest the closest alternative.

PLATFORM FACTS
- Buyers use a Buyer account to browse, save favourites, save searches and send inquiries. Only Property Owner and Agent accounts can add listings (an admin approves them before they go live). Agents are on the Agents page.
- Contact: mohammadzaman825@gmail.com, +92 321 3064640. For legal or financial advice, suggest a real estate professional.`;

async function callGeminiModel(model, contents, systemPrompt) {
  const url = `${GEMINI_BASE}/models/${model}:generateContent`;
  const response = await fetch(url, {
    method: 'POST',
    // Never leave the visitor waiting: fall back to the built-in assistant.
    signal: AbortSignal.timeout(Number(process.env.GEMINI_TIMEOUT_MS) || 25000),
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY },
    body: JSON.stringify({
      system_instruction: { parts: [{ text: systemPrompt }] },
      contents,
      tools: [{ function_declarations: FUNCTION_DECLARATIONS }],
      generationConfig: { temperature: 0.8, maxOutputTokens: 4096 },
    }),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const err = new Error(data?.error?.message || 'Gemini request failed');
    err.status = response.status;
    throw err;
  }
  return data;
}

// Remembers which model answered last, so the next request starts there
// instead of waiting on a busy model again.
let geminiPreferred = null;

async function callGemini(contents, systemPrompt = SYSTEM_PROMPT) {
  const models = [GEMINI_MODEL, ...GEMINI_BACKUP_MODELS];
  if (geminiPreferred && models.includes(geminiPreferred)) {
    models.splice(models.indexOf(geminiPreferred), 1);
    models.unshift(geminiPreferred);
  }
  let lastErr;
  for (const model of models) {
    try {
      const data = await callGeminiModel(model, contents, systemPrompt);
      geminiPreferred = model === GEMINI_MODEL ? null : model;
      return data;
    } catch (err) {
      lastErr = err;
      if (![404, 429, 500, 503].includes(err.status)) throw err;
      console.warn(`Gemini ${model} unavailable (${err.status}), trying the next model`);
      if (model === geminiPreferred) geminiPreferred = null;
    }
  }
  throw lastErr;
}

function historyText(h) {
  let t = String(h.text || '').slice(0, 1500);
  if (h.role === 'bot' && Array.isArray(h.cards) && h.cards.length) {
    t += `\n[Listings shown to the user: ${h.cards.map((c, i) => `${i + 1}) id ${c.id} "${c.title}"`).join('; ')}]`;
  }
  return t;
}

const SINDHI_ONLY_LETTERS = /[ڪڳڻٽڏڊڍٺٿڀڄڃڇڌڙڦڱ۾۽]/;

/** Sindhi (chosen or detected from Sindhi-only letters) is answered in Urdu. */
function wantsUrduForSindhi(message, opts = {}) {
  return opts.lang === 'sd' || (!opts.lang && SINDHI_ONLY_LETTERS.test(String(message || '')));
}

function withReplyLanguageNote(message, opts = {}) {
  if (wantsUrduForSindhi(message, opts)) {
    return `${message}\n\n[Note: this visitor writes/speaks Sindhi. Understand it, but write your whole reply in simple Pakistani Urdu in Urdu script (اردو) — not Sindhi, and no Hindi/Devanagari.]`;
  }
  if (opts.lang === 'en') return `${message}\n\n[Note: reply in English only.]`;
  if (opts.lang === 'ur') return `${message}\n\n[Note: reply in Urdu (Urdu script).]`;
  return message;
}

// A price, rent or budget figure in any of the chat languages.
const PRICE_MENTION =
  /(\d[\d.,]*\s*(lakh|lac|lacs|crore|cr|hazar|thousand|لاکھ|لاکه|لک|کروڑ|ڪروڙ|ہزار|هزار))|((lakh|lac|crore|لاکھ|کروڑ|ڪروڙ)\s*(rupees|روپے|روپیہ|رپيا))|(PKR\s*\d)|(\bRs\.?\s*\d)|(\d[\d,]*\s*(روپے|rupees))/i;

const SINDHI_TO_URDU_LETTERS = [
  ['ڪ', 'ک'], ['ڳ', 'گ'], ['ڱ', 'نگ'], ['ڻ', 'ن'], ['ٽ', 'ٹ'], ['ٺ', 'ٹھ'], ['ٿ', 'تھ'],
  ['ڏ', 'ڈ'], ['ڊ', 'ڈ'], ['ڍ', 'ڈھ'], ['ڌ', 'دھ'], ['ڙ', 'ڑ'], ['ڀ', 'بھ'], ['ڄ', 'ج'],
  ['ڃ', 'نج'], ['ڇ', 'چھ'], ['ڦ', 'پھ'], ['۾', 'میں'], ['۽', 'اور'],
];

/** Turns leftover Sindhi spellings in an Urdu reply into Urdu letters ("مڪلي" -> "مکلی"). */
function sindhiLettersToUrdu(text) {
  let out = String(text || '');
  SINDHI_TO_URDU_LETTERS.forEach(([a, b]) => {
    out = out.split(a).join(b);
  });
  // Arabic yeh / heh at word ends -> Urdu forms.
  return out.replace(/ي/g, 'ی').replace(/ك/g, 'ک');
}

/** Removes stray Devanagari (Hindi script) words, keeping an English gloss if given: "फिट (fit)" -> "fit". */
function stripDevanagari(text) {
  return String(text || '')
    .replace(/[\u0900-\u097F]+\s*\(([^)]+)\)/g, '$1')
    .replace(/[\u0900-\u097F]+/g, '')
    .replace(/[ \t]{2,}/g, ' ');
}

async function runAssistant(message, history, user, opts = {}) {
  const systemPrompt = buildSystemPrompt(user, opts);
  const contents = [];
  if (Array.isArray(history)) {
    history.slice(-12).forEach((h) => {
      if (h?.role && h?.text)
        contents.push({
          role: h.role === 'bot' ? 'model' : 'user',
          parts: [{ text: historyText(h) }],
        });
    });
  }
  while (contents.length && contents[0].role !== 'user') contents.shift();
  const cleaned = [];
  contents.forEach((c) => {
    if (!cleaned.length || cleaned[cleaned.length - 1].role !== c.role) cleaned.push(c);
  });
  if (cleaned.length && cleaned[cleaned.length - 1].role === 'user') cleaned.pop();
  cleaned.push({ role: 'user', parts: [{ text: withReplyLanguageNote(message, opts) }] });

  let cards = [];
  let toolsUsed = false;
  let priceGuardUsed = false;
  for (let round = 0; round <= MAX_TOOL_ROUNDS + 1; round++) {
    const data = await callGemini(cleaned, systemPrompt);
    const content = data?.candidates?.[0]?.content;
    const parts = content?.parts || [];
    const calls = parts.filter((p) => p.functionCall);

    if (!calls.length) {
      const text = parts
        .map((p) => p.text || '')
        .join('')
        .trim();
      if (!text) throw new Error('Gemini returned an empty answer');
      // Never let a price reach the visitor unless it came from the database.
      if (!toolsUsed && PRICE_MENTION.test(text)) {
        if (priceGuardUsed) throw new Error('Reply quoted prices without checking listings');
        priceGuardUsed = true;
        cleaned.push({ role: 'model', parts: [{ text }] });
        cleaned.push({
          role: 'user',
          parts: [
            {
              text: '[Check: that answer mentions prices but no listing data was looked up. Do not quote any price, average or range unless a tool returned it. Call the right tool now (search_properties, analyze_budget or get_market_summary), then answer again in the same language using only what it returns. If it returns nothing, say there are no listings for that right now.]',
            },
          ],
        });
        continue;
      }
      return { reply: text, cards };
    }

    toolsUsed = true;
    cleaned.push({ role: 'model', parts });
    const responses = [];
    for (const p of calls) {
      const { name, args } = p.functionCall;
      let result;
      try {
        result = TOOLS[name]
          ? await TOOLS[name](args || {})
          : { response: { error: `Unknown tool ${name}` }, cards: [] };
      } catch (e) {
        console.error(`Chat tool ${name} failed:`, e.message);
        result = { response: { error: 'Database lookup failed' }, cards: [] };
      }
      if (result.cards.length) cards = result.cards;
      responses.push({ functionResponse: { name, response: result.response } });
    }
    cleaned.push({ role: 'user', parts: responses });
  }
  throw new Error('Too many tool rounds');
}

const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

function detectLang(text, prevUser) {
  const urdu =
    /(\b(kya|kia|hai|hain|mujhe|mujhay|chahiye|chahie|chahye|kharid\w*|kiraya|kiray|sasta|saste|mehnga|mehngi|batao|bataein|bataiye|dikhao|dikhaiye|dikhayen|kitna|kitne|kitni|aap|ap|tum|kaisa|kaise|kaisi|theek|thik|acha|achha|shukriya|shukria|salam|assalam\w*|aoa|bhai|zameen|paise|mein|ka|ki|ke|nahi|nahin|jaga|wala|wali|koi|abhi|zara|pehla|pehli|doosra|tasveer|tasveerain|kahan|kidhar|mera|meri|humara)\b)|[؀-ۿऀ-ॿ]/i;
  return urdu.test(text) || (prevUser && urdu.test(prevUser)) ? 'ur' : 'en';
}

function parseBudget(text) {
  const t = text.toLowerCase().replace(/,/g, '');
  const re =
    /(\d+(?:\.\d+)?)\s*(crore|cr|karor|lakh|lakhs|lac|lacs|million|mil|m|hazar|hazaar|thousand|k)?\b/g;
  let m;
  while ((m = re.exec(t))) {
    const n = parseFloat(m[1]);
    const unit = m[2];
    const after = t.slice(m.index + m[0].length).trim();
    if (!unit) {
      if (
        /^(bed|beds|bedroom|bedrooms|bhk|bath|kamra|kamre|marla|sqyd|sq|yard|yards|acre|kanal|number|no)\b/.test(
          after
        )
      )
        continue;
      if (n >= 10000) return n;
      continue;
    }
    if (['crore', 'cr', 'karor'].includes(unit)) return n * 10000000;
    if (['lakh', 'lakhs', 'lac', 'lacs'].includes(unit)) return n * 100000;
    if (['million', 'mil', 'm'].includes(unit)) return n * 1000000;
    return n * 1000;
  }
  return null;
}

async function extractSlots(text) {
  const t = text.toLowerCase();
  const slots = {};
  const budget = parseBudget(t);
  if (budget) slots.budget = budget;
  if (/\b(rent|rented|rental|rentals|kiraya|kiraye|kiray|kirayay|kirae|kirayedar|mahana)\b/.test(t)) slots.purpose = 'rent';
  else if (/\b(buy|sale|purchase|kharid|kharidna|kharidni|khareed|khareedna|khareedni|bechna|bikau)\b/.test(t))
    slots.purpose = 'sale';
  const types = {
    house: /\b(house|houses|ghar|makan|home|homes|villa|bungalow)\b/,
    apartment: /\b(apartment|apartments|flat|flats)\b/,
    plot: /\b(plot|plots|land|zameen|jagah)\b/,
    commercial: /\b(shop|shops|commercial|dukaan|dukan|office|offices)\b/,
    farmhouse: /\b(farm|farms|farmhouse|farmhouses)\b/,
  };
  for (const [k, re] of Object.entries(types))
    if (re.test(t)) {
      slots.property_type = k;
      break;
    }
  const bed = t.match(/(\d+)\s*(?:bed|beds|bedroom|bedrooms|bhk|kamra|kamre)\b/);
  if (bed) slots.min_beds = Number(bed[1]);
  const cities = (await db.query('SELECT name FROM cities')).rows.map((r) => r.name);
  const city = cities.find((c) => t.includes(c.toLowerCase()));
  if (city) slots.city = city;
  return slots;
}

const L = (lang, en, ur) => (lang === 'ur' ? ur : en);
const ASK_EXAMPLE = (lang) =>
  L(lang, '“house under 50 lakh in Thatta”', '“Thatta mein 50 lakh tak ghar”');

function typeWord(type, lang) {
  const en = {
    house: 'houses',
    apartment: 'apartments',
    plot: 'plots',
    commercial: 'commercial properties',
    farmhouse: 'farmhouses',
  };
  const ur = {
    house: 'ghar',
    apartment: 'apartments',
    plot: 'plots',
    commercial: 'commercial properties',
    farmhouse: 'farmhouses',
  };
  return (lang === 'ur' ? ur : en)[type] || L(lang, 'properties', 'properties');
}

function describeCard(c, lang) {
  const bits = [c.type, c.beds ? `${c.beds} ${L(lang, 'bed', 'bed')}` : '', c.area, c.city]
    .filter(Boolean)
    .join(', ');
  return `- ${c.title} — ${c.price_text} (${bits})`;
}

function budgetReply(res, slots, lang, assumedRent) {
  const { meta, cards } = res;
  const a = meta.analysis;
  const what = typeWord(slots.property_type, lang);
  const where = slots.city ? L(lang, ` in ${slots.city}`, ` ${slots.city} mein`) : '';
  const purposeTxt =
    slots.purpose === 'rent'
      ? L(lang, ' for rent', ' kiraye par')
      : slots.purpose === 'sale'
        ? L(lang, ' for sale', ' khareedne ke liye')
        : '';
  const lines = [];

  lines.push(
    L(
      lang,
      `Budget check: **${a.budget_text}** for ${what}${where}${purposeTxt}.` +
        (assumedRent ? ' (That looks like a monthly rent budget, so I checked rentals.)' : ''),
      `Budget check: **${a.budget_text}** — ${what}${where}${purposeTxt}.` +
        (assumedRent ? ' (Yeh monthly kiraye ka budget lag raha hai, is liye rentals dekhe.)' : '')
    )
  );

  if (!meta.total) {
    lines.push(
      L(
        lang,
        'There are no approved listings for that combination right now. Try another city or property type.',
        'Is combination ki abhi koi approved listing nahi hai. Koi aur city ya property type try karein.'
      )
    );
    return lines.join('\n');
  }
  if (meta.within) {
    lines.push(
      L(
        lang,
        `${meta.within} of ${meta.total} listing${meta.total > 1 ? 's' : ''} (${a.share_within_budget_percent}%) fit${meta.within > 1 ? '' : 's'} this budget` +
          (a.cheapest_within === a.highest_within
            ? `, at ${a.cheapest_within}.`
            : `, ranging from ${a.cheapest_within} to ${a.highest_within} (average ${a.average_within}).`),
        `${meta.total} mein se ${meta.within} listing${meta.within > 1 ? 's' : ''} (${a.share_within_budget_percent}%) is budget mein ${meta.within > 1 ? 'aati hain' : 'aati hai'}` +
          (a.cheapest_within === a.highest_within
            ? ` — ${a.cheapest_within} par.`
            : ` — ${a.cheapest_within} se ${a.highest_within} tak (average ${a.average_within}).`)
      )
    );
    lines.push(L(lang, 'Best matches:', 'Behtareen options:'));
    cards.forEach((c) => lines.push(describeCard(c, lang)));
    if (a.next_option_above_budget) {
      lines.push(
        L(
          lang,
          `Want more choice? The next option up is ${a.next_option_above_budget} — about ${a.extra_needed_for_next_option} above your budget.`,
          `Aur choice chahiye? Agla option ${a.next_option_above_budget} ka hai — budget se taqreeban ${a.extra_needed_for_next_option} zyada.`
        )
      );
    }
    const top = cards[0];
    if (top && top.photo_count)
      lines.push(
        L(
          lang,
          `Tap a card for details, or say “show photos of the first one”.`,
          `Card par tap karein, ya kahein “pehle wale ki photos dikhao”.`
        )
      );
  } else if (cards.length) {
    lines.push(
      L(
        lang,
        `Honestly, nothing fits inside that budget. The closest options are a bit above it (the cheapest starts at ${a.next_option_above_budget}, i.e. ${a.extra_needed_for_next_option} more):`,
        `Sach yeh hai ke is budget mein koi listing nahi hai. Sabse qareeb options thode upar hain (sabse sasta ${a.next_option_above_budget} se shuru, yaani ${a.extra_needed_for_next_option} zyada):`
      )
    );
    cards.forEach((c) => lines.push(describeCard(c, lang)));
  }
  return lines.join('\n');
}

async function marketReply(slots, lang) {
  const purpose = slots.purpose === 'rent' ? 'rent' : 'sale';
  const out = await toolMarketSummary({
    city: slots.city,
    property_type: slots.property_type,
    purpose,
  });
  const r = out.response;
  const what = typeWord(slots.property_type, lang);
  const where = slots.city ? L(lang, ` in ${slots.city}`, ` ${slots.city} mein`) : '';
  if (!r.count)
    return L(
      lang,
      `I don't have any approved ${what}${where} listed (${purpose}) right now, so no price data yet.`,
      `Abhi ${what}${where} (${purpose === 'rent' ? 'kiraye' : 'sale'}) ki koi approved listing nahi, is liye price data nahi.`
    );
  return L(
    lang,
    `Here's the market for ${what}${where} (${purpose}), based on ${r.count} real listing${r.count > 1 ? 's' : ''}:\n- Lowest: ${r.lowest}\n- Average: ${r.average}\n- Highest: ${r.highest}\nTell me your budget and I'll check exactly what fits.`,
    `${what}${where} (${purpose === 'rent' ? 'kiraya' : 'sale'}) ka market, ${r.count} asli listing${r.count > 1 ? 's' : ''} ke mutabiq:\n- Sabse kam: ${r.lowest}\n- Average: ${r.average}\n- Sabse zyada: ${r.highest}\nApna budget bataein, main dekhta hoon kya fit hota hai.`
  );
}

function ordinalIndex(t) {
  if (/\b(first|1st|one|pehla|pehli|pehle|1)\b/.test(t)) return 0;
  if (/\b(second|2nd|two|doosra|dusra|doosri|2)\b/.test(t)) return 1;
  if (/\b(third|3rd|three|teesra|teesri|3)\b/.test(t)) return 2;
  if (/\b(fourth|4th|four|chautha|4)\b/.test(t)) return 3;
  if (/\b(fifth|5th|five|panchwa|5)\b/.test(t)) return 4;
  return 0;
}


const GREETING_START = /^(wa alaikum assalam|hi|hello|hey|good (morning|afternoon|evening))\b/i;

// Built-in assistant (used when the AI service is unreachable), spoken in the
// voice of a real Apna Ghar advisor: greets signed-in clients by name, answers
// a greeting and a request in the same message, and suggests a next step.
async function ruleBasedAnswer(message, history, user) {
  const out = await ruleBasedCore(message, history);
  let reply = String(out.reply || '');
  const first = user && user.full_name ? String(user.full_name).trim().split(/\s+/)[0] : '';
  const raw = String(message || '');
  const lang = detectLang(raw);
  const priorUser = (Array.isArray(history) ? history : []).filter((h) => h && h.role === 'user').length;
  const isFirstMessage = priorUser <= 1;

  // Put the client's name into a greeting ("Hi Ali! ...").
  const g = reply.match(GREETING_START);
  if (first && g) {
    reply = `${g[0]} ${first}${reply.slice(g[0].length)}`;
  } else if (/\b(assalam\w*|salam|salaam|aoa)\b/i.test(raw)) {
    // Salam together with a property request: answer the salam first.
    reply = `Wa alaikum assalam${first ? ` ${first}` : ''}! ${reply}`;
  } else if (first && isFirstMessage && !g) {
    reply = `${lang === 'ur' ? 'Ji' : 'Sure'} ${first}, ${reply.charAt(0).toLowerCase()}${reply.slice(1)}`;
  }

  // Listings were shown: close like an agent would, with a next step.
  if (Array.isArray(out.cards) && out.cards.length && !/visit|inquiry|site/i.test(reply)) {
    reply +=
      lang === 'ur'
        ? '\n\nKoi pasand aaye to "View details" khol kar visit ki request ya inquiry bhej dein — main aur options bhi dikha sakta hoon.'
        : '\n\nIf one catches your eye, open "View details" to request a site visit or send an inquiry — or tell me and I will compare them for you.';
  }
  return { reply, cards: out.cards || [] };
}

async function ruleBasedCore(message, history) {
  const raw = message.trim();
  const t = raw
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s.,']/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const hist = Array.isArray(history) ? history : [];
  const prevUsers = hist.filter((h) => h.role === 'user' && h.text).map((h) => String(h.text));
  const before =
    prevUsers.length && prevUsers[prevUsers.length - 1].trim() === raw
      ? prevUsers.slice(0, -1)
      : prevUsers;
  const lang = detectLang(raw, before[before.length - 1]);
  const lastCards =
    [...hist].reverse().find((h) => h.role === 'bot' && Array.isArray(h.cards) && h.cards.length)
      ?.cards || [];
  const words = t.split(' ').filter(Boolean);
  const slots = await extractSlots(raw);
  const hasSlots = Object.keys(slots).length > 0;

  if (/\b(assalam\w*|salam|salaam|aoa|slam)\b/.test(t) && words.length <= 6 && !hasSlots) {
    return {
      reply: pick([
        'Wa alaikum assalam! 😊 Main Apna AI hoon. Aaj kaise madad kar sakta hoon — ghar, plot ya kiraya?',
        'Wa alaikum assalam! Khush aamdeed 🌿 Bataiye, kis qism ki property dhoond rahe hain?',
      ]),
      cards: [],
    };
  }
  if (
    /^(hi+|hello+|hey+|hii+|heya|hola|yo|sup|good (morning|afternoon|evening)|morning|evening)\b/.test(
      t
    ) &&
    words.length <= 5 &&
    !hasSlots
  ) {
    const g = /good morning|morning/.test(t)
      ? 'Good morning'
      : /afternoon/.test(t)
        ? 'Good afternoon'
        : /evening/.test(t)
          ? 'Good evening'
          : /hello/.test(t)
            ? 'Hello'
            : /hey/.test(t)
              ? 'Hey'
              : 'Hi';
    return {
      reply: L(
        lang,
        pick([
          `${g}! 👋 I'm Apna AI. Looking to buy, rent or just exploring? Tell me a budget or an area and I'll find something.`,
          `${g}! 😊 Nice to meet you. What can I help with — a house, a plot, or a rental in Thatta, Makli or Gharo?`,
        ]),
        pick([
          `${g}! 👋 Main Apna AI hoon. Kharidna hai, kiraye par lena hai ya bas dekh rahe hain? Budget ya area bataein.`,
          `${g}! 😊 Bataiye, kaisi property chahiye — ghar, plot ya kiraya?`,
        ])
      ),
      cards: [],
    };
  }
  if (
    /(how are you|how r u|how are u|kaise ho|kaisay ho|kaise hain|kya haal|kia haal|how's it going|how is it going|sab theek)/.test(
      t
    )
  ) {
    return {
      reply: L(
        lang,
        pick([
          "I'm doing great, thanks for asking! 😄 How can I help you with property today?",
          'All good here! 😊 Are you looking to buy, rent or just checking prices?',
        ]),
        pick([
          'Main bilkul theek hoon, shukriya! 😄 Aap batayein, property mein kya madad karun?',
          'Alhamdulillah sab theek! 😊 Aap kharidna chahte hain, kiraya ya sirf rates dekhne hain?',
        ])
      ),
      cards: [],
    };
  }
  if (
    /\b(thanks|thank you|thankyou|thx|ty|shukriya|shukria|mehrbani|jazak\w*)\b/.test(t) &&
    words.length <= 8
  ) {
    return {
      reply: L(
        lang,
        pick([
          "You're welcome! 😊 Anything else — another budget or area to check?",
          'Happy to help! Let me know if you want to compare more options.',
        ]),
        pick([
          'Koi baat nahi! 😊 Aur kuch dekhna ho to bata dein.',
          'Khushi hui madad karke! Koi aur budget ya area dekhna ho to batayein.',
        ])
      ),
      cards: [],
    };
  }
  if (
    /\b(bye|goodbye|allah hafiz|khuda hafiz|see you|tata|good night)\b/.test(t) &&
    words.length <= 6
  ) {
    return {
      reply: L(
        lang,
        'Bye! 👋 Come back any time — good luck with your property search.',
        'Allah hafiz! 👋 Jab chahein wapas aayein — property ki talash mein kamyabi ho.'
      ),
      cards: [],
    };
  }
  if (
    /^(ok|okay|k|kk|alright|fine|cool|nice|great|good|achha|acha|theek hai|thik hai|ji|haan|han|yes|yeah)\.?!?$/.test(
      t
    )
  ) {
    return {
      reply: L(
        lang,
        'Great! 👍 Tell me a budget, area or property type and I will look it up.',
        'Theek hai! 👍 Budget, area ya property type bataein, main dhoondta hoon.'
      ),
      cards: [],
    };
  }
  if (
    /(who are you|what are you|your name|are you (a )?(bot|ai|human|real)|tum kaun|aap kaun|tumhara naam|aap ka naam|apka naam)/.test(
      t
    )
  ) {
    return {
      reply: L(
        lang,
        "I'm Apna AI, the assistant of Apna Ghar Sindh 🏡 I'm connected to the live listings, so I can check prices against your budget, show sizes and photos, and compare areas like Thatta, Makli and Gharo.",
        'Main Apna AI hoon, Apna Ghar Sindh ka assistant 🏡 Main live listings se juda hoon — budget ke mutabiq rates check karta hoon, size aur photos dikhata hoon, aur Thatta, Makli, Gharo jaise areas compare karta hoon.'
      ),
      cards: [],
    };
  }
  if (/(what can you do|help me|\bhelp\b|kya kar sakte|madad)/.test(t) && !hasSlots) {
    return {
      reply: L(
        lang,
        'I can:\n- find properties within your budget (and tell you how well it fits)\n- show size, bedrooms and photos\n- give average prices for an area\n- explain how to list a property or contact an agent\nTry: “house under 50 lakh in Thatta”.',
        'Main yeh kar sakta hoon:\n- budget ke andar properties dhoondna (aur budget ka analysis)\n- size, bedrooms aur photos dikhana\n- kisi area ka average rate batana\n- property list karne ya agent se rabta ka tareeqa batana\nTry karein: “Thatta mein 50 lakh tak ghar”.'
      ),
      cards: [],
    };
  }
  if (/(contact|phone|whatsapp|call|email|number|rabta|raabta)/.test(t) && !hasSlots) {
    return {
      reply: L(
        lang,
        'You can reach the Apna Ghar team on WhatsApp / phone at +92 321 3064640 or by email at mohammadzaman825@gmail.com. For a specific property, use the inquiry button on its page.',
        'Apna Ghar team se WhatsApp / phone +92 321 3064640 par ya email mohammadzaman825@gmail.com par rabta karein. Kisi property ke liye uske page ka inquiry button use karein.'
      ),
      cards: [],
    };
  }
  if (/(agent|dealer|broker)/.test(t) && !hasSlots) {
    return {
      reply: L(
        lang,
        'Verified agents are listed on the Agents page — you can see their profiles, listings and reviews and message them directly. 🤝',
        'Verified agents Agents page par hain — wahan unki profile, listings aur reviews dekh kar seedha message kar sakte hain. 🤝'
      ),
      cards: [],
    };
  }
  if (
    /(add property|list (my|a) property|sell my|post (a )?property|become (an )?agent|bechna hai|apni property|property list)/.test(
      t
    )
  ) {
    return {
      reply: L(
        lang,
        'To list a property, register as a Property Owner or Agent, then use “Add Property”. An admin approves it before it goes live. Buyer accounts can browse, save favourites and send inquiries.',
        'Property list karne ke liye Property Owner ya Agent account banayein, phir “Add Property” use karein. Admin approve karne ke baad woh live hoti hai. Buyer account se browse, favourites aur inquiries ho jati hain.'
      ),
      cards: [],
    };
  }
  if (
    /(which cities|what cities|cities|areas|locations|kahan kahan|konse area|kon se area|kaun se shehar)/.test(
      t
    ) &&
    !hasSlots
  ) {
    const out = await toolListCities();
    const list = out.response.cities.map((c) => `- ${c.name} (${c.approved_listings})`).join('\n');
    return {
      reply: L(
        lang,
        `We cover District Thatta. Approved listings per area:\n${list}`,
        `Hum District Thatta cover karte hain. Har area ki approved listings:\n${list}`
      ),
      cards: [],
    };
  }

  if (
    lastCards.length &&
    /(photo|photos|pic|pics|picture|pictures|image|images|tasveer|tasveerain|detail|details|more about|tell me more|tafseel|mazeed|is ke baare|iske baare|size|area|kitna bada|bedroom|how big)/.test(
      t
    ) &&
    !hasSlots
  ) {
    const target = lastCards[Math.min(ordinalIndex(t), lastCards.length - 1)];
    const out = await toolGetProperty({ id: target.id });
    const card = out.cards[0];
    if (card) {
      const r = out.response;
      const bits = [
        card.type,
        card.beds ? `${card.beds} bed` : '',
        card.baths ? `${card.baths} bath` : '',
        card.area ? `size ${card.area}` : '',
        card.city,
      ]
        .filter(Boolean)
        .join(', ');
      const desc = r.description
        ? `\n${r.description.slice(0, 220)}${r.description.length > 220 ? '…' : ''}`
        : '';
      return {
        reply: L(
          lang,
          `**${card.title}** — ${card.price_text}\n${bits}.${desc}\n${card.images?.length ? `Here ${card.images.length === 1 ? 'is its photo' : `are its ${card.images.length} photos`}:` : 'No extra photos have been uploaded for this one yet.'}`,
          `**${card.title}** — ${card.price_text}\n${bits}.${desc}\n${card.images?.length ? `Yeh uski ${card.images.length} photo${card.images.length > 1 ? 's' : ''} hain:` : 'Is ki abhi koi extra photo upload nahi hui.'}`
        ),
        cards: [card],
      };
    }
  }

  const sortWord =
    /(cheap|cheapest|sasta|saste|lowest|affordable|expensive|luxury|mehnga|mehngi|costly)/.test(t);
  if (hasSlots || sortWord) {
    const isFollowUp =
      words.length <= 4 || /^(and|or|what about|how about|aur|ya|phir|also)\b/.test(t);
    if (isFollowUp && Object.keys(slots).length < 2 && before.length) {
      const ps = await extractSlots(before[before.length - 1]);
      for (const k of Object.keys(ps)) if (slots[k] === undefined) slots[k] = ps[k];
    }
    const wantsAvg =
      /(average|avg|rate|rates|price of|prices|kitne ka|kitni|kitna|how much|cost|qeemat|kimat|market)/.test(
        t
      );
    const cheap = /(cheap|cheapest|sasta|saste|lowest|affordable|kam price)/.test(t);
    const pricey = /(expensive|luxury|mehnga|mehngi|highest|costly|premium)/.test(t);

    if (slots.budget) {
      const res = await toolAnalyzeBudget({
        ...slots,
        max_price: slots.budget,
        budget: slots.budget,
      });
      return {
        reply: budgetReply(
          res,
          { ...slots, purpose: res.meta.purpose },
          lang,
          res.meta.assumed && res.meta.purpose === 'rent'
        ),
        cards: res.cards,
      };
    }
    if (wantsAvg && !cheap && !pricey) return { reply: await marketReply(slots, lang), cards: [] };

    const sort = cheap ? 'price_asc' : pricey ? 'price_desc' : undefined;
    const res = await toolSearchProperties({ ...slots, sort, limit: 4 });
    const what = typeWord(slots.property_type, lang);
    const where = slots.city ? L(lang, ` in ${slots.city}`, ` ${slots.city} mein`) : '';
    if (!res.cards.length) {
      return {
        reply: L(
          lang,
          `I couldn't find approved ${what}${where} right now. Try another area or property type, or tell me your budget and I'll find the closest match.`,
          `Abhi ${what}${where} ki koi approved listing nahi mili. Koi aur area ya type try karein, ya budget bataein — main sabse qareeb option dhoondta hoon.`
        ),
        cards: [],
      };
    }
    const head = cheap
      ? L(lang, 'the most affordable', 'sabse sasti')
      : pricey
        ? L(lang, 'the top-priced', 'sabse mehngi')
        : L(lang, 'some', 'kuch');
    const lines = [
      L(lang, `Here are ${head} ${what}${where}:`, `Yeh rahi ${head} ${what}${where}:`),
      ...res.cards.map((c) => describeCard(c, lang)),
      L(
        lang,
        'Give me a budget and I will tell you which of these actually fit it.',
        'Budget bataein to main bataunga inme se kaun si aapke budget mein aati hai.'
      ),
    ];
    return { reply: lines.join('\n'), cards: res.cards };
  }

  if (/\?$/.test(raw) || words.length > 3) {
    return {
      reply: L(
        lang,
        pick([
          `I'm not sure I got that one — I'm best with property questions. You can ask for a budget check (${ASK_EXAMPLE(lang)}), average prices in an area, or photos of a listing.`,
          `Hmm, that's outside what I can look up. Want me to search the listings instead? Tell me a budget, a city (Thatta, Makli, Gharo…) or a type like house or plot.`,
        ]),
        pick([
          `Yeh baat meri samajh se bahar hai — main property ke sawalon mein behtar hoon. Budget check karwayein (${ASK_EXAMPLE(lang)}), kisi area ka average rate poochen, ya listing ki photos dekhein.`,
          `Hmm, yeh main check nahi kar sakta. Listings dekhni hon to budget, city (Thatta, Makli, Gharo…) ya type (ghar, plot) bataein.`,
        ])
      ),
      cards: [],
    };
  }
  return {
    reply: L(
      lang,
      `Could you tell me a bit more? For example ${ASK_EXAMPLE(lang)}.`,
      `Zara tafseel se bataein? Masalan ${ASK_EXAMPLE(lang)}.`
    ),
    cards: [],
  };
}

// ---------------------------------------------------------------------------
// Saved conversations (signed-in users only; each user sees only their own).
// ---------------------------------------------------------------------------
const MAX_SAVED_CARDS = 5;

function parseCards(text) {
  if (!text) return [];
  try {
    const v = JSON.parse(text);
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

async function ownConversation(userId, id) {
  const convId = parseInt(id, 10);
  if (!convId) return null;
  const { rows } = await db.query(
    'SELECT id, user_id, title, created_at, updated_at FROM ai_conversations WHERE id = ? AND user_id = ?',
    [convId, userId]
  );
  return rows[0] || null;
}

async function loadMessages(conversationId, limit = 200) {
  const { rows } = await db.query(
    `SELECT id, role, body, cards, created_at FROM ai_messages
      WHERE conversation_id = ? ORDER BY id DESC LIMIT ${Number(limit) || 200}`,
    [conversationId]
  );
  return rows.reverse().map((r) => ({
    id: r.id,
    role: r.role,
    text: r.body,
    cards: parseCards(r.cards),
    created_at: r.created_at,
  }));
}

function titleFrom(message) {
  const t = String(message).replace(/\s+/g, ' ').trim();
  return t.length > 60 ? `${t.slice(0, 57)}...` : t || 'New chat';
}

async function sendMessage(req, res, next) {
  try {
    const message = String(req.body.message || '')
      .trim()
      .slice(0, 500);
    if (!message) return res.status(400).json({ success: false, message: 'Message is required' });
    // Optional: language picked in the chat window and whether the visitor used the mic.
    const opts = {
      lang: ['ur', 'en', 'sd'].includes(req.body.lang) ? req.body.lang : null,
      voice: req.body.voice === true,
    };

    const user = req.user || null;
    let conversation = null;
    let history = Array.isArray(req.body.history) ? req.body.history : [];

    if (user) {
      // Signed in: the conversation lives in the database, not in the browser.
      if (req.body.conversation_id) {
        conversation = await ownConversation(user.id, req.body.conversation_id);
        if (!conversation) {
          return res.status(404).json({ success: false, message: 'Conversation not found' });
        }
        history = (await loadMessages(conversation.id, 24)).map((m) => ({
          role: m.role,
          text: m.text,
          cards: m.cards,
        }));
      } else {
        const ins = await db.query('INSERT INTO ai_conversations (user_id, title) VALUES (?, ?)', [
          user.id,
          titleFrom(message),
        ]);
        conversation = { id: ins.insertId };
        history = [];
      }
      await db.query('INSERT INTO ai_messages (conversation_id, role, body) VALUES (?, ?, ?)', [
        conversation.id,
        'user',
        message,
      ]);
    }

    let out = null;
    if (process.env.GEMINI_API_KEY) {
      try {
        out = await runAssistant(message, history, user, opts);
      } catch (err) {
        console.error('Gemini error, using the built-in assistant instead:', err.message);
      }
    }
    if (out) out.reply = stripDevanagari(out.reply);
    if (out && wantsUrduForSindhi(message, opts)) out.reply = sindhiLettersToUrdu(out.reply);
    if (!out) out = await ruleBasedAnswer(message, [...history, { role: 'user', text: message }], user);

    if (user && conversation) {
      await db.query(
        'INSERT INTO ai_messages (conversation_id, role, body, cards) VALUES (?, ?, ?, ?)',
        [
          conversation.id,
          'bot',
          String(out.reply || ''),
          JSON.stringify((out.cards || []).slice(0, MAX_SAVED_CARDS)),
        ]
      );
      await db.query('UPDATE ai_conversations SET updated_at = CURRENT_TIMESTAMP WHERE id = ?', [
        conversation.id,
      ]);
    }

    return res.json({
      success: true,
      reply: out.reply,
      properties: out.cards,
      conversation_id: conversation ? conversation.id : null,
      saved: !!conversation,
    });
  } catch (err) {
    next(err);
  }
}

// GET /api/chat/conversations
async function listConversations(req, res, next) {
  try {
    const { rows } = await db.query(
      `SELECT c.id, c.title, c.created_at, c.updated_at,
              (SELECT COUNT(*) FROM ai_messages m WHERE m.conversation_id = c.id) AS message_count,
              (SELECT m2.body FROM ai_messages m2 WHERE m2.conversation_id = c.id ORDER BY m2.id DESC LIMIT 1) AS last_message
         FROM ai_conversations c
        WHERE c.user_id = ?
        ORDER BY c.updated_at DESC, c.id DESC
        LIMIT 50`,
      [req.user.id]
    );
    res.json({
      success: true,
      data: rows.map((r) => ({
        id: r.id,
        title: r.title,
        created_at: r.created_at,
        updated_at: r.updated_at,
        message_count: Number(r.message_count) || 0,
        last_message: r.last_message ? String(r.last_message).slice(0, 120) : '',
      })),
    });
  } catch (err) {
    next(err);
  }
}

// GET /api/chat/conversations/:id
async function getConversation(req, res, next) {
  try {
    const conv = await ownConversation(req.user.id, req.params.id);
    if (!conv) return res.status(404).json({ success: false, message: 'Conversation not found' });
    const messages = await loadMessages(conv.id);
    res.json({ success: true, data: { id: conv.id, title: conv.title, messages } });
  } catch (err) {
    next(err);
  }
}

// DELETE /api/chat/conversations/:id
async function deleteConversation(req, res, next) {
  try {
    const conv = await ownConversation(req.user.id, req.params.id);
    if (!conv) return res.status(404).json({ success: false, message: 'Conversation not found' });
    await db.query('DELETE FROM ai_conversations WHERE id = ? AND user_id = ?', [conv.id, req.user.id]);
    res.json({ success: true, message: 'Conversation deleted' });
  } catch (err) {
    next(err);
  }
}

// DELETE /api/chat/conversations
async function deleteAllConversations(req, res, next) {
  try {
    await db.query('DELETE FROM ai_conversations WHERE user_id = ?', [req.user.id]);
    res.json({ success: true, message: 'All conversations deleted' });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  sendMessage,
  listConversations,
  getConversation,
  deleteConversation,
  deleteAllConversations,
};
