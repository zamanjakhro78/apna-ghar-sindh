(function () {
  const CHAT_API_BASE = typeof API_BASE !== 'undefined' ? API_BASE : 'http://localhost:5000/api';
  const TOKEN = typeof TOKEN_KEY !== 'undefined' ? TOKEN_KEY : 'ags_token';
  const BOT_ICON = 'assets/images/brand/apna-ai-bot.png';

  // Old shared key (before chats were saved per account) — removed so one
  // person's chat never shows up for the next person on the same browser.
  try {
    sessionStorage.removeItem('apna_ai_history');
  } catch (e) {}

  function currentUser() {
    try {
      if (typeof getCurrentUser === 'function') return getCurrentUser();
      return JSON.parse(localStorage.getItem('ags_user'));
    } catch (e) {
      return null;
    }
  }
  function token() {
    try {
      return localStorage.getItem(TOKEN);
    } catch (e) {
      return null;
    }
  }
  function pref(key, fallback) {
    try {
      const v = localStorage.getItem(key);
      return v === null ? fallback : v;
    } catch (e) {
      return fallback;
    }
  }
  function setPref(key, value) {
    try {
      localStorage.setItem(key, value);
    } catch (e) {}
  }

  const user = token() ? currentUser() : null;
  const signedIn = !!(user && user.id);
  const firstName = signedIn ? String(user.full_name || '').trim().split(/\s+/)[0] : '';

  // Guests keep the chat for this tab only; signed-in users' chats live on the server.
  const GUEST_KEY = 'apna_ai_history_guest';
  const CONV_KEY = signedIn ? `apna_ai_conv_${user.id}` : null;

  // -------------------------------------------------------------------------
  // Languages (all free, browser-native): Urdu, English, Sindhi.
  // -------------------------------------------------------------------------
  const LANGS = {
    // Browsers support different locale codes for the same language (Edge
    // recognises Urdu only as ur-IN, Chrome as ur-PK), so each language lists
    // the codes to try in order; the one that works is remembered.
    auto: { label: 'Auto', stt: ['ur-PK', 'ur-IN'], dir: 'ltr' },
    ur: { label: 'اردو', stt: ['ur-PK', 'ur-IN'], dir: 'rtl' },
    en: { label: 'English', stt: ['en-US', 'en-GB', 'en-IN'], dir: 'ltr' },
    sd: { label: 'سنڌي', stt: ['sd-PK', 'sd-IN', 'sd'], dir: 'rtl' },
  };

  const UI = {
    en: {
      start: 'Start Speaking',
      listening: 'Listening...',
      stop: 'Stop Listening',
      speak: 'Speak Response',
      stopSpeak: 'Stop',
      pause: 'Pause',
      resume: 'Resume',
      speaking: 'Speaking...',
      paused: 'Paused',
      processing: 'Processing...',
      placeholder: 'Type your question...',
      language: 'Language',
      autoRead: 'Read replies aloud',
      noMic: 'Voice input is not supported in this browser. Please type your question, or use Google Chrome or Microsoft Edge.',
      insecure: 'Voice input needs a secure (https) page. Please type your question.',
      denied: 'Microphone access was blocked. Allow the microphone in your browser settings (the lock icon next to the address), then try again.',
      noSpeech: "I didn't hear anything. Tap the microphone and speak again.",
      audioCapture: 'No microphone was found on this device.',
      network: 'Voice recognition could not reach its online service. Please use Google Chrome or Microsoft Edge (Brave, Opera and in-app browsers do not support it), turn off any VPN, check your internet — or type your question.',
      sdNoStt: 'Sindhi voice input is not available in this browser. You can type in Sindhi, or switch the language to Urdu and speak.',
      sdViaUrdu: 'Browsers cannot recognise Sindhi speech yet, so your voice is recognised with the Urdu engine (some Sindhi words may be misheard). Apna AI understands Sindhi and replies in Urdu.',
      micHint: 'Speaking:',
      generic: 'Voice input stopped unexpectedly. Please try again or type your question.',
      noUrVoice: 'No Urdu voice is installed on this device, so this reply cannot be read aloud. Microsoft Edge and Android Chrome usually include one.',
      noSdVoice: 'Sindhi audio is not available on this device. Please read the written reply.',
      sdNoVoiceTry: 'No browser has a Sindhi voice yet. You can listen to Sindhi replies with the Urdu voice: the pronunciation is close but not exact Sindhi.',
      sdUseUrdu: 'Listen with Urdu voice',
      sdUrduTag: 'Sindhi read with the Urdu voice (approximate pronunciation).',
      noEnVoice: 'No English voice is available on this device.',
      noTts: 'Reading replies aloud is not supported in this browser.',
    },
    ur: {
      start: 'بولنا شروع کریں',
      listening: 'آپ کی بات سنی جا رہی ہے',
      stop: 'سننا بند کریں',
      speak: 'جواب سنیں',
      stopSpeak: 'بند کریں',
      pause: 'روکیں',
      resume: 'جاری رکھیں',
      speaking: 'جواب سنایا جا رہا ہے',
      paused: 'رکا ہوا ہے',
      processing: 'جواب تیار ہو رہا ہے…',
      placeholder: 'اپنا سوال لکھیں…',
      language: 'زبان',
      autoRead: 'جواب آواز میں سنائیں',
      noMic: 'اس براؤزر میں آواز سے بات کرنے کی سہولت نہیں ہے۔ براہ کرم سوال لکھیں، یا Google Chrome / Microsoft Edge استعمال کریں۔',
      insecure: 'آواز سے بات کرنے کے لیے محفوظ (https) صفحہ ضروری ہے۔ براہ کرم سوال لکھیں۔',
      denied: 'مائیکروفون کی اجازت نہیں ملی۔ براؤزر کی سیٹنگ (ایڈریس کے ساتھ تالے کا نشان) میں مائیکروفون کی اجازت دیں، پھر دوبارہ کوشش کریں۔',
      noSpeech: 'کوئی آواز سنائی نہیں دی۔ مائیک دبا کر دوبارہ بولیں۔',
      audioCapture: 'اس ڈیوائس پر کوئی مائیکروفون نہیں ملا۔',
      network: 'آواز پہچاننے والی سروس تک رسائی نہیں ہو سکی۔ براہ کرم Google Chrome یا Microsoft Edge استعمال کریں (Brave، Opera اور ایپ کے اندر والے براؤزر یہ سہولت نہیں دیتے)، VPN بند کریں، انٹرنیٹ چیک کریں — یا سوال لکھ دیں۔',
      sdNoStt: 'اس براؤزر میں سندھی آواز کی پہچان دستیاب نہیں۔ آپ سندھی میں لکھ سکتے ہیں، یا زبان اردو کر کے بول سکتے ہیں۔',
      sdViaUrdu: 'براؤزر ابھی سندھی آواز نہیں پہچانتے، اس لیے آپ کی آواز اردو انجن سے پہچانی جا رہی ہے (کچھ سندھی الفاظ غلط سنے جا سکتے ہیں)۔ اپنا اے آئی سندھی سمجھتا ہے اور جواب اردو میں دیتا ہے۔',
      micHint: 'آپ کون سی زبان بول رہے ہیں:',
      generic: 'آواز کی پہچان رک گئی۔ دوبارہ کوشش کریں یا سوال لکھیں۔',
      noUrVoice: 'اس ڈیوائس پر اردو آواز موجود نہیں، اس لیے یہ جواب سنایا نہیں جا سکتا۔ Microsoft Edge اور Android Chrome میں عام طور پر اردو آواز ہوتی ہے۔',
      noSdVoice: 'اس ڈیوائس پر سندھی آواز دستیاب نہیں۔ براہ کرم لکھا ہوا جواب پڑھیں۔',
      sdNoVoiceTry: 'ابھی کسی براؤزر میں سندھی آواز موجود نہیں۔ آپ سندھی جواب اردو آواز میں سن سکتے ہیں: تلفظ قریب ہوگا لیکن بالکل سندھی نہیں۔',
      sdUseUrdu: 'اردو آواز میں سنیں',
      sdUrduTag: 'سندھی جواب اردو آواز میں سنایا جا رہا ہے (تلفظ قریب ہے، بالکل درست نہیں)۔',
      noEnVoice: 'اس ڈیوائس پر انگریزی آواز دستیاب نہیں۔',
      noTts: 'اس براؤزر میں جواب سنانے کی سہولت نہیں ہے۔',
    },
    sd: {
      start: 'ڳالهائڻ شروع ڪريو',
      listening: 'توهان جي ڳالهه ٻڌي پئي وڃي',
      stop: 'ٻڌڻ بند ڪريو',
      speak: 'جواب ٻڌو',
      stopSpeak: 'بند ڪريو',
      pause: 'روڪيو',
      resume: 'جاري رکو',
      speaking: 'جواب ٻڌايو پيو وڃي',
      paused: 'روڪيل آهي',
      processing: 'جواب تيار ٿي رهيو آهي…',
      placeholder: 'پنهنجو سوال لکو…',
      language: 'ٻولي',
      autoRead: 'جواب آواز ۾ ٻڌايو',
      noMic: 'هن برائوزر ۾ آواز سان ڳالهائڻ جي سهولت ناهي. مهرباني ڪري سوال لکو، يا Google Chrome / Microsoft Edge استعمال ڪريو.',
      insecure: 'آواز سان ڳالهائڻ لاءِ محفوظ (https) صفحو ضروري آهي. مهرباني ڪري سوال لکو.',
      denied: 'مائيڪروفون جي اجازت نه ملي. برائوزر جي سيٽنگ ۾ مائيڪروفون جي اجازت ڏيو، پوءِ ٻيهر ڪوشش ڪريو.',
      noSpeech: 'ڪا آواز نه ٻڌي. مائيڪ دٻائي ٻيهر ڳالهايو.',
      audioCapture: 'هن ڊوائيس تي ڪو مائيڪروفون نه مليو.',
      network: 'آواز سڃاڻڻ واري سروس تائين رسائي نه ٿي سگهي. مهرباني ڪري Google Chrome يا Microsoft Edge استعمال ڪريو، VPN بند ڪريو، انٽرنيٽ چيڪ ڪريو — يا سوال لکو.',
      sdNoStt: 'هن برائوزر ۾ سنڌي آواز جي سڃاڻپ موجود ناهي. توهان سنڌي ۾ لکي سگهو ٿا، يا ٻولي اردو ڪري ڳالهائي سگهو ٿا.',
      sdViaUrdu: 'برائوزر اڃا سنڌي آواز نٿا سڃاڻن، تنهن ڪري توهان جي آواز اردو انجڻ سان سڃاتي پئي وڃي (ڪجهه سنڌي لفظ غلط ٻڌا وڃي سگهن ٿا). اپنا اي آءِ سنڌي سمجهي ٿو ۽ جواب اردو ۾ ڏئي ٿو.',
      micHint: 'توهان ڪهڙي ٻولي ڳالهايو ٿا:',
      generic: 'آواز جي سڃاڻپ رڪجي وئي. ٻيهر ڪوشش ڪريو يا سوال لکو.',
      noUrVoice: 'هن ڊوائيس تي اردو آواز موجود ناهي، تنهن ڪري هي جواب ٻڌائي نٿو سگهجي.',
      noSdVoice: 'هن ڊوائيس تي سنڌي آواز موجود ناهي. مهرباني ڪري لکيل جواب پڙهو.',
      sdNoVoiceTry: 'اڃا ڪنهن به برائوزر ۾ سنڌي آواز موجود ناهي. توهان سنڌي جواب اردو آواز ۾ ٻڌي سگهو ٿا: تلفظ ويجهو هوندو پر بلڪل سنڌي نه.',
      sdUseUrdu: 'اردو آواز ۾ ٻڌو',
      sdUrduTag: 'سنڌي جواب اردو آواز ۾ ٻڌايو پيو وڃي (تلفظ ويجهو آهي، بلڪل صحيح ناهي).',
      noEnVoice: 'هن ڊوائيس تي انگريزي آواز موجود ناهي.',
      noTts: 'هن برائوزر ۾ جواب ٻڌائڻ جي سهولت ناهي.',
    },
  };

  let lang = LANGS[pref('apna_ai_lang', 'auto')] ? pref('apna_ai_lang', 'auto') : 'auto';
  let autoRead = pref('apna_ai_autoread', '0') === '1';
  const t = (key) => (UI[lang] || UI.en)[key] || UI.en[key];

  const SR = window.SpeechRecognition || window.webkitSpeechRecognition || null;
  const TTS = 'speechSynthesis' in window && typeof window.SpeechSynthesisUtterance === 'function';

  function welcomeText() {
    if (lang === 'ur') {
      return signedIn
        ? `السلام علیکم ${firstName}! میں اپنا اے آئی ہوں، اپنا گھر کا پراپرٹی ایڈوائزر۔ بتائیں، آپ گھر خریدنا چاہتے ہیں یا کرائے پر لینا؟ بجٹ اور علاقہ بتائیں، میں اصل لسٹنگز دیکھ کر بتاتا ہوں۔ آپ لکھ بھی سکتے ہیں یا مائیک دبا کر بول بھی سکتے ہیں۔`
        : 'السلام علیکم! میں اپنا اے آئی ہوں، اپنا گھر سندھ کا پراپرٹی ایڈوائزر۔ خریدنا ہے یا کرائے پر لینا ہے؟ بجٹ اور علاقہ بتائیں، میں اصل لسٹنگز دیکھ کر بتاتا ہوں۔ آپ لکھ بھی سکتے ہیں یا مائیک دبا کر بول بھی سکتے ہیں۔';
    }
    if (lang === 'sd') {
      return `السلام علیکم${signedIn ? ' ' + firstName : ''}! میں اپنا اے آئی ہوں، اپنا گھر سندھ کا پراپرٹی ایڈوائزر۔ آپ سندھی میں لکھیں یا بولیں، میں سمجھ جاؤں گا اور جواب اردو میں دوں گا۔ بتائیں، گھر خریدنا ہے یا کرائے پر لینا؟ بجٹ اور علاقہ بتائیں۔`;
    }
    return signedIn
      ? `Assalam o Alaikum ${firstName}! 👋 Main *Apna AI* hoon, Apna Ghar ka property advisor. Bataiye, aap kharidna chahte hain ya kiraye par lena? Budget aur area bata dein (masalan “Makli mein 50 lakh tak ghar”), main abhi asli listings check karta hoon. Type karein ya 🎤 mic daba kar bolein. Aap ki saari baat-cheet aap ke account mein save rehti hai.`
      : "Hi! 👋 I'm *Apna AI*, the Apna Ghar Sindh property advisor. Tell me what you're looking for — buy or rent, budget and area (for example “house under 50 lakh in Thatta”) — and I'll check our real listings. Type, or tap 🎤 and speak. English, اردو، Roman Urdu or سنڌي — all welcome 😊";
  }

  let history = [];
  let conversationId = null;

  function loadGuestHistory() {
    try {
      history = JSON.parse(sessionStorage.getItem(GUEST_KEY) || '[]');
    } catch (e) {
      history = [];
    }
  }
  function saveGuestHistory() {
    if (signedIn) return;
    try {
      sessionStorage.setItem(GUEST_KEY, JSON.stringify(history.slice(-20)));
    } catch (e) {}
  }
  function rememberConversation(id) {
    conversationId = id ? Number(id) : null;
    if (!CONV_KEY) return;
    try {
      if (conversationId) localStorage.setItem(CONV_KEY, String(conversationId));
      else localStorage.removeItem(CONV_KEY);
    } catch (e) {}
  }

  async function apiCall(path, options = {}) {
    const headers = { 'Content-Type': 'application/json' };
    const tk = token();
    if (tk) headers.Authorization = `Bearer ${tk}`;
    const res = await fetch(`${CHAT_API_BASE}${path}`, { ...options, headers });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.success === false) {
      const err = new Error(data.message || 'Something went wrong, please try again.');
      err.status = res.status;
      throw err;
    }
    return data;
  }

  function el(tag, cls, html) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (html !== undefined) e.innerHTML = html;
    return e;
  }

  function escapeHtml(str) {
    const d = document.createElement('div');
    d.innerText = str == null ? '' : String(str);
    return d.innerHTML;
  }

  const ICON_HISTORY =
    '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l3 2"/></svg>';
  const ICON_NEW =
    '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>';
  const ICON_TRASH =
    '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 14H6L5 6"/></svg>';
  const ICON_MIC =
    '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="2" width="6" height="12" rx="3"/><path d="M5 10a7 7 0 0 0 14 0"/><path d="M12 17v5"/></svg>';
  const ICON_SPEAKER =
    '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5 6 9H2v6h4l5 4V5z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M19 5a10 10 0 0 1 0 14"/></svg>';
  const ICON_STOP =
    '<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="6" width="12" height="12" rx="2"/></svg>';
  const ICON_PAUSE =
    '<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/></svg>';
  const ICON_PLAY =
    '<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><path d="M7 5v14l12-7z"/></svg>';

  function buildWidget() {
    const root = el('div');
    root.id = 'apna-ai-root';
    root.innerHTML = `
      <div class="apna-ai-window">
        <div class="apna-ai-header">
          <img src="${BOT_ICON}" alt="Apna AI" />
          <div class="apna-ai-header-info">
            <div class="apna-ai-name">Apna AI</div>
            <div class="apna-ai-status">${signedIn ? 'Online · chats saved' : 'Online'}</div>
          </div>
          ${
            signedIn
              ? `<button class="apna-ai-hbtn apna-ai-history-btn" type="button" title="Chat history" aria-label="Chat history">${ICON_HISTORY}</button>
                 <button class="apna-ai-hbtn apna-ai-new-btn" type="button" title="New chat" aria-label="New chat">${ICON_NEW}</button>`
              : ''
          }
          <button class="apna-ai-close" type="button" aria-label="Close">✕</button>
        </div>
        <div class="apna-ai-voicebar">
          <label class="apna-ai-lang">
            <span class="apna-ai-lang-label"></span>
            <select aria-label="Language">
              ${Object.entries(LANGS)
                .map(([k, v]) => `<option value="${k}">${v.label}</option>`)
                .join('')}
            </select>
          </label>
          <label class="apna-ai-autoread" ${TTS ? '' : 'hidden'}>
            <input type="checkbox" />
            <span class="apna-ai-autoread-label"></span>
          </label>
        </div>
        ${
          signedIn
            ? ''
            : `<div class="apna-ai-guest-note">Chats are not saved. <a href="login.html">Log in</a> to keep your conversations.</div>`
        }
        <div class="apna-ai-messages" aria-live="polite"></div>
        <div class="apna-ai-history" hidden>
          <div class="apna-ai-history-head">
            <span>Your conversations</span>
            <button type="button" class="apna-ai-history-clear">Clear all</button>
          </div>
          <div class="apna-ai-history-list"></div>
        </div>
        <div class="apna-ai-chips"></div>
        <div class="apna-ai-player" hidden>
          <span class="apna-ai-player-wave"><i></i><i></i><i></i><i></i></span>
          <span class="apna-ai-player-text"></span>
          <button type="button" class="apna-ai-player-toggle"></button>
          <button type="button" class="apna-ai-player-stop"></button>
        </div>
        <div class="apna-ai-listening" hidden>
          <div class="apna-ai-listening-top">
            <span class="apna-ai-mic-pulse">${ICON_MIC}</span>
            <span class="apna-ai-listening-text"></span>
            <button type="button" class="apna-ai-listening-stop"></button>
          </div>
          <div class="apna-ai-listening-transcript" dir="auto"></div>
          <div class="apna-ai-mic-langs">
            <span class="apna-ai-mic-langs-hint"></span>
            <button type="button" data-k="ur">اردو</button>
            <button type="button" data-k="en">English</button>
            <button type="button" data-k="sd">سنڌي</button>
          </div>
        </div>
        <div class="apna-ai-inputbar">
          <button class="apna-ai-mic" type="button">${ICON_MIC}<span class="apna-ai-mic-badge"></span></button>
          <input type="text" maxlength="500" dir="auto" />
          <button class="apna-ai-send" type="button" aria-label="Send">
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none">
              <path d="M3 12L21 3L14 21L11 13L3 12Z" fill="currentColor"/>
            </svg>
          </button>
        </div>
      </div>
      <button class="apna-ai-launcher" type="button" aria-label="Chat with Apna AI">
        <img src="${BOT_ICON}" alt="Apna AI" />
        <span class="apna-ai-status-dot"></span>
      </button>
      <div class="apna-ai-bubble-hint">${signedIn ? `Hi ${escapeHtml(firstName)}! Need help? 👋` : "Hi! I'm Apna AI 👋"}</div>
    `;
    document.body.appendChild(root);
    return root;
  }

  function scrollToBottom(box) {
    box.scrollTop = box.scrollHeight;
  }

  function cardImage(path) {
    if (!path) return 'assets/images/properties/property-1.jpg';
    if (/^https?:\/\//i.test(path)) return path;
    const base = typeof UPLOADS_BASE !== 'undefined' ? UPLOADS_BASE : '';
    return base + path;
  }

  function renderCards(box, cards) {
    if (!Array.isArray(cards) || !cards.length) return;
    const wrap = el('div', 'apna-ai-cards');
    cards.forEach((p) => {
      const meta = [p.type, p.beds ? p.beds + ' bed' : '', p.area, p.city].filter(Boolean).join(' · ');
      const a = el('a', 'apna-ai-card');
      a.href = p.link;
      const photoBits =
        Array.isArray(p.images) && p.images.length > 1
          ? '<div class="apna-ai-card-thumbs">' +
            p.images
              .slice(0, 5)
              .map(
                (u) =>
                  '<img src="' +
                  escapeHtml(cardImage(u)) +
                  '" alt="" loading="lazy" data-hide-on-error />'
              )
              .join('') +
            '</div>'
          : '';
      a.innerHTML =
        '<img src="' +
        escapeHtml(cardImage(p.image)) +
        '" alt="" loading="lazy" data-fallback="assets/images/properties/property-1.jpg" />' +
        '<div class="apna-ai-card-body"><div class="apna-ai-card-price">' +
        escapeHtml(p.price_text || '') +
        '</div><div class="apna-ai-card-title">' +
        escapeHtml(p.title || '') +
        '</div><div class="apna-ai-card-meta">' +
        escapeHtml(meta) +
        '</div>' +
        photoBits +
        '<span class="apna-ai-card-link">View details &rarr;' +
        (p.photo_count > 1 && !photoBits ? ' · ' + p.photo_count + ' photos' : '') +
        '</span></div>';
      wrap.appendChild(a);
    });
    box.appendChild(wrap);
    scrollToBottom(box);
  }

  function showTyping(box) {
    const tp = el('div', 'apna-ai-typing', '<span></span><span></span><span></span>');
    tp.id = 'apna-ai-typing-indicator';
    box.appendChild(tp);
    scrollToBottom(box);
  }
  function hideTyping(box) {
    const tp = box.querySelector('#apna-ai-typing-indicator');
    if (tp) tp.remove();
  }

  function formatWhen(s) {
    if (!s) return '';
    const d = new Date(String(s).replace(' ', 'T'));
    if (isNaN(d)) return '';
    const now = new Date();
    if (d.toDateString() === now.toDateString()) {
      return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    }
    const opts = { day: 'numeric', month: 'short' };
    if (d.getFullYear() !== now.getFullYear()) opts.year = 'numeric';
    return d.toLocaleDateString([], opts);
  }

  // -------------------------------------------------------------------------
  // Text-to-speech (browser SpeechSynthesis — free, no API key).
  // -------------------------------------------------------------------------
  const SINDHI_LETTERS = /[ڄڃڇڌڏڊڍڙٺٽٿڀڻڦڪڳڱ۾ڦ]/;
  const ROMAN_URDU =
    /\b(hai|hain|mein|main|aap|ap|ka|ki|ke|ko|kya|kia|nahi|nahin|chahiye|ghar|kiraya|kiraye|lakh|lac|crore|bataein|batayein|yeh|woh|aur|bhi|hum|hamare|apke|aapke|liye|wala|wali|zaroor|shukriya|theek)\b/gi;

  /** Which language a piece of text is written in: 'sd' | 'ur' | 'roman' | 'en'. */
  function textLang(text) {
    const s = String(text || '');
    const arabic = (s.match(/[؀-ۿ]/g) || []).length;
    const latin = (s.match(/[A-Za-z]/g) || []).length;
    if (arabic > latin * 0.5) return SINDHI_LETTERS.test(s) ? 'sd' : 'ur';
    const romanHits = (s.match(ROMAN_URDU) || []).length;
    const words = s.split(/\s+/).filter(Boolean).length || 1;
    return romanHits / words > 0.12 ? 'roman' : 'en';
  }

  /** Cleans a reply for speaking: no markdown, emojis, URLs or symbols. */
  function speakableText(text, kind) {
    let s = String(text || '');
    s = s.replace(/https?:\/\/\S+/g, ' ');
    s = s.replace(/\[Listings shown[^\]]*\]/g, ' ');
    s = s.replace(/[*_`#>|~]/g, ' ');
    s = s.replace(/^\s*[-•·]\s+/gm, '');
    s = s.replace(/\p{Extended_Pictographic}|️|‍/gu, ' ');
    s = s.replace(/→|->|&rarr;/g, ' ');
    if (kind === 'ur' || kind === 'sd') {
      const W =
        kind === 'ur'
          ? { cr: 'کروڑ', lac: 'لاکھ', rs: 'روپے', month: 'ماہانہ', yd: 'گز', bed: 'بیڈ روم' }
          : { cr: 'ڪروڙ', lac: 'لک', rs: 'رپيا', month: 'مهينو', yd: 'گز', bed: 'بيڊ روم' };
      s = s.replace(/PKR\s*([\d.,]+)\s*(Crore|Cr)\b/gi, `$1 ${W.cr} ${W.rs}`);
      s = s.replace(/PKR\s*([\d.,]+)\s*(Lac|Lakh)\b/gi, `$1 ${W.lac} ${W.rs}`);
      s = s.replace(/PKR\s*([\d.,]+)/gi, `$1 ${W.rs}`);
      s = s.replace(/\/\s*month/gi, ` ${W.month}`);
      s = s.replace(/\bSq\s?yds?\b|\bSqyd\b/gi, W.yd);
      s = s.replace(/\bbeds?\b/gi, W.bed);
    } else {
      s = s.replace(/PKR\s*([\d.,]+)\s*(Crore|Cr)\b/gi, '$1 crore rupees');
      s = s.replace(/PKR\s*([\d.,]+)\s*(Lac|Lakh)\b/gi, '$1 lakh rupees');
      s = s.replace(/PKR\s*([\d.,]+)/gi, '$1 rupees');
      s = s.replace(/\/\s*month/gi, ' per month');
      s = s.replace(/\bSq\s?yds?\b|\bSqyd\b/gi, 'square yards');
    }
    s = s.replace(/[()]/g, ', ');
    return s.replace(/\s+/g, ' ').trim();
  }

  /** Sindhi letters an Urdu voice does not know -> the nearest Urdu sound. */
  const SINDHI_TO_URDU = [
    ['ڪ', 'ک'], ['ڳ', 'گ'], ['ڱ', 'نگ'], ['ڻ', 'ن'], ['ٽ', 'ٹ'], ['ٺ', 'ٹھ'], ['ٿ', 'تھ'],
    ['ڏ', 'ڈ'], ['ڊ', 'ڈ'], ['ڍ', 'ڈھ'], ['ڌ', 'دھ'], ['ڙ', 'ڑ'], ['ڀ', 'بھ'], ['ڄ', 'ج'],
    ['ڃ', 'نج'], ['ڇ', 'چھ'], ['ڦ', 'پھ'], ['۾', 'میں'], ['۽', 'اور'], ['ي', 'ی'], ['ه', 'ہ'],
  ];
  function sindhiForUrduVoice(text) {
    let out = String(text);
    SINDHI_TO_URDU.forEach(([a, b]) => {
      out = out.split(a).join(b);
    });
    return out;
  }

  /** Splits text into short sentences (long utterances get cut off in Chrome). */
  function chunkText(text, max = 180) {
    const parts = String(text).split(/(?<=[.!?؟۔\n])\s+/);
    const out = [];
    let cur = '';
    parts.forEach((p) => {
      if ((cur + ' ' + p).trim().length > max && cur) {
        out.push(cur.trim());
        cur = p;
      } else {
        cur = (cur + ' ' + p).trim();
      }
      while (cur.length > max) {
        const cut = cur.lastIndexOf(' ', max) > 40 ? cur.lastIndexOf(' ', max) : max;
        out.push(cur.slice(0, cut).trim());
        cur = cur.slice(cut).trim();
      }
    });
    if (cur.trim()) out.push(cur.trim());
    return out.filter(Boolean);
  }

  let voices = [];
  function loadVoices() {
    if (!TTS) return;
    voices = window.speechSynthesis.getVoices() || [];
  }
  if (TTS) {
    loadVoices();
    if (typeof window.speechSynthesis.addEventListener === 'function') {
      window.speechSynthesis.addEventListener('voiceschanged', loadVoices);
    } else {
      window.speechSynthesis.onvoiceschanged = loadVoices;
    }
  }

  /** Closest real voice for a language; null when none exists (no fake substitutes). */
  function pickVoice(kind) {
    loadVoices();
    const by = (prefixes) => {
      for (const p of prefixes) {
        const v = voices.find((x) => String(x.lang).toLowerCase().replace('_', '-').startsWith(p));
        if (v) return v;
      }
      return null;
    };
    if (kind === 'ur') return by(['ur-pk', 'ur-in', 'ur']);
    if (kind === 'sd') return by(['sd-pk', 'sd-in', 'sd']);
    // Roman Urdu is written in English letters: South-Asian English voices pronounce it best.
    if (kind === 'roman') return by(['en-pk', 'en-in', 'en-gb', 'en-us', 'en']);
    return by(['en-us', 'en-gb', 'en-pk', 'en-in', 'en']);
  }

  // -------------------------------------------------------------------------
  // Widget behaviour
  // -------------------------------------------------------------------------
  function init() {
    const root = buildWidget();
    const launcher = root.querySelector('.apna-ai-launcher');
    const closeBtn = root.querySelector('.apna-ai-close');
    const box = root.querySelector('.apna-ai-messages');
    const input = root.querySelector('.apna-ai-inputbar input');
    const sendBtn = root.querySelector('.apna-ai-send');
    const micBtn = root.querySelector('.apna-ai-mic');
    const chips = root.querySelector('.apna-ai-chips');
    const historyPanel = root.querySelector('.apna-ai-history');
    const historyList = root.querySelector('.apna-ai-history-list');
    const historyBtn = root.querySelector('.apna-ai-history-btn');
    const newBtn = root.querySelector('.apna-ai-new-btn');
    const clearAllBtn = root.querySelector('.apna-ai-history-clear');
    const langSelect = root.querySelector('.apna-ai-lang select');
    const langLabel = root.querySelector('.apna-ai-lang-label');
    const autoReadBox = root.querySelector('.apna-ai-autoread input');
    const autoReadLabel = root.querySelector('.apna-ai-autoread-label');
    const listening = root.querySelector('.apna-ai-listening');
    const listeningText = root.querySelector('.apna-ai-listening-text');
    const listeningStop = root.querySelector('.apna-ai-listening-stop');
    const transcriptEl = root.querySelector('.apna-ai-listening-transcript');
    const player = root.querySelector('.apna-ai-player');
    const playerText = root.querySelector('.apna-ai-player-text');
    const playerToggle = root.querySelector('.apna-ai-player-toggle');
    const playerStop = root.querySelector('.apna-ai-player-stop');
    let loadedOnce = false;
    let busy = false;

    const QUICK_REPLIES = {
      en: ['Houses under 60 lakh', 'Plots in Makli', 'Apartments for rent', 'Average plot price in Thatta'],
      ur: ['ساٹھ لاکھ تک گھر', 'مکلی میں پلاٹ', 'کرائے کے لیے فلیٹ', 'ٹھٹہ میں پلاٹ کی اوسط قیمت'],
      sd: ['سٺ لک تائين گهر', 'مڪلي ۾ پلاٽ', 'ڪرائي تي گهر', 'ٺٽي ۾ پلاٽ جي سراسري قيمت'],
    };

    // ---- language & labels -------------------------------------------------
    function applyLabels() {
      langSelect.value = lang;
      langLabel.textContent = t('language');
      autoReadLabel.textContent = t('autoRead');
      autoReadBox.checked = autoRead;
      input.placeholder = t('placeholder');
      micBtn.title = SR ? t('start') : t('noMic');
      if (typeof refreshMicLang === 'function') refreshMicLang();
      micBtn.setAttribute('aria-label', t('start'));
      listeningStop.innerHTML = `${ICON_STOP}<span>${escapeHtml(t('stop'))}</span>`;
      playerStop.innerHTML = `${ICON_STOP}<span>${escapeHtml(t('stopSpeak'))}</span>`;
      root.querySelector('.apna-ai-window').dataset.lang = lang;
      root.querySelectorAll('.apna-ai-speak-btn').forEach((b) => {
        if (!b.classList.contains('is-speaking')) b.innerHTML = `${ICON_SPEAKER}<span>${escapeHtml(t('speak'))}</span>`;
      });
      updatePlayer();
    }

    // ---- messages ------------------------------------------------------------
    let msgSeq = 0;
    function renderMessage(role, text) {
      const cls = role === 'user' ? 'user' : role === 'error' ? 'error' : role === 'notice' ? 'notice' : 'bot';
      const safe = escapeHtml(text)
        .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
        .replace(/\*([^*\n]+)\*/g, '<strong>$1</strong>');
      const msg = el('div', `apna-ai-msg ${cls}`);
      const body = el('div', 'apna-ai-msg-text', safe);
      body.setAttribute('dir', 'auto');
      msg.appendChild(body);
      if (cls === 'bot' && TTS) {
        const id = `m${++msgSeq}`;
        msg.dataset.msgId = id;
        const btn = el('button', 'apna-ai-speak-btn', `${ICON_SPEAKER}<span>${escapeHtml(t('speak'))}</span>`);
        btn.type = 'button';
        btn.addEventListener('click', () => {
          if (speech.id === id) stopSpeaking();
          else speakMessage(id, text, btn);
        });
        msg.appendChild(btn);
      }
      box.appendChild(msg);
      scrollToBottom(box);
      return msg;
    }

    function notice(text) {
      renderMessage('notice', text);
    }

    function renderChips() {
      if (history.some((h) => h.role === 'user')) {
        chips.innerHTML = '';
        return;
      }
      const list = QUICK_REPLIES[lang] || QUICK_REPLIES.en;
      chips.innerHTML = list.map((q) => `<button type="button" class="apna-ai-chip" dir="auto">${escapeHtml(q)}</button>`).join('');
      chips.querySelectorAll('.apna-ai-chip').forEach((chip) => {
        chip.addEventListener('click', () => {
          input.value = chip.textContent;
          handleSend();
        });
      });
    }

    function renderAll() {
      stopSpeaking();
      box.innerHTML = '';
      renderMessage('bot', welcomeText());
      history.forEach((h) => {
        renderMessage(h.role, h.text);
        renderCards(box, h.cards);
      });
      renderChips();
    }

    // ---- speech output ---------------------------------------------------------
    const speech = { id: null, btn: null, queue: [], paused: false };

    function setSpeakBtn(btn, speaking) {
      if (!btn) return;
      btn.classList.toggle('is-speaking', speaking);
      btn.innerHTML = speaking
        ? `${ICON_STOP}<span>${escapeHtml(t('stopSpeak'))}</span>`
        : `${ICON_SPEAKER}<span>${escapeHtml(t('speak'))}</span>`;
    }

    function updatePlayer() {
      const active = !!speech.id;
      player.hidden = !active;
      if (!active) return;
      player.classList.toggle('is-paused', speech.paused);
      playerText.textContent = speech.paused ? t('paused') : t('speaking');
      playerToggle.innerHTML = speech.paused
        ? `${ICON_PLAY}<span>${escapeHtml(t('resume'))}</span>`
        : `${ICON_PAUSE}<span>${escapeHtml(t('pause'))}</span>`;
    }

    function stopSpeaking() {
      if (!TTS) return;
      speech.queue = [];
      try {
        window.speechSynthesis.cancel();
      } catch (e) {}
      setSpeakBtn(speech.btn, false);
      speech.id = null;
      speech.btn = null;
      speech.paused = false;
      updatePlayer();
    }

    let sdTagShown = false;

    /** Notice with a button: "listen to this Sindhi reply with the Urdu voice". */
    function offerUrduVoiceForSindhi(id, text, btn) {
      const msg = renderMessage('notice', t('sdNoVoiceTry'));
      const use = el('button', 'apna-ai-notice-btn', `${ICON_SPEAKER}<span>${escapeHtml(t('sdUseUrdu'))}</span>`);
      use.type = 'button';
      use.addEventListener('click', () => {
        setPref('apna_ai_sd_via_ur', '1'); // remember: read later Sindhi replies the same way
        use.disabled = true;
        speakMessage(id, text, btn);
      });
      msg.appendChild(use);
      scrollToBottom(box);
    }

    function speakMessage(id, text, btn) {
      if (!TTS) {
        notice(t('noTts'));
        return;
      }
      if (speech.id === id) return; // never speak the same reply twice at once
      stopSpeaking();
      const kind = textLang(text);
      let voice = pickVoice(kind);
      let viaUrdu = false;
      if (!voice && kind === 'sd') {
        // No browser ships a Sindhi voice. Offer the Urdu voice openly (opt-in),
        // never as if it were real Sindhi pronunciation.
        const urVoice = pickVoice('ur');
        if (!urVoice) {
          notice(t('noSdVoice'));
          return;
        }
        if (pref('apna_ai_sd_via_ur', '0') !== '1') {
          offerUrduVoiceForSindhi(id, text, btn);
          return;
        }
        voice = urVoice;
        viaUrdu = true;
        if (!sdTagShown) {
          sdTagShown = true;
          notice(t('sdUrduTag'));
        }
      }
      if (!voice) {
        // No real voice for this language: say so instead of faking it.
        notice(kind === 'sd' ? t('noSdVoice') : kind === 'ur' ? t('noUrVoice') : t('noEnVoice'));
        return;
      }
      let spoken = speakableText(text, kind);
      if (viaUrdu) spoken = sindhiForUrduVoice(spoken); // after units are added, so they are converted too
      const chunks = chunkText(spoken);
      if (!chunks.length) return;
      speech.id = id;
      speech.btn = btn;
      speech.queue = chunks;
      speech.paused = false;
      setSpeakBtn(btn, true);
      updatePlayer();

      const next = () => {
        if (speech.id !== id) return;
        const part = speech.queue.shift();
        if (!part) {
          stopSpeaking();
          return;
        }
        const u = new SpeechSynthesisUtterance(part);
        u.voice = voice;
        u.lang = voice.lang;
        u.rate = kind === 'en' ? 1 : 0.95;
        u.onend = () => next();
        u.onerror = (e) => {
          if (e.error !== 'interrupted' && e.error !== 'canceled') console.warn('Speech error:', e.error);
          if (speech.id === id) stopSpeaking();
        };
        window.speechSynthesis.speak(u);
      };
      next();
    }

    playerToggle.addEventListener('click', () => {
      if (!speech.id) return;
      if (speech.paused) {
        window.speechSynthesis.resume();
        speech.paused = false;
      } else {
        window.speechSynthesis.pause();
        speech.paused = true;
      }
      updatePlayer();
    });
    playerStop.addEventListener('click', stopSpeaking);

    // ---- speech input ------------------------------------------------------------
    // The browser recognises ONE language at a time, so the mic always shows
    // which language it is listening in and lets the visitor switch it.
    let recognition = null;
    let isListening = false;
    let finalTranscript = '';
    let micLang = 'ur-PK';
    let micKey = 'ur';
    let switching = false;
    let sdNoticeShown = false;
    const micBadge = micBtn.querySelector('.apna-ai-mic-badge');
    const micLangBtns = root.querySelectorAll('.apna-ai-mic-langs button');
    const micHint = root.querySelector('.apna-ai-mic-langs-hint');
    const BADGE = { ur: 'UR', en: 'EN', sd: 'SD' };

    /** Language the mic listens in: the chosen language, or in Auto the last one used. */
    function currentMicKey() {
      if (lang !== 'auto') return lang;
      const saved = pref('apna_ai_mic_auto', '');
      if (BADGE[saved]) return saved;
      const lastUser = [...history].reverse().find((h) => h.role === 'user' && h.text);
      if (lastUser) {
        const k = textLang(lastUser.text);
        return k === 'en' ? 'en' : k === 'sd' ? 'sd' : 'ur';
      }
      return 'ur';
    }

    function refreshMicLang() {
      const k = isListening ? micKey : currentMicKey();
      micBadge.textContent = BADGE[k];
      micHint.textContent = t('micHint');
      micLangBtns.forEach((b) => b.classList.toggle('is-active', b.dataset.k === k));
    }

    function setListeningUI(on) {
      isListening = on;
      listening.hidden = !on;
      micBtn.classList.toggle('is-listening', on);
      listeningText.textContent = t('listening');
      if (!on) transcriptEl.textContent = '';
      refreshMicLang();
    }

    function micError(code) {
      if (code === 'aborted') return;
      if (code === 'not-allowed' || code === 'service-not-allowed') notice(t('denied'));
      else if (code === 'language-not-supported') notice(micKey === 'sd' ? t('sdNoStt') : t('generic'));
      else if (code === 'no-speech') notice(t('noSpeech'));
      else if (code === 'audio-capture') notice(t('audioCapture'));
      else if (code === 'network') notice(t('network'));
      else notice(t('generic'));
    }

    /** Recognition codes to try, the last one that worked first. Sindhi falls back to the Urdu engine. */
    function sttCandidates(k) {
      let list = LANGS[k].stt.slice();
      if (k === 'sd') list = list.concat(LANGS.ur.stt);
      const ok = pref(`apna_ai_stt_${k}`, '');
      if (ok && list.includes(ok)) {
        list.splice(list.indexOf(ok), 1);
        list.unshift(ok);
      }
      return list;
    }

    function startListening(candidates) {
      if (!SR) {
        notice(t('noMic'));
        return;
      }
      if (!window.isSecureContext) {
        notice(t('insecure'));
        return;
      }
      const retry = Array.isArray(candidates);
      if (busy || (isListening && !retry)) return;
      if (!retry) {
        stopSpeaking();
        micKey = currentMicKey();
        candidates = sttCandidates(micKey);
        finalTranscript = '';
      }
      micLang = candidates[0];
      if (micKey === 'sd' && micLang.startsWith('ur') && !sdNoticeShown) {
        sdNoticeShown = true;
        notice(t('sdViaUrdu')); // be honest: Sindhi is heard through the Urdu engine
      }
      let gotResult = false;
      let unsupported = false;
      try {
        recognition = new SR();
      } catch (e) {
        notice(t('noMic'));
        return;
      }
      recognition.lang = micLang;
      recognition.interimResults = true;
      recognition.continuous = false;
      recognition.maxAlternatives = 1;

      recognition.onresult = (e) => {
        gotResult = true;
        setPref(`apna_ai_stt_${micKey}`, micLang); // this code works here: use it first next time
        let interim = '';
        for (let i = e.resultIndex; i < e.results.length; i++) {
          const r = e.results[i];
          if (r.isFinal) finalTranscript += r[0].transcript;
          else interim += r[0].transcript;
        }
        transcriptEl.textContent = (finalTranscript + ' ' + interim).trim();
      };
      recognition.onerror = (e) => {
        if (switching) return;
        // Edge/Chrome report an unsupported code as "network" or
        // "language-not-supported": try the next code for the same language.
        if (!gotResult && (e.error === 'network' || e.error === 'language-not-supported') && candidates.length > 1) {
          unsupported = true;
          return;
        }
        gotResult = true; // the error explains itself
        setListeningUI(false);
        micError(e.error);
      };
      recognition.onend = () => {
        recognition = null;
        if (switching) {
          // The visitor picked another language while listening: start again in it.
          switching = false;
          finalTranscript = '';
          transcriptEl.textContent = '';
          candidates = sttCandidates(micKey);
          startListening(candidates);
          return;
        }
        if (unsupported) {
          startListening(candidates.slice(1)); // keep the listening panel open
          return;
        }
        const wasListening = isListening;
        setListeningUI(false);
        const said = finalTranscript.trim();
        if (said) {
          input.value = said;
          handleSend({ voice: true, spokenLang: micKey });
        } else if (wasListening && !gotResult) {
          micError('no-speech');
        }
      };

      try {
        recognition.start();
        setListeningUI(true);
      } catch (e) {
        setListeningUI(false);
        micError('generic');
      }
    }

    /** Switch the listening language (while listening it restarts in the new one). */
    function chooseMicLang(k) {
      if (lang === 'auto') setPref('apna_ai_mic_auto', k);
      else {
        lang = k;
        setPref('apna_ai_lang', lang);
        applyLabels();
        renderChips();
      }
      micKey = k;
      refreshMicLang();
      if (isListening && recognition) {
        switching = true;
        try {
          recognition.abort();
        } catch (e) {
          switching = false;
        }
      }
    }
    micLangBtns.forEach((b) => b.addEventListener('click', () => chooseMicLang(b.dataset.k)));

    function stopListening() {
      if (recognition) {
        try {
          recognition.stop(); // keeps what was said so far and sends it
        } catch (e) {}
      }
    }

    if (!SR) micBtn.classList.add('is-unsupported');
    micBtn.addEventListener('click', () => (isListening ? stopListening() : startListening()));
    listeningStop.addEventListener('click', stopListening);

    // ---- history panel ----------------------------------------------------------
    function showChat() {
      historyPanel.hidden = true;
      box.hidden = false;
      chips.hidden = false;
      if (historyBtn) historyBtn.classList.remove('is-active');
    }

    function startNewChat() {
      history = [];
      rememberConversation(null);
      showChat();
      renderAll();
      input.focus();
    }

    async function openConversation(id) {
      try {
        const { data } = await apiCall(`/chat/conversations/${id}`);
        history = (data.messages || []).map((m) => ({ role: m.role, text: m.text, cards: m.cards }));
        rememberConversation(data.id);
      } catch (err) {
        history = [];
        rememberConversation(null);
      }
      showChat();
      renderAll();
    }

    async function showHistory() {
      if (!historyPanel.hidden) {
        showChat();
        return;
      }
      box.hidden = true;
      chips.hidden = true;
      historyPanel.hidden = false;
      historyBtn.classList.add('is-active');
      historyList.innerHTML = '<div class="apna-ai-history-empty">Loading…</div>';
      try {
        const { data } = await apiCall('/chat/conversations');
        if (!data.length) {
          historyList.innerHTML =
            '<div class="apna-ai-history-empty">No saved chats yet. Ask me anything and it will be saved here.</div>';
          return;
        }
        historyList.innerHTML = '';
        data.forEach((c) => {
          const row = el('div', 'apna-ai-history-item' + (c.id === conversationId ? ' is-current' : ''));
          row.innerHTML = `
            <button type="button" class="apna-ai-history-open">
              <span class="apna-ai-history-title" dir="auto">${escapeHtml(c.title)}</span>
              <span class="apna-ai-history-meta">${escapeHtml(formatWhen(c.updated_at))} · ${c.message_count} messages</span>
            </button>
            <button type="button" class="apna-ai-history-del" title="Delete chat" aria-label="Delete chat">${ICON_TRASH}</button>`;
          row.querySelector('.apna-ai-history-open').addEventListener('click', () => openConversation(c.id));
          row.querySelector('.apna-ai-history-del').addEventListener('click', async (e) => {
            e.stopPropagation();
            if (!confirm('Delete this chat? This cannot be undone.')) return;
            try {
              await apiCall(`/chat/conversations/${c.id}`, { method: 'DELETE' });
              if (c.id === conversationId) {
                history = [];
                rememberConversation(null);
                renderAll();
              }
              row.remove();
              if (!historyList.children.length) {
                historyList.innerHTML = '<div class="apna-ai-history-empty">No saved chats yet.</div>';
              }
            } catch (err) {
              alert(err.message);
            }
          });
          historyList.appendChild(row);
        });
      } catch (err) {
        historyList.innerHTML = `<div class="apna-ai-history-empty">${escapeHtml(err.message)}</div>`;
      }
    }

    async function loadInitial() {
      if (loadedOnce) return;
      loadedOnce = true;
      if (signedIn) {
        let saved = null;
        try {
          saved = localStorage.getItem(CONV_KEY);
        } catch (e) {}
        if (saved) {
          await openConversation(saved);
          return;
        }
        history = [];
      } else {
        loadGuestHistory();
      }
      renderAll();
    }

    function toggleOpen() {
      root.classList.toggle('apna-ai-open');
      if (root.classList.contains('apna-ai-open')) {
        loadInitial();
        setTimeout(() => input.focus(), 200);
        scrollToBottom(box);
      } else {
        stopListening();
        stopSpeaking();
      }
    }

    launcher.addEventListener('click', toggleOpen);
    closeBtn.addEventListener('click', toggleOpen);
    if (historyBtn) historyBtn.addEventListener('click', showHistory);
    if (newBtn) newBtn.addEventListener('click', startNewChat);
    if (clearAllBtn)
      clearAllBtn.addEventListener('click', async () => {
        if (!confirm('Delete ALL your saved chats? This cannot be undone.')) return;
        try {
          await apiCall('/chat/conversations', { method: 'DELETE' });
          startNewChat();
        } catch (err) {
          alert(err.message);
        }
      });

    langSelect.addEventListener('change', () => {
      lang = langSelect.value;
      setPref('apna_ai_lang', lang);
      stopSpeaking();
      applyLabels();
      // Refresh the welcome line and suggestions in the new language.
      const first = box.querySelector('.apna-ai-msg.bot .apna-ai-msg-text');
      if (first && !history.length) renderAll();
      else renderChips();
    });
    autoReadBox.addEventListener('change', () => {
      autoRead = autoReadBox.checked;
      setPref('apna_ai_autoread', autoRead ? '1' : '0');
      if (!autoRead) stopSpeaking();
    });

    applyLabels();
    // Welcome shows straight away; saved history loads when the chat is opened.
    renderMessage('bot', welcomeText());
    renderChips();

    async function handleSend(opts = {}) {
      const text = input.value.trim();
      if (!text || busy) return; // no duplicate requests while one is running
      busy = true;
      await loadInitial();
      showChat();
      stopSpeaking();

      renderMessage('user', text);
      history.push({ role: 'user', text });
      saveGuestHistory();

      input.value = '';
      chips.innerHTML = '';
      sendBtn.disabled = true;
      micBtn.disabled = true;
      showTyping(box);

      try {
        const replyLang = opts.voice && opts.spokenLang ? opts.spokenLang : lang === 'auto' ? undefined : lang;
        const extra = { lang: replyLang, voice: !!opts.voice };
        const body = signedIn
          ? { message: text, conversation_id: conversationId || undefined, ...extra }
          : { message: text, history: history.slice(-12), ...extra };
        const data = await apiCall('/chat/message', { method: 'POST', body: JSON.stringify(body) });
        hideTyping(box);
        const cards = data.properties || [];
        const msg = renderMessage('bot', data.reply);
        renderCards(box, cards);
        history.push({ role: 'bot', text: data.reply, cards: cards.slice(0, 5) });
        if (data.conversation_id) rememberConversation(data.conversation_id);
        saveGuestHistory();
        if ((opts.voice || autoRead) && TTS && msg.dataset.msgId) {
          speakMessage(msg.dataset.msgId, data.reply, msg.querySelector('.apna-ai-speak-btn'));
        }
      } catch (err) {
        hideTyping(box);
        if (err.status === 404 && signedIn) rememberConversation(null);
        renderMessage('error', err.message || 'Could not connect to the server.');
      } finally {
        busy = false;
        sendBtn.disabled = false;
        micBtn.disabled = false;
        input.focus();
      }
    }

    sendBtn.addEventListener('click', () => handleSend());
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') handleSend();
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
