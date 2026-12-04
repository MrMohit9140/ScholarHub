# ScholarHub — Smart Scholarship Discovery & Student Community Platform

**Project Name:** ScholarHub  
**Project Owner & Developer:** Mohit Kashyap  
**GitHub Repository:** https://github.com/MrMohit9140/ScholarHub  

---

## 1. Project Overview

**ScholarHub** is a full-stack education technology web application that helps students discover verified scholarships, internships, online courses, hackathons, fellowships, competitions, and leadership programs.

A student completes their profile once, and ScholarHub continuously evaluates and recommends matching opportunities as new verified programs are added or discovered. In addition, ScholarHub provides a privacy-conscious student community and a persistent, real-time private and group chat system built with Socket.IO and optional Redis scaling.

---

## 2. Problem Statement & Objectives

### Problem Statement
Students often miss legitimate scholarships and academic opportunities because eligibility rules are fragmented across government portals, university websites, and external feeds, and they lack a unified way to track applications or collaborate with peers.

### Core Objectives
1. **Single-Profile Continuous Matching:** Collect personal, academic, financial, and special eligibility details once and compute transparent match scores against verified opportunities.
2. **Automated & Extensible Discovery:** Support background ingestion from configured RSS feeds, JSON APIs, and structured government/university portals with strict verification workflows.
3. **Privacy-First Student Community:** Allow students to opt into public community discovery while strictly hiding sensitive personal data (email, DOB, family income, marks).
4. **Real-Time Peer Communication:** Provide persistent private and group messaging using Socket.IO, MongoDB, and a Redis adapter for multi-instance deployments.
5. **Accountable Administration:** Provide an admin console for opportunity verification, source synchronization, user management, and abuse report moderation.

---

## 3. Features Implemented

- **Authentication & Session Security:** Registration, login via email or username, bcrypt password hashing (`cost = 12`), MongoDB-backed sessions (`connect-mongo`), session regeneration on auth, login rate limiting, CSRF protection, Helmet security headers, and secure logout.
- **Student Dashboard & Profile:** Live database-backed metrics, profile completion percentage calculator, personal/academic/financial/additional eligibility fields, interest tags, and privacy visibility controls.
- **Opportunity Search, Filtering & Details:** Full search and multi-parameter MongoDB filtering (type, education level, state, course, category, minimum percentage, maximum family income, deadline, verification status) with pagination and official application links.
- **Eligibility Matching Engine (`services/matchingService.js`):** Weighted 100-point scoring (Education Level 20%, Course/Field 20%, State 15%, Category 15%, Academic Performance 15%, Financial Eligibility 15%), separate mandatory rule checks, honest missing-profile handling (`Needs Profile Information`), and match explanations.
- **Dynamic Discovery & Background Worker (`services/opportunityDiscoveryService.js`, `workers/opportunityWorker.js`):** Adapter architecture (`rss`, `json_api`, `gov_portal`, `university_portal`, `manual_feed`), duplicate detection, content-hash change tracking, failed sync reporting, admin review notifications, and deadline expiry cleanup via `node-cron`.
- **Saved Opportunities & Application Tracker:** Duplicate-safe bookmarking (`/saved`) and student-maintained application tracking (`/applications`) across `Interested`, `Planning to Apply`, `Applied`, `Under Review`, `Selected`, and `Rejected`.
- **Student Community (`/community`):** Search public student profiles by name, username, or interest and initiate private chats directly.
- **Real-Time Chat (`/chat`):** Private & group messaging via Socket.IO, typing indicators, online/offline presence, read receipts, unread message counts, message pagination, group creation/member/admin controls, user blocking, abuse reporting, and optional browser notifications.
- **Notifications (`/notifications`):** Deduplicated in-app alerts for matching scholarships, upcoming deadlines, chat messages, and profile completion reminders with per-user notification preferences.
- **Admin Dashboard (`/admin`):** Live database analytics, opportunity CRUD, verification/rejection workflow, external source management, user suspension/reactivation, and report/message moderation.

---

## 4. Technology Stack

| Layer | Technologies |
| --- | --- |
| **Frontend** | HTML5, CSS3 (custom design system), JavaScript, EJS, `ejs-mate` |
| **Backend** | Node.js, Express.js |
| **Database** | MongoDB Atlas / MongoDB, Mongoose |
| **Authentication & Security** | `express-session`, `connect-mongo`, `bcrypt`, `helmet`, `express-rate-limit`, `express-validator`, session-backed CSRF |
| **Real-Time & Scaling** | `socket.io`, `redis`, `@socket.io/redis-adapter`, `compression` |
| **Scheduling & Feeds** | `node-cron`, `rss-parser` |

---

## 5. System Architecture

```text
+-------------------+       HTTPS / WSS       +-------------------------+
|  Browser Clients  | <---------------------> |   Render Web Service    |
|  (EJS + SocketIO) |                         |  Express + Socket.IO    |
+-------------------+                         +------------+------------+
                                                           |
                   +---------------------------------------+--------------------+
                   |                                                            |
                   v                                                            v
      +-------------------------+                                  +-------------------------+
      |      Managed Redis      |                                  |      MongoDB Atlas      |
      | Socket.IO Pub/Sub       |                                  | Users, Profiles, Opps,  |
      | & Shared Presence State |                                  | Chats, Notifications    |
      +-------------------------+                                  +------------+------------+
                                                                                ^
                                                                                |
                                                                   +------------+------------+
                                                                   |  Render Background      |
                                                                   |  Worker (node-cron)     |
                                                                   |  Discovery & Deadlines  |
                                                                   +-------------------------+
```

---

## 6. Database Design (Mongoose Models)

1. `User` (`models/User.js`) — credentials (`passwordHash`), role (`student` | `admin`), status, privacy settings, notification preferences, blocked users.
2. `StudentProfile` (`models/StudentProfile.js`) — personal, academic, financial, additional eligibility flags, interests, `isPublic`, `completionPercentage`.
3. `Opportunity` (`models/Opportunity.js`) — opportunity metadata, structured eligibility criteria, `officialApplyUrl`, `sourceInfo`, `verificationStatus` (`Discovered`, `Pending Review`, `Verified`, `Rejected`, `Expired`).
4. `SavedOpportunity` (`models/SavedOpportunity.js`) — unique `(userId, opportunityId)` bookmarks.
5. `Application` (`models/Application.js`) — unique `(userId, opportunityId)` student-maintained application status & notes.
6. `Conversation` (`models/Conversation.js`) — private (`privateKey`) and group conversations, `groupAdmins`, `lastMessage`, `unreadCounts`.
7. `Message` (`models/Message.js`) — persistent chat messages, `readBy`, soft moderation (`deletedAt`).
8. `Notification` (`models/Notification.js`) — deduped (`dedupeKey`) user notifications.
9. `Report` (`models/Report.js`) — user, message, and group moderation reports.
10. `OpportunitySource` (`models/OpportunitySource.js`) — configured external discovery adapters and sync telemetry.

---

## 7. Opportunity Discovery & Matching Workflows

### Discovery Workflow
1. Administrators register external `OpportunitySource` feeds (`rss`, `json_api`, `gov_portal`, `university_portal`, `manual_feed`) in `/admin/opportunities#sources`.
2. When no active external sources are configured, ScholarHub explicitly reports that live discovery is not yet active.
3. The background worker (`workers/opportunityWorker.js`) runs scheduled discovery jobs without blocking HTTP requests.
4. Imported items enter as `Discovered` (never auto-verified), undergo duplicate checks (`sourceId + externalId`, `officialApplyUrl`, `title + provider`), and trigger admin notifications for review.
5. Past-deadline opportunities are automatically marked `Expired`.

### Matching Engine Scoring (100%)
- **Education Level:** 20%
- **Course / Field:** 20%
- **State:** 15%
- **Category:** 15%
- **Academic Performance (% / CGPA):** 15%
- **Financial Eligibility (Family Income):** 15%

Mandatory criteria (such as strict income caps, minimum percentages, or gender-specific programs) are checked independently from score totals so ineligible students are classified as `Not Eligible`, and missing fields produce `Needs Profile Information` rather than false matches.

---

## 8. Installation & Running Locally

### Prerequisites
- Node.js >= 20
- MongoDB (local `mongod` or MongoDB Atlas URI)
- Redis (optional for local single-instance dev; required when running multiple app instances)

### Setup
```bash
git clone https://github.com/MrMohit9140/ScholarHub.git
cd ScholarHub
npm install
cp .env.example .env
```

Update `.env` with your `MONGO_URI` and `SESSION_SECRET`.

### Seed Initial Data & Admin Account
```bash
npm run seed:admin
npm run seed
```

### Start Web App & Worker
```bash
# Development web server
npm run dev

# Production web server
npm start

# Background discovery & deadline worker (separate process)
npm run worker
```

Visit `http://localhost:3000`.

---

## 9. Environment Variables

| Variable | Description | Required |
| --- | --- | --- |
| `PORT` | HTTP port (default `3000`) | No |
| `NODE_ENV` | `development`, `test`, or `production` | Yes |
| `MONGO_URI` | MongoDB connection string | Yes |
| `SESSION_SECRET` | Strong random secret for Express sessions | Yes |
| `REDIS_URL` | Redis connection URL for `@socket.io/redis-adapter` | Production multi-instance |
| `TRUST_PROXY` | Set `true` behind Render/reverse proxy | Production |
| `ENABLE_INLINE_CRON` | `false` when running dedicated worker | No |
| `APP_URL` | Public origin URL for Socket.IO CORS | Production |

---

## 10. Production Deployment (Render + MongoDB Atlas + Managed Redis)

ScholarHub includes a `render.yaml` Blueprint defining:
1. **`scholarhub-web`** (Web Service): runs `npm start` with `/health` health check, `TRUST_PROXY=true`, secure cookies, and WebSocket support.
2. **`scholarhub-worker`** (Background Worker): runs `npm run worker` for scheduled discovery, expiry cleanup, and deadline reminders.

### Deployment Steps
1. Push repository to `https://github.com/MrMohit9140/ScholarHub`.
2. Provision a **MongoDB Atlas** cluster (separate database from development) and obtain `MONGO_URI`.
3. Provision a **Managed Redis** instance (e.g., Render Key Value / Upstash / Redis Cloud) and obtain `REDIS_URL`.
4. Connect the GitHub repository in Render Blueprint (`render.yaml`) and set `MONGO_URI`, `REDIS_URL`, `SESSION_SECRET`, and `APP_URL`.
5. Run `npm run seed:admin` against production once to initialize the administrator account.

---

## 11. Testing & Verification

Run the automated test suite (requires a reachable MongoDB instance via `TEST_MONGO_URI` or `mongodb://127.0.0.1:27017`):

```bash
npm test
```

Run the HTTP load test against a running instance:

```bash
npm run test:load
```

---

## 12. Future Enhancements

- OAuth2 / institutional SSO login option.
- Document checklist vault with virus-scanned PDF attachments.
- Additional verified government and university JSON/RSS connectors as public feeds become available.
- Automated multi-instance Redis pub/sub integration tests in CI.

---

**ScholarHub** — Built and owned by **Mohit Kashyap**.
