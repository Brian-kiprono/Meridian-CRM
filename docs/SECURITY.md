# Meridian CRM — Security & RBAC Architecture

## Eight-Pillar Firestore Security Rules

`firestore.rules` enforces tenant isolation and role authorization directly on Google Cloud Firestore:

1. **Authentication & Email Verification**: All CRM organization operations require `request.auth != null` and `request.auth.token.email_verified == true`.
2. **Active Membership Enforcement**: Helpers `isActiveMember(orgId)` and `memberRole(orgId)` verify that `/organizations/{orgId}/members/{request.auth.uid}` exists and has `status == 'active'`.
3. **Role-Based Access Control (RBAC)**:
   - `super_admin` / `org_admin`: Full organization governance, team invites, role updates, settings, automation management, audit logs.
   - `sales_manager`: Full pipeline oversight, lead conversion, reopening closed deals, CSV export.
   - `sales_rep`: CRUD on owned leads, contacts, opportunities, tasks, calendar events, and customer activity logs. Blocked from deleting accounts, modifying closed deals, changing roles, or reading audit logs.
   - `marketing_manager`: Campaign CRUD, lead generation/attribution, marketing CSV exports.
   - `support_agent`: Support cases, internal vs public case comments, SLA resolution, customer read access.
4. **Immutable Ownership & Tenant Fields**: `orgId`, `createdAt`, and `createdBy` / `actorId` cannot be mutated after creation.
5. **Privilege Escalation Prevention**: Only `org_admin` / `super_admin` can modify `/members/{userId}` roles, and `org_admin` cannot assign `super_admin`.
6. **Append-Only Audit Logs**: `/auditLogs/{logId}` allows create by active members with `actorId == request.auth.uid`; `update` and `delete` are permanently denied (`allow update, delete: if false`).
7. **Storage Rules (`storage.rules`)**: Restricts uploads to verified active organization members, caps file size at 10 MB (`10 * 1024 * 1024`), and enforces a strict MIME allowlist (`pdf`, `png`, `jpeg`, `webp`, `csv`, `plain`).

## Application Security Controls

- **Zod Schema Validation**: All entity inputs are validated in `src/schemas/crmSchemas.ts`, including `isSafeHttpUrl()` rejecting `javascript:` and `data:` URLs.
- **CSV Formula Injection Protection**: `src/lib/utils/csv.ts` escapes cells starting with `=`, `+`, `-`, `@`, `\t`, or `\r` with a leading `'`.
- **Single-Use Hashed Invitations**: Raw invitation tokens are displayed once on creation and persisted solely as SHA-256 hashes (`tokenHash`).
- **Express Security Headers & Rate Limiting**: `server.ts` applies `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, `HSTS` (production), and a 120 req/min `/api` rate limiter.
- **No Silent Mock Fallback**: Setting `CRM_DATA_MODE=firebase` (`VITE_CRM_DATA_MODE=firebase`) without valid credentials renders a clear Configuration Error screen rather than silently loading demo data.
