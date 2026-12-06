import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { deleteObject, getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import {
  getFirebaseServices,
  handleFirestoreError,
  OperationType,
} from '../../lib/firebase/client';
import {
  assertPermission,
  canAssignRole,
  canModifyOwnedRecord,
} from '../../lib/security/rbac';
import { generateId, normalizeEmail } from '../../lib/utils/formatters';
import type {
  Activity,
  AuditLog,
  AutomationExecution,
  AutomationRule,
  CalendarEvent,
  Campaign,
  Contact,
  CrmFile,
  Customer,
  CustomFieldDefinition,
  Invitation,
  Lead,
  Notification,
  Opportunity,
  OpportunityStage,
  Organization,
  OrgMember,
  Pipeline,
  Product,
  Role,
  SupportComment,
  SupportTicket,
  Task,
  WorkspaceDataset,
} from '../../types/crm';
import {
  getStageProbability,
  type ICrmRepository,
  validateStageTransition,
} from './crmRepository';

function toIso(val: unknown): string {
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (typeof val === 'string') return val;
  return new Date().toISOString();
}

function mapDocs<T>(docs: { data: () => Record<string, unknown> }[]): T[] {
  return docs.map((d) => {
    const raw = d.data();
    const converted: Record<string, unknown> = { ...raw };
    ['createdAt', 'updatedAt', 'joinedAt', 'occurredAt', 'executedAt', 'closedAt'].forEach(
      (field) => {
        if (converted[field] !== undefined) {
          converted[field] = toIso(converted[field]);
        }
      }
    );
    return converted as unknown as T;
  });
}

export class FirebaseCrmRepository implements ICrmRepository {
  getMode(): 'demo' | 'firebase' {
    return 'firebase';
  }

  async listUserOrganizations(userId: string): Promise<Organization[]> {
    const { db } = getFirebaseServices();
    try {
      const userSnap = await getDoc(doc(db, 'users', userId));
      const activeOrgId = userSnap.exists() ? (userSnap.data().activeOrgId as string | undefined) : undefined;
      if (!activeOrgId) return [];
      const orgSnap = await getDoc(doc(db, 'organizations', activeOrgId));
      if (!orgSnap.exists()) return [];
      return mapDocs<Organization>([{ data: () => orgSnap.data() }]);
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, `users/${userId}`);
    }
  }

  async createOrganization(
    input: { name: string; industry: string; timezone: string; currency: string },
    actor: { uid: string; email: string; displayName: string }
  ): Promise<Organization> {
    const { db } = getFirebaseServices();
    const orgId = generateId('org');
    const pipeId = generateId('pipe');
    const batch = writeBatch(db);
    const nowIso = new Date().toISOString();

    try {
      batch.set(doc(db, 'organizations', orgId), {
        id: orgId,
        name: input.name,
        industry: input.industry,
        website: '',
        address: '',
        timezone: input.timezone || 'UTC',
        currency: input.currency || 'USD',
        dateFormat: 'MMM d, yyyy',
        numberFormat: 'en-US',
        ownerId: actor.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      batch.set(doc(db, 'organizations', orgId, 'members', actor.uid), {
        userId: actor.uid,
        orgId,
        email: actor.email,
        displayName: actor.displayName || actor.email,
        title: 'Organization Owner',
        role: 'org_admin',
        status: 'active',
        joinedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      batch.set(doc(db, 'organizations', orgId, 'pipelines', pipeId), {
        id: pipeId,
        orgId,
        name: 'Enterprise Sales Pipeline',
        isDefault: true,
        stageIds: [
          'prospecting',
          'qualification',
          'needs_analysis',
          'proposal',
          'negotiation',
          'closed_won',
          'closed_lost',
        ],
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      batch.set(
        doc(db, 'users', actor.uid),
        {
          uid: actor.uid,
          email: actor.email,
          displayName: actor.displayName || actor.email,
          timezone: input.timezone || 'UTC',
          theme: 'system',
          activeOrgId: orgId,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );

      await batch.commit();

      return {
        id: orgId,
        name: input.name,
        industry: input.industry,
        website: '',
        address: '',
        timezone: input.timezone || 'UTC',
        currency: input.currency || 'USD',
        dateFormat: 'MMM d, yyyy',
        numberFormat: 'en-US',
        ownerId: actor.uid,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `organizations/${orgId}`);
    }
  }

  async loadWorkspace(orgId: string, actorUserId: string): Promise<WorkspaceDataset> {
    const { db } = getFirebaseServices();
    try {
      const orgSnap = await getDoc(doc(db, 'organizations', orgId));
      if (!orgSnap.exists()) throw new Error('Organization not found.');
      const [organization] = mapDocs<Organization>([{ data: () => orgSnap.data() }]);

      const qLimit = 100;
      const [
        membersSnap,
        custSnap,
        contSnap,
        leadSnap,
        pipeSnap,
        oppSnap,
        taskSnap,
        actSnap,
        calSnap,
        campSnap,
        ticketSnap,
        notifSnap,
        ruleSnap,
        execSnap,
        fileSnap,
      ] = await Promise.all([
        getDocs(query(collection(db, 'organizations', orgId, 'members'), where('orgId', '==', orgId), limit(qLimit))),
        getDocs(query(collection(db, 'organizations', orgId, 'customers'), where('orgId', '==', orgId), limit(qLimit))),
        getDocs(query(collection(db, 'organizations', orgId, 'contacts'), where('orgId', '==', orgId), limit(qLimit))),
        getDocs(query(collection(db, 'organizations', orgId, 'leads'), where('orgId', '==', orgId), limit(qLimit))),
        getDocs(query(collection(db, 'organizations', orgId, 'pipelines'), where('orgId', '==', orgId), limit(20))),
        getDocs(query(collection(db, 'organizations', orgId, 'opportunities'), where('orgId', '==', orgId), limit(qLimit))),
        getDocs(query(collection(db, 'organizations', orgId, 'tasks'), where('orgId', '==', orgId), limit(qLimit))),
        getDocs(query(collection(db, 'organizations', orgId, 'activities'), where('orgId', '==', orgId), limit(qLimit))),
        getDocs(query(collection(db, 'organizations', orgId, 'calendarEvents'), where('orgId', '==', orgId), limit(qLimit))),
        getDocs(query(collection(db, 'organizations', orgId, 'campaigns'), where('orgId', '==', orgId), limit(qLimit))),
        getDocs(query(collection(db, 'organizations', orgId, 'supportTickets'), where('orgId', '==', orgId), limit(qLimit))),
        getDocs(
          query(
            collection(db, 'organizations', orgId, 'notifications'),
            where('orgId', '==', orgId),
            where('recipientId', '==', actorUserId),
            orderBy('createdAt', 'desc'),
            limit(50)
          )
        ),
        getDocs(query(collection(db, 'organizations', orgId, 'automationRules'), where('orgId', '==', orgId), limit(50))),
        getDocs(query(collection(db, 'organizations', orgId, 'automationExecutions'), where('orgId', '==', orgId), limit(50))),
        getDocs(query(collection(db, 'organizations', orgId, 'files'), where('orgId', '==', orgId), limit(100))),
      ]);

      const members = mapDocs<OrgMember>(membersSnap.docs);
      const currentMember = members.find((m) => m.userId === actorUserId);

      let invitations: Invitation[] = [];
      let auditLogs: AuditLog[] = [];
      if (currentMember && (currentMember.role === 'org_admin' || currentMember.role === 'super_admin')) {
        const [invSnap, audSnap] = await Promise.all([
          getDocs(query(collection(db, 'organizations', orgId, 'invitations'), where('orgId', '==', orgId), limit(50))),
          getDocs(query(collection(db, 'organizations', orgId, 'auditLogs'), where('orgId', '==', orgId), orderBy('createdAt', 'desc'), limit(100))),
        ]);
        invitations = mapDocs<Invitation>(invSnap.docs);
        auditLogs = mapDocs<AuditLog>(audSnap.docs);
      }

      return {
        organization,
        members,
        invitations,
        customers: mapDocs<Customer>(custSnap.docs),
        contacts: mapDocs<Contact>(contSnap.docs),
        leads: mapDocs<Lead>(leadSnap.docs),
        pipelines: mapDocs<Pipeline>(pipeSnap.docs),
        opportunities: mapDocs<Opportunity>(oppSnap.docs),
        tasks: mapDocs<Task>(taskSnap.docs),
        activities: mapDocs<Activity>(actSnap.docs),
        calendarEvents: mapDocs<CalendarEvent>(calSnap.docs),
        campaigns: mapDocs<Campaign>(campSnap.docs),
        supportTickets: mapDocs<SupportTicket>(ticketSnap.docs),
        supportComments: [],
        notifications: mapDocs<Notification>(notifSnap.docs),
        automationRules: mapDocs<AutomationRule>(ruleSnap.docs),
        automationExecutions: mapDocs<AutomationExecution>(execSnap.docs),
        files: mapDocs<CrmFile>(fileSnap.docs),
        products: [],
        customFields: [],
        auditLogs,
      };
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, `organizations/${orgId}`);
    }
  }

  async updateOrganization(
    orgId: string,
    patch: Partial<Organization>,
    actor: OrgMember
  ): Promise<Organization> {
    assertPermission(actor, 'settings:manage');
    const { db } = getFirebaseServices();
    const path = `organizations/${orgId}`;
    try {
      await updateDoc(doc(db, 'organizations', orgId), {
        ...patch,
        updatedAt: serverTimestamp(),
      });
      const snap = await getDoc(doc(db, 'organizations', orgId));
      return mapDocs<Organization>([{ data: () => snap.data()! }])[0];
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  }

  async inviteMember(
    orgId: string,
    input: { email: string; role: Exclude<Role, 'super_admin'> },
    actor: OrgMember
  ): Promise<{ invitation: Invitation; rawToken: string }> {
    assertPermission(actor, 'team:manage');
    if (!canAssignRole(actor.role, input.role)) {
      throw new Error('Permission denied: Cannot invite user with higher privilege.');
    }
    const { db } = getFirebaseServices();
    const id = generateId('inv');
    const rawToken = generateId('tok');
    const now = new Date().toISOString();
    const expiresAt = new Date(Date.now() + 7 * 86400000).toISOString();
    const invitation: Invitation = {
      id,
      orgId,
      email: normalizeEmail(input.email),
      role: input.role,
      tokenHash: `sha_${rawToken}`,
      invitedBy: actor.userId,
      status: 'pending',
      expiresAt,
      createdAt: now,
      updatedAt: now,
    };
    try {
      await setDoc(doc(db, 'organizations', orgId, 'invitations', id), {
        ...invitation,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return { invitation, rawToken };
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `organizations/${orgId}/invitations/${id}`);
    }
  }

  async revokeInvitation(orgId: string, inviteId: string, actor: OrgMember): Promise<void> {
    assertPermission(actor, 'team:manage');
    const { db } = getFirebaseServices();
    try {
      await updateDoc(doc(db, 'organizations', orgId, 'invitations', inviteId), {
        status: 'revoked',
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `organizations/${orgId}/invitations/${inviteId}`);
    }
  }

  async updateMemberRole(
    orgId: string,
    targetUserId: string,
    role: Role,
    actor: OrgMember
  ): Promise<OrgMember> {
    assertPermission(actor, 'team:manage');
    if (!canAssignRole(actor.role, role)) {
      throw new Error('Permission denied: Cannot assign privileged role.');
    }
    const { db } = getFirebaseServices();
    const refDoc = doc(db, 'organizations', orgId, 'members', targetUserId);
    try {
      await updateDoc(refDoc, { role, updatedAt: serverTimestamp() });
      const snap = await getDoc(refDoc);
      return mapDocs<OrgMember>([{ data: () => snap.data()! }])[0];
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `organizations/${orgId}/members/${targetUserId}`);
    }
  }

  async toggleMemberStatus(
    orgId: string,
    targetUserId: string,
    status: 'active' | 'suspended',
    actor: OrgMember
  ): Promise<OrgMember> {
    assertPermission(actor, 'team:manage');
    const { db } = getFirebaseServices();
    const refDoc = doc(db, 'organizations', orgId, 'members', targetUserId);
    try {
      await updateDoc(refDoc, { status, updatedAt: serverTimestamp() });
      const snap = await getDoc(refDoc);
      return mapDocs<OrgMember>([{ data: () => snap.data()! }])[0];
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `organizations/${orgId}/members/${targetUserId}`);
    }
  }

  async removeMember(orgId: string, targetUserId: string, actor: OrgMember): Promise<void> {
    assertPermission(actor, 'team:manage');
    const { db } = getFirebaseServices();
    try {
      await deleteDoc(doc(db, 'organizations', orgId, 'members', targetUserId));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `organizations/${orgId}/members/${targetUserId}`);
    }
  }

  async upsertCustomer(
    orgId: string,
    input: Omit<Customer, 'id' | 'orgId' | 'createdAt' | 'updatedAt'> & { id?: string },
    actor: OrgMember
  ): Promise<Customer> {
    assertPermission(actor, 'customers:write');
    const { db } = getFirebaseServices();
    const id = input.id || generateId('cust');
    const docRef = doc(db, 'organizations', orgId, 'customers', id);
    const now = new Date().toISOString();
    try {
      if (input.id) {
        await updateDoc(docRef, { ...input, updatedAt: serverTimestamp() });
      } else {
        await setDoc(docRef, {
          ...input,
          id,
          orgId,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      return { ...input, id, orgId, createdAt: now, updatedAt: now };
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `organizations/${orgId}/customers/${id}`);
    }
  }

  async deleteCustomer(orgId: string, customerId: string, actor: OrgMember): Promise<void> {
    assertPermission(actor, 'customers:delete');
    const { db } = getFirebaseServices();
    try {
      await deleteDoc(doc(db, 'organizations', orgId, 'customers', customerId));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `organizations/${orgId}/customers/${customerId}`);
    }
  }

  async upsertContact(
    orgId: string,
    input: Omit<Contact, 'id' | 'orgId' | 'normalizedEmail' | 'createdAt' | 'updatedAt'> & {
      id?: string;
    },
    actor: OrgMember
  ): Promise<Contact> {
    assertPermission(actor, 'contacts:write');
    const { db } = getFirebaseServices();
    const id = input.id || generateId('cont');
    const docRef = doc(db, 'organizations', orgId, 'contacts', id);
    const norm = normalizeEmail(input.email);
    const now = new Date().toISOString();
    try {
      if (input.id) {
        await updateDoc(docRef, { ...input, normalizedEmail: norm, updatedAt: serverTimestamp() });
      } else {
        await setDoc(docRef, {
          ...input,
          id,
          orgId,
          normalizedEmail: norm,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      return { ...input, id, orgId, normalizedEmail: norm, createdAt: now, updatedAt: now };
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `organizations/${orgId}/contacts/${id}`);
    }
  }

  async mergeContacts(
    orgId: string,
    primaryContactId: string,
    duplicateContactId: string,
    actor: OrgMember
  ): Promise<Contact> {
    assertPermission(actor, 'contacts:write');
    const { db } = getFirebaseServices();
    try {
      const primaryRef = doc(db, 'organizations', orgId, 'contacts', primaryContactId);
      const dupRef = doc(db, 'organizations', orgId, 'contacts', duplicateContactId);
      const [pSnap, dSnap] = await Promise.all([getDoc(primaryRef), getDoc(dupRef)]);
      if (!pSnap.exists() || !dSnap.exists()) throw new Error('Contact not found.');
      const p = pSnap.data() as Contact;
      const d = dSnap.data() as Contact;
      const batch = writeBatch(db);
      batch.update(primaryRef, {
        phone: p.phone || d.phone,
        jobTitle: p.jobTitle || d.jobTitle,
        notes: [p.notes, d.notes].filter(Boolean).join('\n'),
        updatedAt: serverTimestamp(),
      });
      batch.delete(dupRef);
      await batch.commit();
      return { ...p, updatedAt: new Date().toISOString() };
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `organizations/${orgId}/contacts`);
    }
  }

  async deleteContact(orgId: string, contactId: string, actor: OrgMember): Promise<void> {
    assertPermission(actor, 'contacts:delete');
    const { db } = getFirebaseServices();
    try {
      await deleteDoc(doc(db, 'organizations', orgId, 'contacts', contactId));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `organizations/${orgId}/contacts/${contactId}`);
    }
  }

  async upsertLead(
    orgId: string,
    input: Omit<Lead, 'id' | 'orgId' | 'createdAt' | 'updatedAt'> & { id?: string },
    actor: OrgMember
  ): Promise<Lead> {
    assertPermission(actor, 'leads:write');
    const { db } = getFirebaseServices();
    const id = input.id || generateId('lead');
    const docRef = doc(db, 'organizations', orgId, 'leads', id);
    const now = new Date().toISOString();
    try {
      if (input.id) {
        await updateDoc(docRef, { ...input, updatedAt: serverTimestamp() });
      } else {
        await setDoc(docRef, {
          ...input,
          id,
          orgId,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      return { ...input, id, orgId, createdAt: now, updatedAt: now };
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `organizations/${orgId}/leads/${id}`);
    }
  }

  async convertLead(
    orgId: string,
    leadId: string,
    options: { opportunityName: string; opportunityValue: number; pipelineId: string },
    actor: OrgMember
  ): Promise<{ customer: Customer; contact: Contact; opportunity: Opportunity; lead: Lead }> {
    assertPermission(actor, 'leads:convert');
    const { db } = getFirebaseServices();
    const now = new Date().toISOString();
    try {
      const leadRef = doc(db, 'organizations', orgId, 'leads', leadId);
      const leadSnap = await getDoc(leadRef);
      if (!leadSnap.exists()) throw new Error('Lead not found.');
      const lead = leadSnap.data() as Lead;

      const custId = generateId('cust');
      const contId = generateId('cont');
      const oppId = generateId('opp');
      const parts = lead.name.trim().split(/\s+/);

      const customer: Customer = {
        id: custId,
        orgId,
        name: lead.company,
        industry: lead.industry || 'Technology',
        email: lead.email,
        phone: lead.phone,
        website: '',
        address: '',
        country: 'United States',
        ownerId: lead.ownerId,
        customerType: 'enterprise',
        status: 'active',
        source: lead.source,
        annualRevenue: lead.estimatedValue * 10,
        notes: lead.notes,
        createdAt: now,
        updatedAt: now,
      };

      const contact: Contact = {
        id: contId,
        orgId,
        customerId: custId,
        firstName: parts[0] || lead.name,
        lastName: parts.slice(1).join(' ') || 'Primary',
        email: lead.email,
        normalizedEmail: normalizeEmail(lead.email),
        phone: lead.phone,
        jobTitle: lead.jobTitle,
        department: '',
        ownerId: lead.ownerId,
        leadSource: lead.source,
        status: 'active',
        location: '',
        notes: lead.notes,
        createdAt: now,
        updatedAt: now,
      };

      const opportunity: Opportunity = {
        id: oppId,
        orgId,
        pipelineId: options.pipelineId,
        customerId: custId,
        contactId: contId,
        name: options.opportunityName,
        stage: 'qualification',
        value: options.opportunityValue,
        probability: getStageProbability('qualification'),
        expectedCloseDate: new Date(Date.now() + 45 * 86400000).toISOString().slice(0, 10),
        ownerId: lead.ownerId,
        productCategory: 'Enterprise Platform',
        notes: `Converted from lead ${lead.name}`,
        createdAt: now,
        updatedAt: now,
      };

      const batch = writeBatch(db);
      batch.set(doc(db, 'organizations', orgId, 'customers', custId), {
        ...customer,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, 'organizations', orgId, 'contacts', contId), {
        ...contact,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, 'organizations', orgId, 'opportunities', oppId), {
        ...opportunity,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch.update(leadRef, {
        status: 'converted',
        convertedCustomerId: custId,
        convertedContactId: contId,
        convertedOpportunityId: oppId,
        updatedAt: serverTimestamp(),
      });
      await batch.commit();

      return {
        customer,
        contact,
        opportunity,
        lead: { ...lead, status: 'converted', updatedAt: now },
      };
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `organizations/${orgId}/leads/${leadId}`);
    }
  }

  async deleteLead(orgId: string, leadId: string, actor: OrgMember): Promise<void> {
    assertPermission(actor, 'leads:delete');
    const { db } = getFirebaseServices();
    try {
      await deleteDoc(doc(db, 'organizations', orgId, 'leads', leadId));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `organizations/${orgId}/leads/${leadId}`);
    }
  }

  async upsertPipeline(
    orgId: string,
    input: Omit<Pipeline, 'id' | 'orgId' | 'createdAt' | 'updatedAt'> & { id?: string },
    actor: OrgMember
  ): Promise<Pipeline> {
    assertPermission(actor, 'opportunities:manage_pipelines');
    const { db } = getFirebaseServices();
    const id = input.id || generateId('pipe');
    const now = new Date().toISOString();
    try {
      await setDoc(
        doc(db, 'organizations', orgId, 'pipelines', id),
        { ...input, id, orgId, createdAt: serverTimestamp(), updatedAt: serverTimestamp() },
        { merge: true }
      );
      return { ...input, id, orgId, createdAt: now, updatedAt: now };
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `organizations/${orgId}/pipelines/${id}`);
    }
  }

  async upsertOpportunity(
    orgId: string,
    input: Omit<Opportunity, 'id' | 'orgId' | 'createdAt' | 'updatedAt'> & { id?: string },
    actor: OrgMember
  ): Promise<Opportunity> {
    assertPermission(actor, 'opportunities:write');
    const { db } = getFirebaseServices();
    const id = input.id || generateId('opp');
    const docRef = doc(db, 'organizations', orgId, 'opportunities', id);
    const now = new Date().toISOString();
    try {
      if (input.id) {
        await updateDoc(docRef, { ...input, updatedAt: serverTimestamp() });
      } else {
        await setDoc(docRef, {
          ...input,
          id,
          orgId,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      return { ...input, id, orgId, createdAt: now, updatedAt: now };
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `organizations/${orgId}/opportunities/${id}`);
    }
  }

  async moveOpportunityStage(
    orgId: string,
    oppId: string,
    newStage: OpportunityStage,
    actor: OrgMember
  ): Promise<Opportunity> {
    assertPermission(actor, 'opportunities:write');
    const { db } = getFirebaseServices();
    const docRef = doc(db, 'organizations', orgId, 'opportunities', oppId);
    try {
      const snap = await getDoc(docRef);
      if (!snap.exists()) throw new Error('Opportunity not found.');
      const existing = snap.data() as Opportunity;
      if (!canModifyOwnedRecord(actor, existing.ownerId, 'opportunities:write')) {
        throw new Error('Permission denied.');
      }
      const transition = validateStageTransition(existing.stage, newStage, actor.role);
      if (!transition.allowed) throw new Error(transition.reason);
      const prob = getStageProbability(newStage);
      await updateDoc(docRef, {
        stage: newStage,
        probability: prob,
        updatedAt: serverTimestamp(),
      });
      return {
        ...existing,
        stage: newStage,
        probability: prob,
        updatedAt: new Date().toISOString(),
      };
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `organizations/${orgId}/opportunities/${oppId}`);
    }
  }

  async deleteOpportunity(orgId: string, oppId: string, actor: OrgMember): Promise<void> {
    assertPermission(actor, 'opportunities:delete');
    const { db } = getFirebaseServices();
    try {
      await deleteDoc(doc(db, 'organizations', orgId, 'opportunities', oppId));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `organizations/${orgId}/opportunities/${oppId}`);
    }
  }

  async upsertTask(
    orgId: string,
    input: Omit<Task, 'id' | 'orgId' | 'createdBy' | 'createdAt' | 'updatedAt'> & { id?: string },
    actor: OrgMember
  ): Promise<Task> {
    assertPermission(actor, 'tasks:write');
    const { db } = getFirebaseServices();
    const id = input.id || generateId('task');
    const now = new Date().toISOString();
    try {
      const docRef = doc(db, 'organizations', orgId, 'tasks', id);
      if (input.id) {
        await updateDoc(docRef, { ...input, updatedAt: serverTimestamp() });
      } else {
        await setDoc(docRef, {
          ...input,
          id,
          orgId,
          createdBy: actor.userId,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      return { ...input, id, orgId, createdBy: actor.userId, createdAt: now, updatedAt: now };
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `organizations/${orgId}/tasks/${id}`);
    }
  }

  async logActivity(
    orgId: string,
    input: Omit<Activity, 'id' | 'orgId' | 'actorId' | 'createdAt'>,
    actor: OrgMember
  ): Promise<Activity> {
    assertPermission(actor, 'tasks:write');
    const { db } = getFirebaseServices();
    const id = generateId('act');
    const now = new Date().toISOString();
    try {
      await setDoc(doc(db, 'organizations', orgId, 'activities', id), {
        ...input,
        id,
        orgId,
        actorId: actor.userId,
        createdAt: serverTimestamp(),
      });
      return { ...input, id, orgId, actorId: actor.userId, createdAt: now };
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `organizations/${orgId}/activities/${id}`);
    }
  }

  async upsertCalendarEvent(
    orgId: string,
    input: Omit<CalendarEvent, 'id' | 'orgId' | 'createdAt' | 'updatedAt'> & { id?: string },
    actor: OrgMember
  ): Promise<CalendarEvent> {
    assertPermission(actor, 'calendar:write');
    const { db } = getFirebaseServices();
    const id = input.id || generateId('evt');
    const now = new Date().toISOString();
    try {
      await setDoc(
        doc(db, 'organizations', orgId, 'calendarEvents', id),
        { ...input, id, orgId, createdAt: serverTimestamp(), updatedAt: serverTimestamp() },
        { merge: true }
      );
      return { ...input, id, orgId, createdAt: now, updatedAt: now };
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `organizations/${orgId}/calendarEvents/${id}`);
    }
  }

  async deleteCalendarEvent(orgId: string, eventId: string, actor: OrgMember): Promise<void> {
    assertPermission(actor, 'calendar:write');
    const { db } = getFirebaseServices();
    try {
      await deleteDoc(doc(db, 'organizations', orgId, 'calendarEvents', eventId));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `organizations/${orgId}/calendarEvents/${eventId}`);
    }
  }

  async upsertCampaign(
    orgId: string,
    input: Omit<Campaign, 'id' | 'orgId' | 'createdAt' | 'updatedAt'> & { id?: string },
    actor: OrgMember
  ): Promise<Campaign> {
    assertPermission(actor, 'campaigns:write');
    const { db } = getFirebaseServices();
    const id = input.id || generateId('camp');
    const now = new Date().toISOString();
    try {
      await setDoc(
        doc(db, 'organizations', orgId, 'campaigns', id),
        { ...input, id, orgId, createdAt: serverTimestamp(), updatedAt: serverTimestamp() },
        { merge: true }
      );
      return { ...input, id, orgId, createdAt: now, updatedAt: now };
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `organizations/${orgId}/campaigns/${id}`);
    }
  }

  async upsertSupportTicket(
    orgId: string,
    input: Omit<SupportTicket, 'id' | 'orgId' | 'ticketNumber' | 'createdAt' | 'updatedAt'> & {
      id?: string;
      ticketNumber?: string;
    },
    actor: OrgMember
  ): Promise<SupportTicket> {
    assertPermission(actor, 'support:write');
    const { db } = getFirebaseServices();
    const id = input.id || generateId('tkt');
    const ticketNumber = input.ticketNumber || `CASE-${Math.floor(1000 + Math.random() * 8999)}`;
    const now = new Date().toISOString();
    try {
      await setDoc(
        doc(db, 'organizations', orgId, 'supportTickets', id),
        {
          ...input,
          id,
          orgId,
          ticketNumber,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
      return { ...input, id, orgId, ticketNumber, createdAt: now, updatedAt: now };
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `organizations/${orgId}/supportTickets/${id}`);
    }
  }

  async addTicketComment(
    orgId: string,
    ticketId: string,
    body: string,
    isInternal: boolean,
    actor: OrgMember
  ): Promise<SupportComment> {
    assertPermission(actor, 'support:write');
    const { db } = getFirebaseServices();
    const id = generateId('cmt');
    const now = new Date().toISOString();
    try {
      await setDoc(doc(db, 'organizations', orgId, 'supportTickets', ticketId, 'comments', id), {
        id,
        orgId,
        ticketId,
        authorId: actor.userId,
        body,
        isInternal,
        createdAt: serverTimestamp(),
      });
      return { id, orgId, ticketId, authorId: actor.userId, body, isInternal, createdAt: now };
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `organizations/${orgId}/supportTickets/${ticketId}/comments/${id}`);
    }
  }

  async markNotificationRead(orgId: string, notificationId: string): Promise<void> {
    const { db } = getFirebaseServices();
    try {
      await updateDoc(doc(db, 'organizations', orgId, 'notifications', notificationId), {
        read: true,
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `organizations/${orgId}/notifications/${notificationId}`);
    }
  }

  async markAllNotificationsRead(orgId: string, actor: OrgMember): Promise<void> {
    const { db } = getFirebaseServices();
    try {
      const snap = await getDocs(
        query(
          collection(db, 'organizations', orgId, 'notifications'),
          where('orgId', '==', orgId),
          where('recipientId', '==', actor.userId),
          where('read', '==', false),
          limit(50)
        )
      );
      const batch = writeBatch(db);
      snap.docs.forEach((d) => batch.update(d.ref, { read: true }));
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `organizations/${orgId}/notifications`);
    }
  }

  async upsertAutomationRule(
    orgId: string,
    input: Omit<AutomationRule, 'id' | 'orgId' | 'createdBy' | 'createdAt' | 'updatedAt'> & {
      id?: string;
    },
    actor: OrgMember
  ): Promise<AutomationRule> {
    assertPermission(actor, 'automation:manage');
    const { db } = getFirebaseServices();
    const id = input.id || generateId('auto');
    const now = new Date().toISOString();
    try {
      await setDoc(
        doc(db, 'organizations', orgId, 'automationRules', id),
        {
          ...input,
          id,
          orgId,
          createdBy: actor.userId,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
      return { ...input, id, orgId, createdBy: actor.userId, createdAt: now, updatedAt: now };
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `organizations/${orgId}/automationRules/${id}`);
    }
  }

  async deleteAutomationRule(orgId: string, ruleId: string, actor: OrgMember): Promise<void> {
    assertPermission(actor, 'automation:manage');
    const { db } = getFirebaseServices();
    try {
      await deleteDoc(doc(db, 'organizations', orgId, 'automationRules', ruleId));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `organizations/${orgId}/automationRules/${ruleId}`);
    }
  }

  async uploadFile(
    orgId: string,
    params: { entityType: CrmFile['entityType']; entityId: string; file: File },
    actor: OrgMember
  ): Promise<CrmFile> {
    const { db, storage } = getFirebaseServices();
    const id = generateId('file');
    const storagePath = `organizations/${orgId}/attachments/${params.entityType}/${params.entityId}/${id}_${params.file.name}`;
    try {
      const storageRef = ref(storage, storagePath);
      await uploadBytes(storageRef, params.file, { contentType: params.file.type });
      const downloadUrl = await getDownloadURL(storageRef);
      const now = new Date().toISOString();
      const metadata: CrmFile = {
        id,
        orgId,
        entityType: params.entityType,
        entityId: params.entityId,
        fileName: params.file.name,
        mimeType: params.file.type,
        sizeBytes: params.file.size,
        storagePath,
        uploadedBy: actor.userId,
        demoBlobDataUrl: downloadUrl,
        createdAt: now,
      };
      await setDoc(doc(db, 'organizations', orgId, 'files', id), {
        ...metadata,
        createdAt: serverTimestamp(),
      });
      return metadata;
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `organizations/${orgId}/files/${id}`);
    }
  }

  async deleteFile(orgId: string, fileId: string): Promise<void> {
    const { db, storage } = getFirebaseServices();
    try {
      const fileRef = doc(db, 'organizations', orgId, 'files', fileId);
      const snap = await getDoc(fileRef);
      if (snap.exists()) {
        const data = snap.data() as CrmFile;
        await deleteObject(ref(storage, data.storagePath)).catch(() => undefined);
      }
      await deleteDoc(fileRef);
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `organizations/${orgId}/files/${fileId}`);
    }
  }

  async upsertProduct(
    orgId: string,
    input: Omit<Product, 'id' | 'orgId'> & { id?: string },
    actor: OrgMember
  ): Promise<Product> {
    assertPermission(actor, 'settings:manage');
    return { ...input, id: input.id || generateId('prod'), orgId };
  }

  async upsertCustomField(
    orgId: string,
    input: Omit<CustomFieldDefinition, 'id' | 'orgId'> & { id?: string },
    actor: OrgMember
  ): Promise<CustomFieldDefinition> {
    assertPermission(actor, 'settings:manage');
    return { ...input, id: input.id || generateId('cf'), orgId };
  }

  async recordAudit(
    orgId: string,
    entry: Omit<AuditLog, 'id' | 'orgId' | 'actorId' | 'actorEmail' | 'createdAt'>,
    actor: OrgMember
  ): Promise<AuditLog> {
    const { db } = getFirebaseServices();
    const id = generateId('aud');
    const now = new Date().toISOString();
    try {
      await setDoc(doc(db, 'organizations', orgId, 'auditLogs', id), {
        ...entry,
        id,
        orgId,
        actorId: actor.userId,
        actorEmail: actor.email,
        createdAt: serverTimestamp(),
      });
      return {
        ...entry,
        id,
        orgId,
        actorId: actor.userId,
        actorEmail: actor.email,
        createdAt: now,
      };
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `organizations/${orgId}/auditLogs/${id}`);
    }
  }
}
