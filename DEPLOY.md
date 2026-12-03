# Apna Ghar Sindh — Live karne ki guide

Yeh project ab live hone ke liye tayyar hai. Neeche do raaste hain:

- **A. Railway** (asli hosting, ek mahine ke liye)
- **B. Cloudflare Tunnel** (aapke laptop se, presentation ke din backup)

> Free plans ki shartein badalti rehti hain. Sign up se pehle Railway ki website par trial/credit dekh lein.

---

## Pehle se kya tayyar hai

| Kaam | Kahan |
|---|---|
| Hosting proxy ke peeche har visitor ki asli IP (login lock ka masla khatam) | `backend/server.js` (`trust proxy`) |
| University Wi-Fi par sab ek IP: limits barhayi, login lock ab **IP + email** par | `backend/server.js`, `backend/routes/authRoutes.js` |
| Online database ka ek link (`DATABASE_URL`) ya `DB_*`, SSL aur Pakistan time | `backend/config/db.js` |
| Photos aur receipts ek pakki jagah (`STORAGE_DIR`). Pehli dafa project ki photos khud copy hoti hain | `backend/middleware/upload.js` |
| SMTP block ho to email Brevo API se | `backend/utils/mailer.js` |
| `/api/health` database bhi check karta hai | `backend/server.js` |
| Root `package.json`: host `npm install` aur `npm start` se chala leta hai | `package.json` |
| Live settings ka template | `backend/.env.production.example` |
| Database export / import scripts | `npm run db:export`, `npm run db:import` (backend folder mein) |
| Database ki taaza copy | `backend/database/exports/apnaghar-2026-12-04.sql` (**private file, kisi ko na dein**) |

---

## A. Railway par live karna

### 1. GitHub par code daalein
1. github.com par **private** repository banayein (maslan `apna-ghar-sindh`).
2. Is folder ko us repo mein push karein. `.gitignore` pehle se `.env`, receipts aur database exports ko bahar rakhta hai. Listing photos (`backend/uploads`) jaan boojh kar repo mein jaati hain.

### 2. Railway project
1. railway.app → GitHub se login → **New Project → Deploy from GitHub repo** → apna repo.
2. Usi project mein **+ New → Database → MySQL**.
3. App service → **Settings → Volumes → Add Volume**, mount path: `/data`.
4. App service → **Settings → Networking → Generate Domain**. Is se link milega, jaise `https://apna-ghar-sindh.up.railway.app`.
5. (Optional) **Settings → Healthcheck Path**: `/api/health`.

### 3. Variables (App service → Variables)
`backend/.env.production.example` kholein aur har value bharein. Sab se zaroori:

```
NODE_ENV=production
APP_URL=https://<aapka-link>.up.railway.app
CLIENT_ORIGIN=https://<aapka-link>.up.railway.app
DATABASE_URL=${{MySQL.MYSQL_URL}}
STORAGE_DIR=/data
TZ=Asia/Karachi
DB_TIME_ZONE=+05:00
JWT_SECRET=<naya lamba random secret>
ADMIN_EMAIL=...
ADMIN_PASSWORD=<mazboot password>
GEMINI_API_KEY=...
GOOGLE_CLIENT_ID=...
SMTP_... ya BREVO_API_KEY=...
PAYMENT_ACCOUNTS=...
```

Naya JWT secret banane ke liye:
```powershell
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

### 4. Database ka data online daalna
Railway → MySQL service → **Variables / Connect** se `MYSQL_PUBLIC_URL` copy karein. Phir apne laptop par:
```powershell
cd "D:\apna ghar Website\backend"
```
```powershell
npm run db:export
```
```powershell
$env:DATABASE_URL="<MYSQL_PUBLIC_URL yahan>"; npm run db:import -- database/exports/apnaghar-2026-12-04.sql
```
Script pehle target dikhayega. Sahi ho to wahi command aakhir mein ` --yes` laga kar dobara chalayein.
Agar SSL ka error aaye to `$env:DB_SSL="true";` bhi saath laga dein.

> `db:import` target database ke **saare tables badal deta hai**. Ise kabhi apne local database par na chalayein.

Import ke baad Railway mein app service ko ek dafa **Restart** karein, taake server naye data ke saath shuru ho.

### 5. Google Sign-In
Google Cloud Console → APIs & Services → Credentials → apna OAuth Client →
**Authorized JavaScript origins** mein live link add karein (`https://<aapka-link>.up.railway.app`).

### 6. Email check
Live site par ek naya account banayein. Agar verification code **nahi** aata (free plan SMTP block karta ho):
1. brevo.com par free account → **Senders** mein apna email verify karein.
2. **SMTP & API → API keys** se key banayein.
3. Railway Variables mein `BREVO_API_KEY=<key>` aur `MAIL_FROM=Apna Ghar <verified-email>` daalein. Server khud restart ho jaayega.

### 7. Live hone ke baad check-list
- [ ] Home page, Properties, Agents, Contact (map) khulte hain
- [ ] Listing ki photos dikhti hain
- [ ] Admin login → Dashboard ke charts, Payment Requests, Announcements
- [ ] Naya user signup → email code aata hai
- [ ] Agent → plan payment receipt upload → admin approve
- [ ] Apna AI chatbot jawab deta hai
- [ ] Mobile par bhi check karein

---

## B. Backup: Cloudflare Tunnel (laptop se, bilkul free)

Presentation ke din agar online hosting mein masla ho to:
```powershell
winget install --id Cloudflare.cloudflared
```
`backend/.env` mein `TRUST_PROXY=1` add karein, phir server chalayein (`npm run dev`) aur doosri window mein:
```powershell
cloudflared tunnel --url http://localhost:5000
```
Yeh ek `https://....trycloudflare.com` link dega. Woh link kisi ko bhi de sakte hain.
- Link sirf tab tak chalta hai jab tak laptop aur internet on hain.
- Har dafa naya link milta hai, is liye Google Sign-In is par nahi chalega. Email/password login chalega.
- Kaam khatam hone ke baad `TRUST_PROXY=1` wapas hata dein.
