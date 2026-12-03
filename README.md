# Apna Ghar Sindh

A real estate website for District Thatta, Sindh (Thatta, Makli and Gharo). Buyers search and save
listings, owners and agents publish them, and an admin approves and manages everything. The site also
includes Apna AI, a property assistant that answers from the live listings.

## Tech stack

| Layer    | Technology                                       |
| -------- | ------------------------------------------------ |
| Frontend | HTML, CSS, JavaScript                            |
| Backend  | Node.js, Express, JWT authentication             |
| Database | MySQL 8                                          |
| Services | Gemini API, SMTP or Brevo email, Google Sign-In  |

## Project structure

```
apna-ghar-sindh/
├── backend/
│   ├── config/          Database connection
│   ├── controllers/     Request handlers
│   ├── database/        schema.sql
│   ├── middleware/      Auth, file upload, error handling
│   ├── routes/          API routes under /api
│   ├── scripts/         Admin account, database export and import
│   ├── tests/           API tests
│   ├── uploads/         Listing photos
│   ├── utils/           Email, validation, plans, schema setup
│   └── server.js
└── frontend/
    ├── assets/          Images and hero animation frames
    ├── css/
    ├── js/
    │   ├── core/        Shared code used by every page
    │   ├── components/  Chatbot and hero animation
    │   └── pages/       One script per page
    └── *.html
```

## Setup

1. Create the database and load the schema:

   ```bash
   mysql -u root -p -e "CREATE DATABASE apna_ghar_sindh CHARACTER SET utf8mb4;"
   mysql -u root -p apna_ghar_sindh < backend/database/schema.sql
   ```

2. Copy `backend/.env.example` to `backend/.env` and fill in the values.

3. Install and run:

   ```bash
   cd backend
   npm install
   npm start
   ```

4. Open http://localhost:5000. The same server runs the API (`/api`) and the website.

## Environment variables

| Variable                                                  | Purpose                                         |
| --------------------------------------------------------- | ----------------------------------------------- |
| `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD` | MySQL connection                                |
| `DATABASE_URL`                                            | Single connection URL (used instead of `DB_*`)  |
| `JWT_SECRET`                                              | Secret for login tokens (at least 32 characters) |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `ADMIN_NAME`             | Admin account, created on start-up              |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM` | Email for sign-up and password reset codes |
| `BREVO_API_KEY`                                           | Sends email through Brevo instead of SMTP       |
| `GEMINI_API_KEY`, `GEMINI_MODEL`                          | Apna AI assistant                               |
| `GOOGLE_CLIENT_ID`                                        | Google Sign-In                                  |
| `CLIENT_ORIGIN`, `APP_URL`                                | Allowed origins and the public site address     |
| `STORAGE_DIR`                                             | Folder for uploaded files on a hosting server   |
| `PAYMENT_ACCOUNTS`                                        | EasyPaisa / JazzCash accounts shown for plans   |

## Admin account

Set `ADMIN_EMAIL` and `ADMIN_PASSWORD` in `backend/.env` and start the server. The account is created
automatically. Sign in at `/login.html` and you are taken to `/admin.html`.

You can also create one from the command line:

```bash
npm run create-admin -- "Full Name" admin@example.com
```

## Features

- **Accounts:** email verification code, login, Google Sign-In, roles for buyer, owner, agent and admin
- **Listings:** search, filters, sorting, photo gallery, view counter, admin approval, featured listings
- **Buyers:** favourites, saved searches, notifications, inquiries, visit requests
- **Agents:** public profiles, reviews, verification badge, subscription plans, lead tracking
- **Admin panel:** dashboard, approvals, users, agents, cities, plans, payments, reviews and announcements
- **Apna AI:** property assistant in English, Urdu, Roman Urdu and Sindhi
- **Security:** helmet, rate limiting, bcrypt passwords, role-based access, upload checks

## Pages

| Page                                              | Description                     |
| ------------------------------------------------- | ------------------------------- |
| `index.html`                                      | Home page                       |
| `properties.html`, `property-detail.html`         | Listings and listing details    |
| `cities.html`, `agents.html`, `agent-detail.html` | Areas and agents                |
| `about.html`, `contact.html`                      | About and contact               |
| `login.html`, `register.html`                     | Sign in and sign up             |
| `dashboard.html`                                  | Buyer and owner dashboard       |
| `agent-panel.html`                                | Agent panel                     |
| `admin.html`                                      | Admin panel                     |
| `add-property.html`                               | Add or edit a listing           |

## API

All endpoints are under `/api`: `auth`, `properties`, `agents`, `cities`, `inquiries`, `favorites`,
`saved-searches`, `notifications`, `subscriptions`, `chat` and `admin`. `GET /api/health` returns the
server and database status.

## Database backup

```bash
cd backend
npm run db:export
npm run db:import -- backup.sql --yes
```

## Tests

The tests create and delete records, so run them only on a test database:

```bash
BASE=http://localhost:5000/api ADMIN_EMAIL=... ADMIN_PASSWORD=... npm test
```
