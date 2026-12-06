# Meridian CRM Security Specification (Phase 0 TDD)

## 1. Core Data Invariants
1. **Tenant Isolation**: Every CRM entity (`customers`, `contacts`, `leads`, `pipelines`, `opportunities`, `tasks`, `activities`, `calendarEvents`, `campaigns`, `supportTickets`, `notifications`, `automationRules`, `automationExecutions`, `files`, `auditLogs`) is strictly scoped under `/organizations/{orgId}` and must store `orgId == orgId`. Access requires an active membership document at `/organizations/{orgId}/members/{request.auth.uid}` with `status == 'active'`.
2. **Verified Identity**: All Firestore writes and organization reads require `request.auth != null && request.auth.token.email_verified == true`.
3. **Anti-Privilege-Escalation**: Non-admin members cannot create or modify `/organizations/{orgId}/members/{userId}` with `role` set to `org_admin` or `super_admin`, nor can a user escalate their own role.
4. **Role-Scoped Ownership**: Sales Representatives (`sales_rep`) can only update leads/contacts/opportunities assigned to `request.auth.uid` (unless promoted to `sales_manager` or `org_admin`). Support Agents cannot alter sales pipelines or marketing campaigns.
5. **Immutable Audit Trail**: `/organizations/{orgId}/auditLogs/{logId}` supports `create` and authorized admin `read`, and strictly forbids `update` and `delete`.
6. **Terminal State Protection**: Closed opportunities (`closed_won`, `closed_lost`) cannot be arbitrarily mutated by non-admin/non-manager users.
7. **PII Isolation**: `/users/{userId}` containing personal email and preferences is strictly readable and writable only by `request.auth.uid == userId` (or platform admins).

## 2. The "Dirty Dozen" Adversarial Payloads
Every one of these payloads MUST yield `PERMISSION_DENIED`:
1. **Cross-Tenant Customer Read**: User in `org_alpha` queries `/organizations/org_beta/customers`.
2. **Cross-Tenant Write Injection**: User in `org_alpha` creates `/organizations/org_beta/leads/lead_x` with `orgId: "org_alpha"`.
3. **Self-Role Escalation**: `sales_rep` updates `/organizations/org_alpha/members/{uid}` to `{ role: "org_admin" }`.
4. **Shadow Field Injection**: Member creates customer with `{ ..., isVerifiedEnterprise: true, shadowAdmin: true }`.
5. **Unverified Email Bypass**: Authenticated user with `email_verified: false` attempts `create` on `/organizations/org_alpha/customers/c1`.
6. **ID Poisoning (Denial of Wallet)**: Attacker writes document at `/organizations/org_alpha/customers/${'a'.repeat(200)}`.
7. **Oversized String Exhaustion**: Attacker writes customer with `notes` exceeding 5000 characters.
8. **Audit Log Tampering**: Org admin attempts `update` or `delete` on `/organizations/org_alpha/auditLogs/log_1`.
9. **Other User PII Read**: Authenticated user reads `/users/other_uid`.
10. **Owner Spoofing on Activity**: User creates `/organizations/org_alpha/activities/act_1` with `actorId: "someone_else"`.
11. **Non-Admin Pipeline Deletion**: `sales_rep` attempts `delete` on `/organizations/org_alpha/pipelines/default`.
12. **Cross-User Notification Read/Modify**: User attempts to list or mark-as-read `/organizations/org_alpha/notifications` belonging to `recipientId: "other_uid"`.
