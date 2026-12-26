# ScholarHub — Development Roadmap

## Completed (v2.0 Upgrade)

- [x] **Phase 1 — Audit:** Complete codebase, schema, route, template, security, and UI/UX audit (`AUDIT_REPORT.md`).
- [x] **Phase 2 — Stabilization:** Fixed truncated `register.ejs` script, duplicate `POST /home/login`, broken `/home/forgot-password` template name, nested `StudentProfile` schema mismatch in `/scholarships/find` & `/scholarships/results`, relative asset paths, missing `.js` extension on `models/scholar.js`, startup ordering (MongoDB awaited before listen), and removed hardcoded personal email/phone data.
- [x] **Phase 3 — UI/UX Redesign:** Built unified `public/css/design-system.css` with Light & Dark themes, responsive mobile navigation, accessible reduced-motion support, animated real-data counters, scroll reveals, and redesigned all 18+ EJS views.
- [x] **Phase 4 — Core Features:** Pre-filled student profile form with privacy labels & completion score, explainable/null-safe `matchingService.js`, opportunity search/filter/sort/pagination/detail pages, bookmarks (`SavedOpportunity`), and full 8-status application tracker with ownership checks.
- [x] **Phase 5 — Dynamic Discovery:** Implemented `OpportunitySource`, `DiscoveryLog`, and `discoveryService.js` supporting RSS/Atom, JSON API, and HTML feed parsing, SHA-256 deduplication, suspicious wording flagging, expiration marking, and admin review queue. Seeded 14 verified official Indian & global student portals.
- [x] **Phase 6 — Community & Real-Time Chat:** Database-backed student directory (privacy-safe projection), posts, comments, likes, reporting, and Socket.IO messaging (1:1 & group chats, presence, typing, read receipts, pagination, blocking, server-side membership enforcement).
- [x] **Phase 7 — Notifications & Admin:** Deduplicated preference-aware notifications, scheduled deadline reminder job, and RBAC-protected Admin Console (`/admin`).
- [x] **Phase 8 — Security & Testing:** Helmet CSP, rate limiting, CSRF tokens, Zod validation, session fixation protection, centralized error handler, `/health` endpoint, graceful shutdown, and automated `node:test` unit + real MongoDB 8.3 HTTP integration test suite.
- [x] **Documentation & Render Blueprint:** `.env.example`, `render.yaml`, `README.md`, `DEVELOPMENT_ROADMAP.md`.

## Pending External Configuration / Future Improvements

- [ ] **Production SMTP:** Configure `SMTP_HOST`, `SMTP_USER`, `SMTP_PASS` so password reset emails deliver to real inboxes.
- [ ] **Multi-Instance Chat Scaling:** Add `@socket.io/redis-adapter` + managed Redis when scaling beyond one Render instance.
- [ ] **Live Render Deployment Verification:** Push to GitHub, verify Render env vars (`MONGO_URI`, `SESSION_SECRET`, `APP_URL`, `ADMIN_EMAIL`), and smoke-test live production workflows.
- [ ] **Additional Official Feed Sources:** Expand verified RSS/JSON API sources as official university/government APIs become available.
- [ ] **Document Checklist Vault:** Optional private upload checklist per application with strict file-type/size validation (requires S3/Cloudinary storage).
