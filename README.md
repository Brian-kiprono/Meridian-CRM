# Meridian CRM

Enterprise-grade, multi-tenant Customer Relationship Management (CRM) SaaS platform built with React 19, TypeScript, Tailwind CSS v4, Express, Recharts, Zod, Zustand, and Google Firebase (Authentication, Cloud Firestore, and Firebase Storage).

Meridian CRM operates cleanly in two explicit modes without silent fallbacks:
- **Mode A — Local Demo Mode (`CRM_DATA_MODE=demo`)**: Persistent browser storage via IndexedDB seeded with two isolated enterprise organizations (`Northstar Cloud Systems` and `Helios Biotech Group`), all 6 RBAC role personas, realistic leads, multi-pipeline deals, support cases, campaigns, tasks, and automation workflows.
- **Mode B — Production Firebase Mode (`CRM_DATA_MODE=firebase`)**: Real multi-tenant Cloud Firestore persistence, Firebase Authentication (Email/Password + Google Sign-In), Firebase Storage file uploads, and server-enforced Firestore & Storage Security Rules.

---

## Core Modules & Capabilities

1. **Multi-Tenant Organization Isolation**: Strict `/organizations/{orgId}` data partitioning with workspace switcher and new tenant provisioning.
2. **Role-Based Access Control (RBAC)**: `super_admin`, `org_admin`, `sales_manager`, `sales_rep`, `marketing_manager`, and `support_agent`, enforced in `src/lib/security/rbac.ts`, repositories, and `firestore.rules`.
3. **Executive Dashboard & Business Intelligence**: Live KPIs, weighted pipeline forecasts, Recharts analytics, date/owner/pipeline filters, print-ready reports, and formula-injection-safe CSV exports.
4. **Customer 360**: Unified account hub with linked contacts, opportunities, activity timeline, manual call/meeting/note logging, tasks, and file attachments.
5. **Contact Deduplication & Merge**: Normalized email duplicate detection (`normalizedEmail`) and safe contact merge preserving history.
6. **Lead Management & Atomic Conversion**: Lead scoring, qualification, and atomic conversion into Customer + Contact + Opportunity + Activity log.
7. **Sales Pipeline & Deal 360**: Interactive drag-and-drop Kanban board + stage dropdown fallback, multiple pipelines, weighted probabilities, and stage-lock protection on closed deals.
8. **Tasks, Activity Timeline & Calendar**: Priority/status task tracking, overdue alerts, Month/Week/Day calendar views with timezone conversion.
9. **Campaigns & Support Cases**: Campaign ROI & lead attribution; support tickets with SLA priorities and public vs. internal-only agent notes.
10. **Workflow Automation Engine**: Event triggers, conditional rules, and idempotent executions (`idempotencyKey`) with execution history.
11. **Team, Hashed Invitations & Audit Logs**: Single-use SHA-256 hashed invite tokens, role governance, suspension controls, and append-only audit trails.
12. **Global Search (`Ctrl/Cmd + K`) & CSV Import/Export Wizard**: Permission-aware debounced search and validated RFC-4180 CSV import/export.

---

## Tech Stack

- **Frontend**: React 19, TypeScript, Vite 8, Tailwind CSS v4, Recharts, Lucide Icons, Zustand, Zod
- **Backend Server**: Express (`server.ts`) with security headers, `/api` rate limiting, `/api/health`, `/api/integrations/status`, and `/api/auth/verify` (`firebase-admin`)
- **Database & Auth**: Cloud Firestore, Firebase Authentication, Firebase Storage (Production) / IndexedDB (Local Demo)
- **Testing & Linting**: Vitest, React Testing Library, `@testing-library/jest-dom`, ESLint + `@firebase/eslint-plugin-security-rules`

---

## Local Setup & VS Code Commands

### 1. Prerequisites
- Node.js `20+` (or `22+`) and `npm`
- Optional for Production Mode: A Firebase project with Auth, Firestore, and Storage enabled

### 2. Installation
```bash
npm install
cp .env.example .env
```

### 3. Run Locally
```bash
npm run dev
```
Open [http://localhost:3000](http://localhost:3000). The app starts in **Local Demo Mode** by default. Use the top-right **Demo Persona** switcher or **Workspace Switcher** to verify RBAC permissions and multi-tenant isolation immediately.

### 4. Available Scripts
```bash
npm run dev        # Start Express + Vite dev server on port 3000
npm run build      # Build production SPA bundle into dist/
npm run start      # Serve production build via Express on port 3000
npm run typecheck  # Run strict TypeScript compiler checks (tsc --noEmit)
npm run lint       # Run TypeScript check + Firebase security rules linter
npm run test       # Run Vitest unit, security, and React Testing Library suites
```

---

## Firebase Production Setup

1. Ensure `firebase-applet-config.json` contains your valid Firebase `apiKey`, `projectId`, `firestoreDatabaseId`, and `storageBucket`.
2. In the Firebase Console, enable **Authentication** providers (**Email/Password** and **Google**).
3. Deploy Firestore rules, indexes, and Storage rules:
   ```bash
   firebase deploy --only firestore:rules,firestore:indexes,storage
   ```
4. Set `CRM_DATA_MODE=firebase` and `VITE_CRM_DATA_MODE=firebase` in `.env` (or switch live from **Settings → Mode & Integrations**).

---

## Deployment (Vercel & Netlify)

- **Vercel**: Configured via `vercel.json` (`npm run build` -> `dist/`, SPA rewrites, security headers). Add `VITE_CRM_DATA_MODE` and optional server env vars in Vercel Project Settings.
- **Netlify**: Configured via `netlify.toml` (`npm run build` -> `dist/`, SPA fallback redirect, security headers).

---

## Documentation

- [Database & Multi-Tenant Model](./docs/DATABASE.md)
- [Security, RBAC & Firestore Rules](./docs/SECURITY.md)
- [Firebase Schema Blueprint](./firebase-blueprint.json)

---

## GitHub Initialization

```bash
git init
git add .
git commit -m "feat: initial Meridian CRM enterprise multi-tenant SaaS platform"
git branch -M main
```

---

## License

MIT — see [LICENSE](./LICENSE).
