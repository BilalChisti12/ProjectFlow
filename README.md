# ProjectFlow

**ProjectFlow** is a role-based, multi-tenant Project Management System built on the **MERN stack (MongoDB, Express.js, React.js, Node.js)** using plain JavaScript (`.js` / `.jsx`). It supports four distinct organizational portals (**Admin**, **Project Manager**, **Team Lead**, and **Team Member**) with backend-enforced RBAC, resource-level project/team/private-task isolation, a 7-stage task review workflow, milestones, notifications, file attachments, reports, and audit logging.

---

## 1. Features & Functionality

### Implemented Role-Based Portals & Core Workflows
- **Authentication & Security:**
  - User registration, login, logout, profile & notification preferences, password rotation, and admin account activation/deactivation.
  - `bcryptjs` (cost `12`) password hashing + constant-time dummy verification on unknown emails.
  - `HttpOnly` JWT session cookies (`pf_token`, `SameSite=Lax`, `Secure` in production, `Path=/api`) with `tokenVersion` invalidation on password change.
  - Layered CSRF protection (cookie `SameSite=Lax`, strict CORS allowlist, `Origin`/`Referer` validation, JSON `Content-Type` / multipart upload origin enforcement), `helmet` headers, and `express-rate-limit`.
- **4-Role Organization Hierarchy & Resource-Level Authorization:**
  - **Admin (`ADMIN`):** Organization-wide Executive Dashboard, Employee Directory (create accounts, assign roles/departments, activate/deactivate, view employee profile & task history), Teams CRUD & Lead assignment, Projects oversight & PM assignment, Org Reports + CSV Export, immutable Activity/Audit Logs, and Workspace Governance Settings (`allowPmCreateProjects`, `requireTeamLeadReview`, departments).
  - **Project Manager (`PROJECT_MANAGER`):** Scoped to assigned/managed projects (`managerId`); PM Dashboard (assigned projects, milestone progress, team workloads, overdue risks), Project planning (objectives, priority, start/end dates, Team & Team Lead assignment), Milestones, Major Tasks & Dependencies, Announcements, Resource Requests, and Scoped Reports + CSV Export.
  - **Team Lead (`TEAM_LEAD`):** Scoped to assigned teams & projects; Team Lead Dashboard, My Teams & workload tracking, Subtask breakdown & assignment to team members, Task Review Queue (`IN_REVIEW` approvals & `CHANGES_REQUESTED` feedback), Deadline Extension decisions, Escalations, and Team Performance Reports.
  - **Team Member (`MEMBER`):** Focused productivity portal with private-task isolation; Member Dashboard (Due Today, In Progress, Awaiting Review, Overdue), My Tasks (status transitions, progress slider, file uploads, comment replies, blocker escalation, deadline extension requests), My Schedule & Announcements, and My Profile & Notification Preferences.
- **Complete 7-Stage Task Lifecycle & Shared Modules:**
  - Statuses: `BACKLOG` → `TODO` → `IN_PROGRESS` → `IN_REVIEW` → `CHANGES_REQUESTED` / `COMPLETED` / `BLOCKED`.
  - Sequential project task keys (`PF-1`, `PF-2`, …) via atomic MongoDB `$inc`, subtasks (`parentTaskId`), dependency enforcement (`409 DEPENDENCY_INCOMPLETE`), 7-column Kanban (`@dnd-kit` + status `<select>` fallback) + List + Milestones + Files + Activity tabs inside each Project Hub.
  - MongoDB-persisted **Notifications** (including automatic 24h deadline & overdue alerts), **File Attachments** (validated local disk uploads up to 5 MB with authenticated, resource-authorized download), **Announcements**, **Resource Requests**, and append-only **Activity Logs**.

### Known Limitations
- **SMTP Configuration Required for Automated Email:** Onboarding credentials are sent via Nodemailer in a Vercel Serverless Function (`frontend/api/send-credentials.js`) when `SMTP_*` env vars are configured on Vercel; otherwise, the UI presents a copyable credentials modal.
- **Local Disk Attachments:** Attachments are stored in `backend/uploads/` (not cloud S3/R2 object storage), which is ephemeral on free-tier container restarts unless mounted on persistent disk.
- **Polling / Cache Invalidation Sync:** Updates refresh via TanStack Query invalidation rather than real-time Socket.IO broadcasts.
- **Standalone Local MongoDB Compatibility:** Cascade deletes run sequentially rather than requiring multi-document replica-set transactions so local standalone `mongod` works without cluster setup.

---

## 2. Technologies Used

| Layer | Technology |
| :--- | :--- |
| **Database** | MongoDB + Mongoose (`^8.9.5`) |
| **Backend** | Node.js (ESM `"type": "module"`, target `22.x` LTS) + Express (`^4.21.2`) + Multer (`^2.x`) |
| **Frontend** | React (`^19.0.0`) + Vite + Tailwind CSS v4 (`@tailwindcss/vite`) |
| **Routing & State** | React Router v7 + TanStack Query v5 |
| **Kanban & Icons** | `@dnd-kit/core`, `@dnd-kit/sortable`, Lucide React |
| **Validation & Auth** | Zod (`^3.24.1`), `bcryptjs`, `jsonwebtoken`, `cookie-parser`, `helmet`, `cors`, `express-rate-limit` |
| **Testing & Linting** | Vitest, Supertest, React Testing Library, ESLint v9 flat config |

---

## 3. Architecture Overview

```text
ProjectFlow/
├── backend/
│   ├── scripts/seed.js              # Idempotent 4-role demo seed ("ProjectFlow")
│   ├── src/
│   │   ├── app.js                   # Express middleware, CORS, CSRF, rate limits, routes
│   │   ├── server.js                # MongoDB connection & graceful shutdown
│   │   ├── config/                  # env.js (Zod), db.js, logger.js
│   │   ├── constants/               # enums.js, permissions.js (granular permission IDs)
│   │   ├── middleware/              # auth, workspace, role, permission, upload, csrf, validate, rateLimit, error
│   │   ├── models/                  # User, Workspace, WorkspaceMember, Team, Project, Milestone, Task, Comment, Activity, Notification, Announcement, Attachment, ResourceRequest
│   │   ├── validators/              # Zod schemas for params, query, and body
│   │   ├── services/                # access.service.js + domain services (workspaceId & ownership scoped)
│   │   ├── controllers/             # Thin HTTP handlers
│   │   ├── routes/                  # Modular Express routers
│   │   └── utils/                   # AppError, asyncHandler, escapeRegex
│   └── tests/                       # Vitest + Supertest suites against real MongoDB
└── frontend/
    ├── vercel.json                  # Production /api rewrite + SPA fallback
    ├── vite.config.js               # Dev proxy (/api -> http://localhost:4000)
    └── src/
        ├── app/                     # Router, AuthContext, WorkspaceContext, ProtectedRoute
        ├── components/              # Button, Input, Modal, Drawer, Toast, StateViews, ErrorBoundary
        ├── features/                # dashboards/ (4 role dashboards), projects/, kanban/ (7-status board & drawer)
        ├── layouts/                 # Role-aware AppShell + Notification Bell, AuthLayout
        ├── pages/                   # Employees, Teams, Projects, Board, TasksHub, TaskReviews, Milestones, Reports, Announcements, ActivityLogs, Notifications, MySchedule, Settings, Profile
        ├── constants/               # enums.js
        ├── validators/              # Client-side Zod schemas
        ├── lib/                     # apiClient.js, permissions.js, csvExport.js, formatters.js
        └── tests/                   # Vitest + React Testing Library suite
```

---

## 4. Installation & Setup

### Prerequisites
- Node.js `20+` (target `22.x` LTS)
- MongoDB running locally on `127.0.0.1:27017` or a MongoDB Atlas `MONGO_URI`

> **Windows PowerShell Note:** Use `npm.cmd` in PowerShell if execution policy blocks `npm.ps1`.

### 1. Environment Files
Create `backend/.env` from `backend/.env.example`:
```env
PORT=4000
NODE_ENV=development
MONGO_URI=mongodb://127.0.0.1:27017/projectflow
MONGO_URI_TEST=mongodb://127.0.0.1:27017/projectflow_test
JWT_SECRET=replace_with_at_least_32_random_characters
CORS_ORIGIN=http://localhost:5173
TRUST_PROXY=0
```

Create `frontend/.env` (optional for local defaults) from `frontend/.env.example`:
```env
VITE_API_TARGET=http://localhost:4000
```

### 2. Install Dependencies
```bash
cd backend
npm.cmd install

cd ../frontend
npm.cmd install
```

---

## 5. Running Locally, Seeding & Testing

### Seed 4-Role Demo Data (Idempotent)
```bash
cd backend
npm.cmd run seed
```

Seeded demo workspace: **`ProjectFlow`** (`/w/projectflow/dashboard`)
- **Admin:** `admin@projectflow.dev` / `Password123`
- **Project Manager:** `pm@projectflow.dev` / `Password123`
- **Team Lead:** `lead@projectflow.dev` / `Password123`
- **Team Member (Dev):** `dev@projectflow.dev` / `Password123`
- **Team Member (QA):** `qa@projectflow.dev` / `Password123`

### Start Development Servers
Terminal 1 (Backend on `:4000`):
```bash
cd backend
npm.cmd run dev
```
Terminal 2 (Frontend on `:5173`):
```bash
cd frontend
npm.cmd run dev
```

### Run Automated Tests & Linters
Backend tests (against `MONGO_URI_TEST`):
```bash
cd backend
npm.cmd run lint
npm.cmd test
```
*Covered backend suites (`8` files):* `health.test.js`, `auth.test.js`, `workspace.test.js`, `project-task.test.js`, `persistence.test.js`, `roles-workflow.test.js`, `shared-modules.test.js`, and `production-hardening.test.js`.

Frontend tests, linting, and production build:
```bash
cd frontend
npm.cmd run lint
npm.cmd test
npm.cmd run build
```
*Covered frontend suites (`4` files):* `mailer.test.js`, `core.test.jsx`, `polish.test.jsx`, and `production.test.jsx`.

---

## 6. Deployment Guide (MongoDB Atlas + Render + Vercel)

> **New to deploying apps?** Follow the beginner-friendly, click-by-click walkthrough in [**`DEPLOYMENT_GUIDE.md`**](./DEPLOYMENT_GUIDE.md).

1. **MongoDB Atlas (M0):** Create a free cluster, configure database user credentials, allow Render egress (`0.0.0.0/0`), and set `MONGO_URI`. ProjectFlow automatically uses MongoDB transactions when a replica set is available (such as Atlas M0) and cleanly runs in single-node fallback mode locally.
2. **Backend (Render Web Service via [`render.yaml`](./render.yaml)):**
   - Root: `backend`, Build: `npm ci`, Start: `npm start`, Health check: `/api/health`.
   - Core Env Vars: `NODE_ENV=production`, `MONGO_URI`, `JWT_SECRET` (32+ chars), `CORS_ORIGIN=https://<your-vercel-app>.vercel.app`, `CORS_ORIGIN_PATTERNS=https://<your-vercel-app>-*.vercel.app` (optional for Vercel preview deployments), `APP_URL=https://<your-vercel-app>.vercel.app`, `TRUST_PROXY=2` (Vercel + Render reverse proxies).
   - **File Attachments (`STORAGE_DRIVER`):**
     - `STORAGE_DRIVER=gridfs` (default in production when `S3_*` vars are omitted): streams attachments persistently to MongoDB GridFS inside your Atlas cluster with zero extra vendor cost.
     - `STORAGE_DRIVER=s3`: configure `S3_BUCKET`, `S3_REGION=auto`, `S3_ENDPOINT` (e.g. Cloudflare R2 / AWS S3), `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` to enable direct presigned uploads/downloads.
   - **Optional Redis (`REDIS_URL`):** Connect an Upstash/Render Redis instance for distributed caching and rate-limit stores across horizontal workers (seamlessly falls back to bounded in-memory LRU when omitted).
   - **First Admin Bootstrap:** Run `npm run bootstrap-admin` once against `MONGO_URI`, or enable guarded first-run web provisioning at `/setup` via `SETUP_TOKEN=<secret>` (`ENABLE_INITIAL_SETUP=true` is only needed if opting out of `SETUP_TOKEN`).
   - **Password Reset Email Relay (Render -> Vercel):** Configure `MAIL_WEBHOOK_SECRET=<secret>` on both Render and Vercel (with `APP_URL` set) so `/forgot-password` relays emails over HTTPS (port 443) to [`frontend/api/send-reset-email.js`](./frontend/api/send-reset-email.js)—avoiding Render Free's blocked outbound SMTP ports. Direct `SMTP_*` vars on the backend remain an optional fallback only if self-hosting outside Render Free.
   - **Scheduled Deadline Sweep (`POST /api/internal/cron/deadlines`):** Configure `CRON_SECRET=<secret>` on the backend and trigger a daily cron job with header `X-Cron-Secret: <secret>`.
   - **Production Index Sync:** Run `npm run db:indexes` after schema updates when `NODE_ENV=production` disables runtime `autoIndex`.
3. **Frontend (Vercel):**
   - Root: `frontend`, Build: `npm run build` (runs `scripts/verify-deploy-config.mjs` to catch placeholder URLs), Output: `dist`.
   - Update [`frontend/vercel.json`](./frontend/vercel.json) rewrite target to your Render API domain (`https://<your-render-service>.onrender.com/api/...`), OR set `VITE_API_BASE_URL` for direct cross-origin requests (alongside `CROSS_ORIGIN_COOKIES=true` on the backend).
   - Configure `API_URL`, `APP_URL`, `MAIL_WEBHOOK_SECRET`, and `SMTP_HOST` / `SMTP_PORT` / `SMTP_SECURE` / `SMTP_USER` / `SMTP_PASS` / `SMTP_FROM` on Vercel so [`frontend/api/send-credentials.js`](./frontend/api/send-credentials.js) and [`frontend/api/send-reset-email.js`](./frontend/api/send-reset-email.js) deliver both employee credentials and password reset emails via Nodemailer. Keep `VITE_ENABLE_DEMO_LOGIN` unset/`false` in production.
