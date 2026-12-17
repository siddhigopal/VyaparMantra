import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  Bot,
  Database,
  LayoutDashboard,
  ShieldCheck,
  Users,
} from 'lucide-react';
import type { PublicUser } from '../../types/auth';
import { AiAssistantPanel } from '../dashboard/AiAssistantPanel';
import { DashboardHeader } from '../dashboard/DashboardHeader';
import { DashboardSidebar, type SidebarNavItem } from '../dashboard/DashboardSidebar';
import { DataTable, type TableColumn } from '../dashboard/DataTable';
import { KpiCard } from '../dashboard/KpiCard';

interface AdminDashboardProps {
  user: PublicUser;
  authToken: string | null;
  onLogout: () => Promise<void>;
}

type AdminNavSection = 'overview' | 'users' | 'ai';

const ADMIN_NAV_ITEMS: SidebarNavItem<AdminNavSection>[] = [
  { id: 'overview', label: 'Admin Overview', icon: LayoutDashboard },
  { id: 'users', label: 'Registered Accounts', icon: Users },
  { id: 'ai', label: 'AI Operations', icon: Bot },
];

export function AdminDashboard({ user, authToken, onLogout }: AdminDashboardProps) {
  const [activeNav, setActiveNav] = useState<AdminNavSection>('overview');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [isDemoMode, setIsDemoMode] = useState(false);

  const [users, setUsers] = useState<PublicUser[]>([]);
  const [metrics, setMetrics] = useState({
    totalTransactions: 0,
    totalInventory: 0,
    totalClients: 0,
    totalInvoices: 0,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadAdminOverview = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const headers: Record<string, string> = { 'x-vyaparmantra-role': 'admin' };
      if (authToken) headers['Authorization'] = `Bearer ${authToken}`;
      const res = await fetch('/api/admin/overview', {
        credentials: 'include',
        headers,
      });
      if (!res.ok) throw new Error('Unable to load admin overview.');
      const data = (await res.json()) as {
        users?: PublicUser[];
        metrics?: typeof metrics;
      };
      setUsers(data.users || []);
      if (data.metrics) setMetrics(data.metrics);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Admin load failed.');
    } finally {
      setLoading(false);
    }
  }, [authToken]);

  useEffect(() => {
    void loadAdminOverview();
  }, [loadAdminOverview]);

  const filteredUsers = users.filter((u) => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      u.fullName.toLowerCase().includes(q) ||
      u.businessName.toLowerCase().includes(q) ||
      u.identifier.toLowerCase().includes(q)
    );
  });

  const userColumns: TableColumn<PublicUser>[] = [
    {
      key: 'name',
      header: 'User',
      render: (u) => (
        <div>
          <p className="font-semibold text-[#171638]">{u.fullName}</p>
          <p className="text-[11.5px] text-[#6B648E]">{u.identifier}</p>
        </div>
      ),
    },
    {
      key: 'business',
      header: 'Business / Firm',
      render: (u) => <span>{u.businessName}</span>,
    },
    {
      key: 'role',
      header: 'Role',
      render: (u) => (
        <span className="rounded-lg bg-[#F7F3FF] px-2.5 py-0.5 text-[12px] font-bold capitalize text-[#5425B8]">
          {u.role}
        </span>
      ),
    },
    {
      key: 'provider',
      header: 'Auth Provider',
      render: (u) => <span className="capitalize text-[#5D577E]">{u.provider}</span>,
    },
  ];

  return (
    <div className="min-h-screen w-full bg-[#F7F3FF] flex overflow-x-hidden">
      <DashboardSidebar
        items={ADMIN_NAV_ITEMS}
        activeId={activeNav}
        onSelect={setActiveNav}
        onLogout={() => void onLogout()}
        mobileOpen={mobileNavOpen}
        onCloseMobile={() => setMobileNavOpen(false)}
        roleLabel="Platform Admin"
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <DashboardHeader
          user={user}
          title={`Admin Console, ${user.fullName.split(' ')[0]}`}
          subtitle="Platform RBAC governance & workspace activity"
          onOpenMobileNav={() => setMobileNavOpen(true)}
          notifications={[]}
          onMarkAllRead={() => {}}
          onOpenSettings={() => setActiveNav('overview')}
          onLogout={() => void onLogout()}
          isDemoMode={isDemoMode}
          onToggleDemoMode={() => setIsDemoMode((p) => !p)}
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          searchPlaceholder="Search users or businesses..."
        />

        <main className="flex-1 p-4 sm:p-6 lg:p-8 space-y-6">
          {error && (
            <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-[13px] text-red-800">
              {error}
            </div>
          )}

          {(activeNav === 'overview' || activeNav === 'users') && (
            <>
              <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <KpiCard
                  title="Registered Users"
                  value={String(users.length)}
                  changeLabel="Role-enforced access"
                  trend="up"
                  icon={Users}
                  tone="lavender"
                />
                <KpiCard
                  title="Business Transactions"
                  value={String(metrics.totalTransactions)}
                  changeLabel={`${metrics.totalInventory} inventory SKUs`}
                  trend="up"
                  icon={Activity}
                  tone="mint"
                />
                <KpiCard
                  title="Accountant Clients"
                  value={String(metrics.totalClients)}
                  changeLabel={`${metrics.totalInvoices} queued invoices`}
                  trend="up"
                  icon={Database}
                  tone="sky"
                />
                <KpiCard
                  title="RBAC Policy"
                  value="Active"
                  changeLabel="Backend + Firestore Rules"
                  trend="up"
                  icon={ShieldCheck}
                  tone="amber"
                />
              </section>

              <section className="rounded-2xl border border-[#E5D9FF] bg-white p-5 space-y-4">
                <h2 className="text-[17px] font-bold text-[#171638]">Workspace Accounts</h2>
                <DataTable
                  columns={userColumns}
                  rows={filteredUsers}
                  rowKey={(u) => u.id}
                  loading={loading}
                  emptyTitle="No user accounts matched"
                  emptyDescription="Users signing up or authenticating via Google appear here."
                />
              </section>
            </>
          )}

          {activeNav === 'ai' && (
            <section className="max-w-3xl">
              <AiAssistantPanel
                title="VyaparMantra Admin Operations AI"
                subtitle="Inspect platform user breakdown and activity"
                suggestedPrompts={[
                  'Summarize registered users by role.',
                  'How many transactions and invoices are currently tracked?',
                ]}
                summaryPayload={{ usersCount: users.length, metrics }}
                isDemoMode={isDemoMode}
                authToken={authToken}
                roleHeader="admin"
                storageKey={`vm_ai_chat_${user.id}_admin`}
                expanded
              />
            </section>
          )}
        </main>
      </div>
    </div>
  );
}
