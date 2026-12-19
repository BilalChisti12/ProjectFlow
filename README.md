# ProjectFlow

A multi-tenant project management app where the **backend** decides who can do what, not the UI.

Most Kanban demos let anyone drag any card anywhere. ProjectFlow doesn't. It has four role portals, a real review gate before work is marked done, private tasks, and an audit log. Built end to end on the MERN stack.

**Live app:** https://projectflow-nine-tau.vercel.app
<!-- **Demo video:** `[ADD_VIDEO_LINK]` -->

---

## At a glance

| | |
| :--- | :--- |
| Roles | Admin, Project Manager, Team Lead, Team Member |
| API | 74 REST endpoints, 14 routers |
| Data | 13 MongoDB models, 42 indexes |
| Access control | 29 permissions, 37 audited actions |
| Tests | 56 automated tests across 13 suites |

---

## Screenshots

### Login & Theme
![Login](docs/screenshots/01-login.gif.gif)

### Admin Dashboard
![Admin Dashboard](docs/screenshots/02-admin-dashboard.gif.gif)

### Kanban Board
![Kanban Board](docs/screenshots/03-kanban-board.gif.gif)

### Task Drawer
![Task Drawer](docs/screenshots/04-task-drawer.gif.gif)

### One-Time Credentials Modal
![Credentials Modal](docs/screenshots/05-credentials-modal.gif.gif)

### Team Lead Review Queue
![Review Queue](docs/screenshots/06-review-queue.gif.gif)

### Reports & Analytics
![Reports](docs/screenshots/07-reports.gif)

### Member Dashboard (Dark Mode)
![Member Dark Mode](docs/screenshots/08-member-dark.gif)

### Mobile View
<img src="docs/screenshots/09-mobile.jpg.jpeg" alt="Mobile View" width="320" />

---

## The four portals

Same app, four different experiences. The sidebar, dashboard and API access all change with the role.

**Admin** runs the whole workspace.
- Executive dashboard with project health, workforce split and a 7-stage task bar.
- Employee directory. Adding someone generates a temporary password and emails it.
- Teams, projects, staffing, audit logs and workspace settings.
- Can create new workspaces and delete one (only after typing its exact slug).

**Project Manager** owns delivery on assigned projects.
- Milestones, major tasks, dependencies and project announcements.
- Team workload view. Anyone with 5 or more open tasks gets a High Load badge.
- Reports on projects, teams, overdue work and milestones.

**Team Lead** turns PM work into team work.
- Can't create root tasks. Only subtasks under an existing task.
- Review queue: approve a task, or send it back with feedback.
- Approves or declines deadline extension requests.

**Team Member** sees only their own work.
- Kanban and list views, comments, file uploads, blocker reports.
- Can't mark anything Completed. They submit for review.
- Can't see other people's private tasks, even with a guessed ID.

---

## Try it

Seed the demo data (see setup below) and use the quick-fill buttons on the login page.

| Role | Email | Password |
| :--- | :--- | :--- |
| Admin | admin@projectflow.dev | Password123 |
| Project Manager | pm@projectflow.dev | Password123 |
| Team Lead | lead@projectflow.dev | Password123 |
| Member (Dev) | dev@projectflow.dev | Password123 |
| Member (QA) | qa@projectflow.dev | Password123 |

**Three quick things worth testing:**
1. As Arjun (Dev), try moving `PF-6` to In Progress. It depends on `PF-2`, so the backend refuses and the board rolls back.
2. As Rohan (Team Lead), approve `PF-2`. `PF-6` unlocks automatically.
3. As Arjun, open the status dropdown on any task. "Completed" isn't there. Calling the API directly gets a `403`.

---

## Features

**Tasks and board**
- 7 stages: Backlog, To Do, In Progress, In Review, Changes Requested, Completed, Blocked.
- Drag and drop with keyboard support, plus a dropdown fallback on every card.
- Optimistic updates that roll back when the server says no.
- Subtasks, dependencies, and circular dependency detection.
- Task keys (PF-1, PF-2...) that stay unique under concurrent requests.
- Blocker escalation and deadline extension requests.

**Review and collaboration**
- Review gate with mandatory feedback on rejection.
- One-level threaded comments with inline editing.
- File attachments on tasks and projects.
- Milestones, scoped announcements, resource requests.
- Notifications with personal preferences and deadline alerts.

**Admin and governance**
- Closed onboarding. No public signup.
- Forced password change on first login.
- Workspace-scoped deactivation and last-admin protection.
- Append-only audit log.

**Reports and polish**
- Five report tabs with CSV export and print to PDF.
- Timezone-correct "Due Today" and "Overdue".
- Light and dark theme with no flash on load.
- Mobile layout and keyboard shortcuts.

---

## Tech stack

| Layer | Tools |
| :--- | :--- |
| Frontend | React 19, Vite, Tailwind CSS v4, React Router v7, TanStack Query v5, dnd-kit, Zod |
| Backend | Node.js 22, Express, MongoDB, Mongoose, JWT, Multer, Zod, Helmet |
| Hosting | Vercel (SPA, API proxy, mail functions), Render (API), MongoDB Atlas (data and GridFS) |
| Email | Nodemailer inside Vercel serverless functions |
| Optional | Redis for cache and rate limits, S3 or Cloudflare R2 for file storage |
| Testing | Vitest, Supertest, React Testing Library, ESLint |

---

## Requirements implemented

### Functional

- Login, logout, profile editing, password change and forced first-login change.
- One-time first Admin setup that locks itself after the first user exists.
- Forgot and reset password with expiring single-use links.
- Multiple workspaces with create, rename, slug change, switching and safe delete.
- Employee directory with generated temporary passwords and email delivery.
- Teams, projects with immutable keys, and staffing where Lead and Member roles can't overlap.
- Kanban and list views with the 7-stage flow, subtasks, dependencies and review gate.
- Milestones, comments, attachments, announcements and resource requests.
- In-app notifications with preferences and deadline alerts.
- Role-specific dashboards, schedules, reports (print and CSV) and Admin audit logs.

### Non-functional

**Security**
- Passwords hashed with scrypt. Old bcrypt hashes upgrade on login.
- Unknown emails still run a dummy hash check, so login timing doesn't leak who exists.
- JWT lives in an HttpOnly cookie. Nothing sensitive in localStorage.
- Password changes and resets revoke every active session through a token version.
- Strict CORS, layered CSRF checks, Helmet headers, JSON-only bodies and a 256 KB body cap.
- Three-tier rate limiting, 15 login attempts per 15 minutes per IP and email.
- Zod strips unknown fields, so mass assignment doesn't work.
- Search input is regex-escaped. CSV exports guard against formula injection.

**Data and tenancy**
- Every record is locked to its workspace. Cross-workspace access is tested.
- Private tasks are invisible to other Members.
- Uploads are checked by extension, MIME type and real file signature. 5 MB per file, 250 MB per workspace.
- MongoDB transactions where the database supports them, with a local fallback.

**Performance**
- Optional Redis cache with an in-memory fallback.
- Dashboards and reports run as single aggregation queries.
- Lazy-loaded pages, split vendor bundles, gzip compression.

**Reliability**
- Environment variables validated at boot. Missing ones fail fast.
- Health check answers immediately and reports degraded until the database connects.
- Request IDs, structured logs without query strings, and clean error responses with no stack traces.
- Graceful shutdown and keep-alive tuned for Render.

**Accessibility and quality**
- Focus traps, keyboard navigation, reduced-motion support.
- 56 automated tests: 27 backend integration tests on a real MongoDB, 29 frontend tests.

---

## Architecture

```mermaid
flowchart LR
    User["React SPA"] --> Vercel["Vercel (static + proxy)"]
    Vercel -->|/api| API["Express API on Render"]
    Vercel --> Mail["Serverless mailers"]
    API -->|HTTPS relay| Mail
    Mail --> SMTP["SMTP"]
    API --> Mongo[("MongoDB Atlas + GridFS")]
    API -.-> Redis[("Redis, optional")]
    API -.-> S3[("S3 / R2, optional")]
```

The frontend and API share one domain through the Vercel proxy, so session cookies stay first-party.

The backend is layered: routes, then validators, then controllers, then services, then models. Permissions and tenant checks sit in middleware before any controller runs.

```text
ProjectFlow/
├── backend/    routes, controllers, services, models, middleware, tests
├── frontend/   React app, role dashboards, Kanban, serverless mailers
├── docs/       screenshots
└── render.yaml
```

**Two design choices worth knowing about:**

- Render's free tier blocks SMTP. So the API sends reset emails as an authenticated HTTPS call to a Vercel function, which does the actual sending.
- No WebSockets. Queries refresh through TanStack Query invalidation, which keeps the hosting stateless and free.

---

## Setup

You need Node.js 20 or newer and a MongoDB (local or Atlas).

```bash
git clone https://github.com/<your-username>/<your-repo>.git
cd ProjectFlow
cd backend && npm install
cd ../frontend && npm install
```

Copy `backend/.env.example` to `backend/.env` and `frontend/.env.example` to `frontend/.env`. The backend needs at least these:

```env
MONGO_URI=mongodb://127.0.0.1:27017/projectflow
JWT_SECRET=<32+ random characters>
CORS_ORIGIN=http://localhost:5173
APP_URL=http://localhost:5173
```

SMTP is optional locally. Without it, the app shows copyable credentials in the UI instead of sending email.

## Run

```bash
cd backend && npm run seed     # optional demo data
cd backend && npm run dev      # terminal 1
cd frontend && npm run dev     # terminal 2
```

Open http://localhost:5173. If you skipped seeding, enable setup in `backend/.env` and visit `/setup` to create the first Admin.

Run the checks with `npm run lint && npm test` in each folder.

---

## AI development with Code0

I used **Code0 by Frigga** for self-contained features, not for the whole codebase. I gave it tight scopes tied to our security and tenancy rules, read every diff, and checked the result with ESLint and Vitest before keeping anything.

**Where it helped:**

1. **Forgot and reset password.** Hashed expiring reset tokens, identical responses whether or not the email exists, session revocation after reset, and the HTTPS relay that gets email out from Render.
2. **Employee credential mailer.** Moved credential emails into a Vercel function with CSRF, origin, body size and live Admin checks. Paired it with the locked one-time credentials modal.
3. **Workspace switching.** The switcher and onboarding flow so employees move between workspaces without leaking state, and Admins get live slug previews and workforce sync.

Each of these has tests, so the speed didn't cost verification.

---

## Known limitations

- No live updates. Data refreshes after actions, not through sockets.
- No chart library. Dashboards use plain CSS bars to keep the bundle small and PDFs sharp.
- A few small hardening items are still open: blocking password reuse, query validation on four list endpoints, key redaction in logs, and quota re-checks on direct S3 uploads.
- The login quick-fill buttons are for evaluation and get switched off before any public launch.
