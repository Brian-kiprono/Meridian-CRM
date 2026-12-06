# Meridian CRM — Multi-Tenant Database Architecture

## Overview

Meridian CRM uses a strict tenant-isolated hierarchy under `/organizations/{orgId}` defined in `firebase-blueprint.json` and mirrored identically in the local IndexedDB adapter (`src/services/repositories/demoIndexedDbAdapter.ts`).

## Collections & Hierarchy

```text
/admins/{userId}
/users/{userId}
/organizations/{orgId}
  ├── /members/{userId}
  ├── /invitations/{inviteId}
  ├── /customers/{customerId}
  ├── /contacts/{contactId}
  ├── /leads/{leadId}
  ├── /pipelines/{pipelineId}
  ├── /opportunities/{opportunityId}
  ├── /tasks/{taskId}
  ├── /activities/{activityId}
  ├── /calendarEvents/{eventId}
  ├── /campaigns/{campaignId}
  ├── /supportTickets/{ticketId}
  ├── /supportComments/{commentId}
  ├── /notifications/{notificationId}
  ├── /automationRules/{ruleId}
  ├── /automationExecutions/{executionId}
  ├── /files/{fileId}
  ├── /products/{productId}
  ├── /customFields/{fieldId}
  └── /auditLogs/{logId}
```

## Key Design Decisions

1. **Tenant Scoping**: Every business entity lives inside `/organizations/{orgId}` and carries an explicit `orgId` field validated on write in `firestore.rules`. Cross-organization queries are impossible by design.
2. **Normalized Email Deduplication**: Contacts store `normalizedEmail = email.trim().toLowerCase()`. Duplicate detection groups active contacts by normalized email and offers safe merging that preserves customer/deal history.
3. **Atomic Lead Conversion**: Converting a lead uses a Firestore `writeBatch()` (or transactional memory commit in Demo Mode) to create the Customer, Contact (or link existing), Opportunity, Activity log, and update Lead status to `converted` in a single atomic commit.
4. **Idempotent Automation Executions**: Every rule run records `idempotencyKey = "${ruleId}:${trigger}:${entityId}"` so repeated record updates never spawn duplicate follow-up tasks or notifications.
5. **Composite Indexes**: Defined in `firestore.indexes.json` for `customers`, `contacts`, `leads`, `opportunities`, `tasks`, `activities`, `supportTickets`, `notifications`, and `auditLogs`.
6. **File Storage**: Production attachments upload to Firebase Storage under `organizations/{orgId}/files/{entityType}/{entityId}/{fileName}` with metadata tracked in Firestore. Demo Mode stores validated base64 data URLs inside IndexedDB (`demoBlobDataUrl`), capped at 10 MB and restricted by MIME allowlist.
