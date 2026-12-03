# Apna Ghar Sindh

A full-stack real estate platform for District Thatta, Sindh (Thatta, Makli, Gharo, Gujjo, Ghorabari).
Buyers browse and save listings, owners and agents publish them, and an admin approves and manages
everything. Includes an AI assistant (Apna AI) that answers from the live listings database.

## Tech stack

| Layer    | Technology                                                        |
| -------- | ----------------------------------------------------------------- |
| Frontend | HTML, CSS, vanilla JavaScript (mobile-first)                      |
| Backend  | Node.js, Express 5, JWT authentication                            |
| Database | MySQL 8.0.16+                                                     |
| Services | Gemini (chatbot), SMTP email (sign-up OTP), Google Sign-In (optional) |

## Project structure

```
apna-ghar-fullstack/
├── backend/
│   ├── config/          Database connection pool
│   ├── controllers/     Request handlers (auth, properties, agents, admin, chat, ...)
│   ├── database/
│   │   ├── schema.sql   Base schema and seed data
│   │   └── migrations/  Incremental changes, applied in numeric order
│   ├── middleware/      JWT auth, file upload, error handling
│   ├── routes/          Express routers mounted under /api
│   ├── scripts/         create-admin.js
│   ├── tests/           End-to-end API checks
│   ├── uploads/         User-uploaded images (not committed)
│   ├── utils/           Mailer, validation, schema and admin bootstrap
│   ├── .env.example
│   └── server.js        Application entry point
└── frontend/
    ├── assets/images/   brand, pages, properties, placeholders
    ├── css/             style, components, admin, chatbot
    ├── js/
    │   ├── core/        api, main, panel-common (shared by every page)
    │   ├── components/  chatbot widget
    │   └── pages/       one script per page
    └── *.html           Pages
```

## Getting started

### 1. Create the database

```bash
mysql -u root -p -e "CREATE DATABASE apna_ghar_sindh CHARACTER SET utf8mb4;"
cd backend
mysql -u root -p apna_ghar_sindh < database/schema.sql
mysql -u root -p apna_ghar_sindh < database/migrations/002_dashboard_features.sql
mysql -u root -p apna_ghar_sindh < database/migrations/003_business_model.sql
mysql -u root -p apna_ghar_sindh < database/migrations/004_email_verification.sql
mysql -u root -p apna_ghar_sindh < database/migrations/005_admin_control.sql
mysql -u root -p apna_ghar_sindh < database/migrations/006_email_otp_and_owner_role.sql
```

### 2. Configure the environment

```bash
cp .env.example .env
```

| Variable                                          | Purpose                                                           |
| ------------------------------------------------- | ----------------------------------------------------------------- |
| `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD` | MySQL connection                                          |
| `JWT_SECRET`                                      | Long random string used to sign login tokens                      |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM` | Sends the sign-up verification code (for Gmail, use an App Password) |
| `OTP_DEV_CONSOLE`                                 | `true` prints the OTP in the server console instead of emailing (development only) |
| `GEMINI_API_KEY`, `GEMINI_MODEL`                  | Apna AI chatbot (free key: https://aistudio.google.com/app/apikey) |
| `GOOGLE_CLIENT_ID`                                | Enables "Continue with Google" (optional)                         |
| `CLIENT_ORIGIN`                                   | Comma-separated origins allowed by CORS                           |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `ADMIN_NAME`     | Administrator account, created on every start-up if missing       |
| `ADMIN_FORCE_PASSWORD`                            | `true` resets the existing admin's password to `ADMIN_PASSWORD`   |

The chatbot also works without a Gemini key: it falls back to answering directly from the database.

### 3. Run

```bash
cd backend
npm install
npm start
```

Open http://localhost:5000. One server serves both the API (`/api`) and the frontend.

## Administrator account

Set `ADMIN_EMAIL` and `ADMIN_PASSWORD` in `backend/.env` and start the server. The account is created
(or promoted to admin and activated) automatically, then sign in at `/login.html`; admins are taken
to `/admin.html`.

- **Change the password:** from the dashboard (Profile, Change Password), or set a new
  `ADMIN_PASSWORD` together with `ADMIN_FORCE_PASSWORD=true`, restart once, then set the flag back to `false`.
- **Alternative:** `npm run create-admin -- "Full Name" admin@example.com` prompts for a password
  (minimum 10 characters).
- Other users, roles and statuses are managed in the admin panel under Users.

## Features

- **Accounts:** email OTP sign-up, JWT login, optional Google Sign-In, roles for buyer, owner, agent and admin
- **Listings:** search, filters, sorting and pagination, image gallery, view counter, approval workflow,
  paid "featured" boosts with automatic expiry
- **Buyers:** favourites, saved searches, notifications, inquiries
- **Agents:** public directory, profiles, reviews and ratings, verification badge, subscription plans,
  lead pipeline (New, Contacted, Visit Scheduled, Negotiation, Deal Closed, Cancelled)
- **Admin panel:** dashboard statistics, approvals, full property, user, agent, city and plan management,
  review moderation, inquiries, revenue report
- **Apna AI:** conversational assistant with budget analysis, listing sizes and photos, in English or Roman Urdu
- **Security:** helmet, rate limiting, bcrypt hashing, role-based access control, upload validation

## Pages

| Page                                 | Description                                  |
| ------------------------------------ | -------------------------------------------- |
| `index.html`                         | Home with featured listings and search       |
| `properties.html`, `property-detail.html` | Listings and listing detail             |
| `cities.html`, `agents.html`, `agent-detail.html` | Areas and agent directory       |
| `about.html`, `contact.html`         | Information and contact form                 |
| `login.html`, `register.html`        | Authentication                               |
| `dashboard.html`                     | Buyer and owner dashboard                    |
| `agent-panel.html`                   | Agent panel                                  |
| `admin.html`                         | Admin panel                                  |
| `add-property.html`                  | Create or edit a listing                     |

## API overview

All endpoints are under `/api`: `auth`, `properties`, `agents`, `cities`, `inquiries`, `favorites`,
`saved-searches`, `notifications`, `subscriptions`, `chat` and `admin`. `GET /api/health` reports server status.

## Tests

The end-to-end checks create and delete records, so run them only against a test database:

```bash
BASE=http://localhost:5055/api ADMIN_EMAIL=... ADMIN_PASSWORD=... npm test
```

## Notes

- Migration `003` uses `ALTER TABLE ... DROP CHECK`, which requires MySQL 8.0.16+ (not MariaDB).
- The seed properties use placeholder photos from Lorem Picsum. Replace them with real photos before launch.
- Never commit `backend/.env`.
