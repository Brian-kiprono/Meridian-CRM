import { useEffect, useMemo, useState } from 'react';
import { Search, Building2, Users, Target, Briefcase, CheckSquare, LifeBuoy, X } from 'lucide-react';
import { useCrmStore } from '../../stores/crmStore';
import { hasPermission } from '../../lib/security/rbac';
import { formatCurrency } from '../../lib/utils/formatters';

interface SearchResultItem {
  id: string;
  group: 'Customers' | 'Contacts' | 'Leads' | 'Opportunities' | 'Tasks' | 'Tickets';
  title: string;
  subtitle: string;
  onSelect: () => void;
}

export function GlobalSearchModal() {
  const open = useCrmStore((s) => s.searchOpen);
  const setOpen = useCrmStore((s) => s.setSearchOpen);
  const workspace = useCrmStore((s) => s.workspace);
  const member = useCrmStore((s) => s.currentMember);
  const openCustomerDetail = useCrmStore((s) => s.openCustomerDetail);
  const openOpportunityDetail = useCrmStore((s) => s.openOpportunityDetail);
  const openTicketDetail = useCrmStore((s) => s.openTicketDetail);
  const setActiveSection = useCrmStore((s) => s.setActiveSection);

  const [rawQuery, setRawQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpen(!open);
      } else if (e.key === 'Escape' && open) {
        setOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, setOpen]);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQuery(rawQuery.trim().toLowerCase());
      setActiveIndex(0);
    }, 140);
    return () => clearTimeout(timer);
  }, [rawQuery]);

  const results = useMemo<SearchResultItem[]>(() => {
    if (!workspace || !member || !debouncedQuery) return [];
    const q = debouncedQuery;
    const items: SearchResultItem[] = [];
    const currency = workspace.organization.currency;

    if (hasPermission(member.role, 'customers:read')) {
      workspace.customers
        .filter(
          (c) =>
            c.name.toLowerCase().includes(q) ||
            c.industry.toLowerCase().includes(q) ||
            c.email.toLowerCase().includes(q)
        )
        .slice(0, 4)
        .forEach((c) => {
          items.push({
            id: `cust_${c.id}`,
            group: 'Customers',
            title: c.name,
            subtitle: `${c.industry} · ${c.status}`,
            onSelect: () => {
              openCustomerDetail(c.id);
              setOpen(false);
            },
          });
        });
    }

    if (hasPermission(member.role, 'contacts:read')) {
      workspace.contacts
        .filter(
          (c) =>
            `${c.firstName} ${c.lastName}`.toLowerCase().includes(q) ||
            c.email.toLowerCase().includes(q) ||
            c.jobTitle.toLowerCase().includes(q)
        )
        .slice(0, 4)
        .forEach((c) => {
          items.push({
            id: `cont_${c.id}`,
            group: 'Contacts',
            title: `${c.firstName} ${c.lastName}`,
            subtitle: `${c.jobTitle || 'Contact'} · ${c.email}`,
            onSelect: () => {
              setActiveSection('contacts');
              setOpen(false);
            },
          });
        });
    }

    if (hasPermission(member.role, 'leads:read')) {
      workspace.leads
        .filter(
          (l) =>
            l.name.toLowerCase().includes(q) ||
            l.company.toLowerCase().includes(q) ||
            l.email.toLowerCase().includes(q)
        )
        .slice(0, 4)
        .forEach((l) => {
          items.push({
            id: `lead_${l.id}`,
            group: 'Leads',
            title: l.name,
            subtitle: `${l.company} · Score ${l.score} · ${l.status}`,
            onSelect: () => {
              setActiveSection('leads');
              setOpen(false);
            },
          });
        });
    }

    if (hasPermission(member.role, 'opportunities:read')) {
      workspace.opportunities
        .filter((o) => o.name.toLowerCase().includes(q) || (o.productCategory || '').toLowerCase().includes(q))
        .slice(0, 4)
        .forEach((o) => {
          items.push({
            id: `opp_${o.id}`,
            group: 'Opportunities',
            title: o.name,
            subtitle: `${formatCurrency(o.value, currency)} · ${o.stage.replace('_', ' ')}`,
            onSelect: () => {
              openOpportunityDetail(o.id);
              setOpen(false);
            },
          });
        });
    }

    if (hasPermission(member.role, 'tasks:read')) {
      workspace.tasks
        .filter((t) => t.title.toLowerCase().includes(q))
        .slice(0, 3)
        .forEach((t) => {
          items.push({
            id: `task_${t.id}`,
            group: 'Tasks',
            title: t.title,
            subtitle: `Due ${t.dueDate} · ${t.priority}`,
            onSelect: () => {
              setActiveSection('tasks');
              setOpen(false);
            },
          });
        });
    }

    if (hasPermission(member.role, 'support:read')) {
      workspace.supportTickets
        .filter(
          (t) =>
            t.subject.toLowerCase().includes(q) ||
            t.ticketNumber.toLowerCase().includes(q)
        )
        .slice(0, 3)
        .forEach((t) => {
          items.push({
            id: `tkt_${t.id}`,
            group: 'Tickets',
            title: `${t.ticketNumber}: ${t.subject}`,
            subtitle: `${t.priority} · ${t.status}`,
            onSelect: () => {
              openTicketDetail(t.id);
              setOpen(false);
            },
          });
        });
    }

    return items;
  }, [
    workspace,
    member,
    debouncedQuery,
    openCustomerDetail,
    openOpportunityDetail,
    openTicketDetail,
    setActiveSection,
    setOpen,
  ]);

  if (!open) return null;

  const groupIcon = (g: SearchResultItem['group']) => {
    switch (g) {
      case 'Customers':
        return <Building2 className="w-3.5 h-3.5" />;
      case 'Contacts':
        return <Users className="w-3.5 h-3.5" />;
      case 'Leads':
        return <Target className="w-3.5 h-3.5" />;
      case 'Opportunities':
        return <Briefcase className="w-3.5 h-3.5" />;
      case 'Tasks':
        return <CheckSquare className="w-3.5 h-3.5" />;
      case 'Tickets':
        return <LifeBuoy className="w-3.5 h-3.5" />;
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-[12vh] bg-slate-950/50 p-4"
      onClick={() => setOpen(false)}
    >
      <div
        className="w-full max-w-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 px-4 py-3 border-b border-slate-200 dark:border-slate-800">
          <Search className="w-4 h-4 text-slate-400 shrink-0" />
          <input
            autoFocus
            value={rawQuery}
            onChange={(e) => setRawQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') {
                e.preventDefault();
                setActiveIndex((i) => Math.min(i + 1, Math.max(results.length - 1, 0)));
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setActiveIndex((i) => Math.max(i - 1, 0));
              } else if (e.key === 'Enter' && results[activeIndex]) {
                e.preventDefault();
                results[activeIndex].onSelect();
              }
            }}
            placeholder="Search customers, contacts, leads, deals, tasks, or tickets..."
            className="flex-1 bg-transparent text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none"
          />
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
            aria-label="Close search"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="max-h-96 overflow-y-auto p-2">
          {!debouncedQuery ? (
            <div className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
              Type a company name, email, deal title, or ticket number (e.g. Kestrel, Boreal, CASE-1042).
            </div>
          ) : results.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
              No permitted records matched "{rawQuery}".
            </div>
          ) : (
            <ul className="space-y-1">
              {results.map((item, idx) => (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={item.onSelect}
                    className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-md text-left transition-colors ${
                      idx === activeIndex
                        ? 'bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/70 text-slate-800 dark:text-slate-200'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="text-slate-400 shrink-0">{groupIcon(item.group)}</span>
                      <div className="min-w-0">
                        <div className="text-sm font-medium truncate">{item.title}</div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                          {item.subtitle}
                        </div>
                      </div>
                    </div>
                    <span className="text-xs text-slate-400 shrink-0">{item.group}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="px-4 py-2 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 flex items-center justify-between text-xs text-slate-500">
          <span>Use Arrow Keys + Enter to open record</span>
          <span>Permission-filtered to {workspace?.organization.name}</span>
        </div>
      </div>
    </div>
  );
}
