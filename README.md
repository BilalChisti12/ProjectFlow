# ProjectFlow

A multi-tenant project management app built on the MERN stack.

Most Kanban demos let anyone drag any card anywhere. Real teams don't work like that. ProjectFlow splits work across four roles—**Admin, Project Manager, Team Lead, and Team Member**—with strict backend permissions, private-task isolation, a real review gate, and an immutable audit log.

- **Live App:** `[ADD_VERCEL_URL]`
- **Demo Video:** `[ADD_VIDEO_LINK]`
- **Setup & Deploy Guide:** [DEPLOYMENT_GUIDE.md](./DEPLOYMENT_GUIDE.md)

---

## What It Does

Four distinct portals—each with its own dashboard, sidebar, and API scope:

| Role | Scope | Core Actions |
| :--- | :--- | :--- |
| **Admin** | Entire workspace | Org overview, employee directory, teams & projects setup, staffing, settings, audit logs, full reports |
| **Project Manager** | Assigned projects | Milestones, major tasks, dependencies, announcements, resource requests, project reports |
| **Team Lead** | Assigned teams | Break work into subtasks, assign team tasks, approve or reject reviews, decide deadline extensions |
| **Team Member** | Own tasks only | Kanban & list updates, progress tracking, comments, file uploads, blocker reports, personal schedule |

**Key workflows:**

- **7-stage task flow** — Backlog, To Do, In Progress, In Review, Changes Requested, Completed, and Blocked.
- **Real review gate** — Members can't mark work Completed; they submit to review for Team Lead or PM sign-off.
- **Dependencies & subtasks** — Blocked tasks can't start early, circular dependency chains are rejected, and keys auto-increment atomically (PF-1, PF-2…).
- **Kanban built for real use** — Drag-and-drop plus keyboard support, dropdown status fallback, optimistic updates with rollback, column jump strip, and mobile view.
- **Closed enterprise onboarding** — No public signup. One-time locked setup creates the first Admin; Admins add employees and email temporary passwords that must be changed on first sign-in.
- **Password reset over HTTPS** — Expiring hashed reset links relayed through Vercel so email works even when Render Free blocks SMTP ports.
- **Multi-tenant workspace switching** — Employees switch between assigned workspaces cleanly with zero data bleed.
- **Shared tools** — Milestones, scoped announcements, resource requests, deadline notifications, CSV/PDF reports, activity history, and dark mode.

---

## Screenshots & Demo

Create a `docs/screenshots/` folder, save each capture with the filename below, and uncomment the image line right underneath it.

- **Login & Theme** — `docs/screenshots/01-login.png` (clean login view)
  <!-- ![Login](docs/screenshots/01-login.png) -->
- **Admin Dashboard** — `docs/screenshots/02-admin-dashboard.png` (KPIs, 7-stage lifecycle bar, project health)
  <!-- ![Admin Dashboard](docs/screenshots/02-admin-dashboard.png) -->
- **Kanban Board** — `docs/screenshots/03-kanban-board.png` (project PF with task cards and jump strip)
  <!-- ![Kanban Board](docs/screenshots/03-kanban-board.png) -->
- **Task Drawer** — `docs/screenshots/04-task-drawer.png` (PF-2 review gate, subtask, comments)
  <!-- ![Task Drawer](docs/screenshots/04-task-drawer.png) -->
- **Credentials Modal** — `docs/screenshots/05-credentials-modal.png` (locked one-time temp password dialog)
  <!-- ![Credentials Modal](docs/screenshots/05-credentials-modal.png) -->
- **Review Queue** — `docs/screenshots/06-review-queue.png` (Team Lead approving/rejecting work)
  <!-- ![Review Queue](docs/screenshots/06-review-queue.png) -->
- **Reports** — `docs/screenshots/07-reports.png` (report table with Print/PDF and CSV export)
  <!-- ![Reports](docs/screenshots/07-reports.png) -->
- **Member Dark Mode** — `docs/screenshots/08-member-dark.png` (Due Today focus + trimmed sidebar)
  <!-- ![Member Dark Mode](docs/screenshots/08-member-dark.png) -->
- **Mobile View** — `docs/screenshots/09-mobile.png` (390×844 board switcher or slide-out menu)
  <!-- ![Mobile View](docs/screenshots/09-mobile.png) -->

---

## Tech Stack

- **Frontend:** React 19, Vite, Tailwind CSS v4, React Router v7, TanStack Query v5, dnd-kit, Lucide Icons, Zod
- **Backend:** Node.js 22, Express, MongoDB, Mongoose, Multer, JWT, Zod, Helmet, CORS, Compression
- **Infrastructure:** Vercel (SPA, API proxy, serverless mailers), Render (API), MongoDB Atlas (database + GridFS)
- **Optional Upgrades:** Redis (shared cache & rate limiting), AWS S3 or Cloudflare R2 (presigned file storage)
- **Email:** Nodemailer via Vercel serverless functions
- **Quality:** Vitest, Supertest, React Testing Library, ESLint

---

## Requirements Implemented

### Functional

- Closed authentication with login, logout, profile updates, password rotation, and forced first-login password change.
- One-time initial Admin bootstrap locked permanently after the first user is created.
- Forgot and reset password workflow with expiring single-use links.
- Multi-tenant workspaces: create, rename, slug updates, governance settings, employee switching, and safe deletion with exact-slug confirmation.
- Employee directory with auto-generated temporary passwords, email delivery, workspace-scoped deactivation, profile drawer, and last-admin protection.
- Teams, projects, immutable project keys, mutually exclusive Lead/Member staffing, archive locks, and auto-calculated project health.
- 7-stage Kanban and List views, task drawer with dirty-form guard, subtasks, dependency enforcement, blocker escalations, and deadline extensions.
- Milestones, 1-level threaded comments, task and project file attachments, scoped announcements, and resource requests.
- In-app notifications with user preferences, upcoming and overdue deadline alerts, and a daily cron trigger.
- Role-specific dashboards, timezone-accurate schedules, 5-tab reports with print/CSV export, and Admin audit logs.

### Non-Functional

- **Security:** Scrypt password hashing with automatic upgrade from legacy bcrypt, constant-time secret checks, and dummy verification to prevent login timing leaks.
- **Session safety:** Signed JWTs stored strictly in HttpOnly cookies (nothing sensitive in localStorage) with instant server-side revocation via token versioning.
- **Web hardening:** Security headers, strict CORS allowlists with preview pattern support, layered CSRF protection, strict JSON checks, body size limits, ReDoS-safe search, and mass-assignment stripping via Zod.
- **Output safety:** Generic anti-enumeration password resets, origin checks on reset and redirect URLs, HTML-escaped emails, and formula-injection protection on CSV exports.
- **Rate limiting:** Stricter limits on auth endpoints plus per-IP and per-user API quotas, ready for Redis across multiple instances.
- **Tenant & file isolation:** Every record is locked to its workspace, private tasks stay hidden from other Members, and uploads pass extension, MIME, and binary magic-byte inspection with a 5 MB file limit and 250 MB workspace quota.
- **Performance:** Optional Redis caching with bounded in-memory fallback, single-query dashboard and report aggregations, lean reads, streaming cleanup jobs, 42 explicit MongoDB indexes, auto-expiring log/notification TTLs, compression, lazy-loaded routes, and vendor chunk splitting.
- **Reliability:** Fail-fast environment validation, listen-first health check with automatic database reconnect backoff, MongoDB transactions on replica sets with local fallback, request timeouts, tuned keep-alive timeouts, and graceful shutdown.
- **Observability & errors:** Correlation request IDs, latency timing, structured production JSON logs without query strings, normalized API errors hiding internal stack traces, and a frontend error boundary with smart GET retries.
- **Accessibility & polish:** Dark/light theme with no flash on load, reduced-motion support, keyboard shortcuts and focus traps, accessible dropdown fallbacks, pause-on-hover toasts, and mobile input zoom prevention.
- **Testing:** 56 automated tests across 13 suites—27 backend integration tests against real MongoDB and 29 frontend/mailer tests—plus ESLint on both apps.

---

## Architecture

```mermaid
flowchart LR
    User["React 19 SPA"] --> Vercel["Vercel (Edge Proxy + Static)"]
    Vercel -->|API routes| API["Express API on Render"]
    Vercel -->|Credential emails| Mail["Vercel Serverless Mailers"]
    API -->|HTTPS reset relay| Mail
    Mail --> SMTP["SMTP Provider"]
    API --> Mongo[("MongoDB Atlas + GridFS")]
    API -.-> Redis[("Redis (optional)")]
    API -.-> S3[("S3 / R2 (optional)")]
```

```text
ProjectFlow/
├── backend/
│   ├── scripts/      # seed, bootstrap-admin, index sync
│   ├── src/
│   │   ├── config/   # env validation, DB connection/transactions, logger
│   │   ├── constants/# roles, permissions, enums
│   │   ├── middleware/# auth, workspace, RBAC, CSRF, rate limits, uploads, errors
│   │   ├── models/   # 13 Mongoose models
│   │   ├── validators/# Zod request schemas
│   │   ├── services/ # business logic, storage, cache, mail, reports
│   │   ├── controllers/
│   │   ├── routes/   # 74 REST endpoints across 14 routers + health check
│   │   └── utils/    # scrypt hashing, magic-byte checks, regex escaping
│   └── tests/        # 9 integration test suites (27 tests)
├── frontend/
│   ├── api/          # Vercel serverless mail functions
│   ├── scripts/      # pre-build deploy config check
│   └── src/
│       ├── app/      # lazy routing + auth, workspace, and theme providers
│       ├── components/# reusable accessible UI primitives
│       ├── features/ # 4 role dashboards, Kanban board, modals, drawer
│       ├── layouts/  # sidebar shell, switcher, shortcuts, auth layout
│       ├── lib/      # API client, permissions, CSV export, formatters
│       ├── pages/    # 20 pages + 403/404 screens
│       └── tests/    # 4 test suites (29 tests)
├── DEPLOYMENT_GUIDE.md
├── PRESENTATION_SCRIPT.md
└── render.yaml
```

Vercel proxies API traffic to Render on the same domain, keeping session cookies first-party without cross-site headaches. Attachments store in MongoDB GridFS by default on production (or S3/R2 when configured), with local disk restricted to development.

---

## Setup & Installation

**Prerequisites:** Node.js 20+ (22 LTS recommended) and local MongoDB or a MongoDB Atlas URI.  
*(Windows PowerShell users: use `npm.cmd` if scripts are blocked.)*

```bash
git clone https://github.com/<your-username>/<your-repo>.git
cd ProjectFlow

cd backend && npm install
cd ../frontend && npm install
```

Copy the environment templates:

```bash
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env
```

Minimum `backend/.env` for local development:

```env
PORT=4000
NODE_ENV=development
MONGO_URI=mongodb://127.0.0.1:27017/projectflow
MONGO_URI_TEST=mongodb://127.0.0.1:27017/projectflow_test
JWT_SECRET=replace_with_at_least_32_random_characters
CORS_ORIGIN=http://localhost:5173
APP_URL=http://localhost:5173
TRUST_PROXY=0
STORAGE_DRIVER=local

# Needed only if you run npm run seed:
SEED_WORKSPACE_NAME=ProjectFlow
SEED_WORKSPACE_SLUG=projectflow
SEED_DEFAULT_PASSWORD=Password123
SEED_ADMIN_EMAIL=admin@projectflow.dev
SEED_PM_EMAIL=pm@projectflow.dev
SEED_LEAD_EMAIL=lead@projectflow.dev
SEED_DEV_EMAIL=dev@projectflow.dev
SEED_QA_EMAIL=qa@projectflow.dev
```

`frontend/.env` works with defaults locally (`VITE_API_TARGET=http://localhost:4000`). Add SMTP keys and a shared mail webhook secret only if you want real emails sent during local dev; otherwise the app runs cleanly in preview mode and gives you copyable credentials in the UI.

---

## Running the App

**1. Seed demo data (optional, safe to re-run):**

```bash
cd backend
npm run seed
```

Creates 5 demo users (Admin, PM, Team Lead, Dev, QA), 2 teams, 2 projects, 3 milestones, 8 tasks, comments, announcements, and activity history.

**2. Start both servers:**

```bash
# Terminal 1
cd backend
npm run dev

# Terminal 2
cd frontend
npm run dev
```

Visit `http://localhost:5173`. If you skipped seeding, enable initial setup in `backend/.env` and open `/setup` to create the first Admin.

**3. Run checks & production build:**

```bash
cd backend && npm run lint && npm test
cd frontend && npm run lint && npm test && npm run build
```

For production deployments (Atlas + Render + Vercel), follow [DEPLOYMENT_GUIDE.md](./DEPLOYMENT_GUIDE.md), run `npm run db:indexes` after schema updates, and point a daily cron job at the internal deadline endpoint with your cron secret.

---

## AI Development Experience (Code0 by Frigga)

I used **Code0 by Frigga** as a focused coding partner for self-contained features instead of handing over the entire codebase at once. I scoped each task around our security and multi-tenant rules, reviewed every diff manually, and verified the changes with ESLint and Vitest.

**Specific tasks built with Code0:**

1. **Forgot & Reset Password flow** — Expiring hashed reset links, non-enumerating responses, session revocation after reset, and an authenticated HTTPS webhook relay to Vercel so emails work on Render Free.
2. **Employee Credential Mail Sender** — Moved Nodemailer credential delivery into a Vercel serverless function protected by CSRF, origin, body-size, and live Admin permission checks, paired with a locked one-time copy modal fallback.
3. **Employee Workspace Switching** — Built the multi-tenant workspace switcher and onboarding access flow so employees jump cleanly between assigned workspaces without leaking state, while Admins get live slug previews and automatic workforce sync.

---

## Honest Limitations

- No WebSockets — data refreshes through smart query invalidation instead of live sockets to keep free-tier hosting stateless.
- No charting library — dashboards use pure CSS bars so bundles stay light and PDF prints stay crisp.
- A few small hardening items remain on the backlog: fixing one relative import in the CLI bootstrap script, adding query validation to four list endpoints, blocking password reuse on change/reset, generic key redaction in logs, and magic-byte/quota re-checks on direct S3 confirms.
- Demo quick-fill buttons on the login page are enabled for evaluation and should be switched off before public launch.
