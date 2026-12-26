# ScholarHub

**Educational Opportunity Discovery Platform** built by **Mohit Kashyap**.

ScholarHub helps students discover verified scholarships, internships, fellowships, courses, hackathons, research programs, competitions, and leadership opportunities matched transparently to their academic profile and personal eligibility.

- **Repository:** https://github.com/MrMohit9140/ScholarHub
- **Deployment:** https://scholarhub-qfn8.onrender.com/

---

## Features

- **Unified Design System (Light & Dark Mode):** Responsive layout tested for desktop, tablet, and mobile with `prefers-reduced-motion` compliance.
- **Secure Authentication & Profiles:** Bcrypt password hashing (cost 12), MongoDB-backed sessions (`HttpOnly`, `SameSite=Lax`, `Secure` in production), session regeneration on login, CSRF protection, rate limiting, and secure password reset tokens.
- **Explainable Opportunity Matching Engine:** Distinguishes hard eligibility requirements, optional preferences, and missing profile fields — never claims eligibility when required information is missing.
- **Dynamic Opportunity Discovery Pipeline:** Scheduled RSS/Atom, JSON API, and public listing ingestion with SHA-256 deduplication, suspicious-content flagging, expiration detection, source health tracking, and an admin verification queue.
- **Saved Opportunities & Application Tracker:** Bookmarking plus full status workflow (`Interested` → `Planning` → `Applied` → `Under Review` → `Shortlisted` → `Selected` / `Rejected` / `Withdrawn`), dates, and private notes.
- **Community & Real-Time Chat (Socket.IO):** Student directory (privacy-safe projections), posts, comments, likes, reporting, 1-on-1 & group messaging, online presence, typing indicators, read receipts, message pagination, and blocking.
- **Notifications:** Deduplicated, preference-controlled notifications for deadlines, application updates, chat messages, and community interactions.
- **Admin Console (RBAC):** Platform statistics, manual opportunity CRUD, discovery source management & pipeline runner, verification review queue, moderation reports, user suspension/reinstatement, and runtime health metrics.

---

## Tech Stack

- **Backend:** Node.js (`>=20`), Express 5, Mongoose 9, Socket.IO 4, `node-cron`, Cheerio, Zod 4, Nodemailer
- **Database:** MongoDB (local or MongoDB Atlas)
- **Templating & UI:** EJS + `ejs-mate`, unified CSS design system (`public/css/design-system.css`), vanilla JS
- **Security:** `helmet` (CSP & headers), `express-rate-limit`, CSRF tokens, `bcrypt`, `compression`
- **Testing:** Built-in Node.js test runner (`node:test`)

---

## Project Structure

```text
ScholarsHub/
├── config/          # Environment validation & structured logger
├── middleware/      # Auth/RBAC, CSRF, rate limits, error handling
├── models/          # Mongoose schemas & indexes (15 models)
├── routes/          # Modular Express routers (10 modules)
├── services/        # Matching, discovery, seeding, notifications, email, sockets
├── scripts/         # CLI helpers (seed.js, discover.js)
├── views/           # EJS templates & layouts
├── public/          # design-system.css & client JavaScript
├── tests/           # Unit & MongoDB-backed HTTP integration tests
├── scholarHub.js    # Server factory, Socket.IO, cron jobs & graceful shutdown
├── render.yaml      # Render deployment blueprint
└── .env.example     # Environment variable reference
```

---

## Local Setup

1. **Install dependencies:**
   ```bash
   npm install
   ```
2. **Configure environment variables:**
   ```bash
   cp .env.example .env
   ```
   Set `MONGO_URI` and a strong `SESSION_SECRET` (at least 16 chars).
3. **Seed initial curated official opportunities & discovery sources (idempotent):**
   ```bash
   npm run seed
   ```
4. **Run in development:**
   ```bash
   npm run dev
   ```
   Visit `http://localhost:8080`.
5. **Run automated tests:**
   ```bash
   npm test
   ```
6. **Run discovery pipeline manually:**
   ```bash
   npm run discover
   ```

---

## Environment Variables

See [`.env.example`](.env.example) for the complete list. Required in production:
- `NODE_ENV=production`
- `MONGO_URI` (MongoDB Atlas URI)
- `SESSION_SECRET` (random secret, 16+ chars)
- `APP_URL` (public URL, e.g. `https://scholarhub-qfn8.onrender.com`)

Optional integrations:
- `ADMIN_EMAIL` — promotes matching registered account to `admin`.
- `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `EMAIL_FROM` — enables real password reset email delivery. (Without SMTP, reset tokens are logged in development only.)
- `REDIS_URL` — reserved for horizontal scaling via Socket.IO Redis adapter if multiple instances are deployed.

---

## Deployment on Render

ScholarHub includes a ready-to-use `render.yaml` blueprint targeting Render Web Services + MongoDB Atlas.

- **Build Command:** `npm install`
- **Start Command:** `npm start`
- **Health Check:** `/health`

### Infrastructure Notes & Free-Tier Limitations
- **Render Free Web Service:** Spins down after ~15 minutes of inactivity (first request takes 30–50s cold start). Background cron jobs pause while asleep — for always-on discovery, upgrade to a Starter plan or run `npm run discover` via an external scheduled worker.
- **MongoDB Atlas M0 (Free):** 512 MB storage, sufficient for early production students and opportunities.
- **Single-Instance Socket.IO:** In-memory presence tracking works cleanly on one instance. For multi-instance deployments, attach `@socket.io/redis-adapter` backed by a managed Redis instance.

---

## Security Highlights

- All private student fields (`incomeAmount`, `category`, `disability`, `minority`, `orphan`, `dateOfBirth`, `email`, `password`) are excluded from community views and public projections.
- Server-side membership checks protect every chat conversation endpoint and Socket.IO event.
- Role-based middleware (`requireAdmin`) guards all `/admin` routes.
- State-changing routes enforce session-backed CSRF tokens.
- Zero secrets or `.env` files are committed to Git.

---

## License

ISC © Mohit Kashyap
