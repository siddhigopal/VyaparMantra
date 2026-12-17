import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  BarChart3,
  BookOpenCheck,
  Briefcase,
  Building2,
  CheckCircle2,
  Download,
  FileCheck2,
  FileSpreadsheet,
  FileText,
  LayoutDashboard,
  Plus,
  Settings,
  Sparkles,
  Upload,
  Users,
  X,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  DEMO_ACCOUNTANT_CLIENTS,
  DEMO_ACCOUNTANT_INVOICES,
} from '../../data/demoData';
import { canUseDirectFirestore } from '../../lib/firebase';
import {
  createAccountantFirestoreClient,
  createAccountantFirestoreInvoice,
  fetchAccountantFirestoreData,
  updateAccountantFirestoreInvoiceStatus,
} from '../../lib/firestoreService';
import type { PublicUser } from '../../types/auth';
import type {
  AccountantClient,
  AccountantInvoice,
  AccountantNavSection,
  DashboardNotification,
} from '../../types/dashboard';
import { formatINR, formatShortINR, getTodayIsoDate } from '../../utils/formatters';
import { AiAssistantPanel } from '../dashboard/AiAssistantPanel';
import { DashboardHeader } from '../dashboard/DashboardHeader';
import { DashboardSidebar, type SidebarNavItem } from '../dashboard/DashboardSidebar';
import { DataTable, type TableColumn } from '../dashboard/DataTable';
import { KpiCard } from '../dashboard/KpiCard';

interface AccountantDashboardProps {
  user: PublicUser;
  authToken: string | null;
  onLogout: () => Promise<void>;
}

interface AiInsightItem {
  id: string;
  category: 'missing_gst' | 'payment_trend' | 'unusual_tx' | 'bookkeeping';
  title: string;
  detail: string;
  severity: 'info' | 'warning' | 'critical';
}

const ACCOUNTANT_NAV_ITEMS: SidebarNavItem<AccountantNavSection>[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'clients', label: 'Clients', icon: Users },
  { id: 'invoices', label: 'Invoices', icon: FileText },
  { id: 'verification', label: 'Verification', icon: FileCheck2 },
  { id: 'bookkeeping', label: 'Bookkeeping', icon: BookOpenCheck },
  { id: 'reports', label: 'Reports', icon: BarChart3 },
  { id: 'ai', label: 'AI Insights', icon: Sparkles },
  { id: 'settings', label: 'Settings', icon: Settings },
];

const DONUT_COLORS = ['#5425B8', '#E9AD36', '#A398C8'];

export function AccountantDashboard({ user, authToken, onLogout }: AccountantDashboardProps) {
  const [activeNav, setActiveNav] = useState<AccountantNavSection>('dashboard');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [isDemoMode, setIsDemoMode] = useState(false);

  const [liveClients, setLiveClients] = useState<AccountantClient[]>([]);
  const [liveInvoices, setLiveInvoices] = useState<AccountantInvoice[]>([]);
  const [loadingData, setLoadingData] = useState(true);
  const [dataError, setDataError] = useState<string | null>(null);
  const [readNotifications, setReadNotifications] = useState(false);
  const [demoInvoiceOverrides, setDemoInvoiceOverrides] = useState<
    Record<string, 'pending' | 'verified' | 'flagged'>
  >({});

  const [reviewingInvoice, setReviewingInvoice] = useState<AccountantInvoice | null>(null);
  const [modalMode, setModalMode] = useState<'client' | 'invoice' | null>(null);
  const [savingForm, setSavingForm] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Client form state
  const [cliBusiness, setCliBusiness] = useState('');
  const [cliContact, setCliContact] = useState('');
  const [cliGstin, setCliGstin] = useState('');
  const [cliStatus, setCliStatus] = useState<'active' | 'pending' | 'inactive'>('active');
  const [cliRevenue, setCliRevenue] = useState('');
  const [cliExpenses, setCliExpenses] = useState('');

  // Invoice form state
  const [invNumber, setInvNumber] = useState('');
  const [invClientName, setInvClientName] = useState('');
  const [invAmount, setInvAmount] = useState('');
  const [invGstComplete, setInvGstComplete] = useState(true);
  const [invDate, setInvDate] = useState(getTodayIsoDate());

  // Gemini AI Insights state
  const [aiInsights, setAiInsights] = useState<AiInsightItem[]>([]);
  const [loadingInsights, setLoadingInsights] = useState(false);
  const [insightsError, setInsightsError] = useState<string | null>(null);

  const loadLiveRecords = useCallback(async () => {
    setLoadingData(true);
    setDataError(null);
    try {
      if (canUseDirectFirestore(user)) {
        const res = await fetchAccountantFirestoreData(user.id);
        setLiveClients(res.clients);
        setLiveInvoices(res.invoices);
      } else {
        const headers: Record<string, string> = {};
        if (authToken) headers['Authorization'] = `Bearer ${authToken}`;
        const res = await fetch('/api/accountant/data', {
          credentials: 'include',
          headers,
        });
        if (!res.ok) throw new Error('Could not load accountant records.');
        const data = (await res.json()) as {
          clients?: AccountantClient[];
          invoices?: AccountantInvoice[];
        };
        setLiveClients(data.clients || []);
        setLiveInvoices(data.invoices || []);
      }
    } catch (err) {
      setDataError(err instanceof Error ? err.message : 'Unable to load accountant records.');
    } finally {
      setLoadingData(false);
    }
  }, [user, authToken]);

  useEffect(() => {
    void loadLiveRecords();
  }, [loadLiveRecords]);

  const clients = isDemoMode ? DEMO_ACCOUNTANT_CLIENTS : liveClients;
  const invoices = useMemo(
    () =>
      isDemoMode
        ? DEMO_ACCOUNTANT_INVOICES.map((inv) => ({
            ...inv,
            verificationStatus: demoInvoiceOverrides[inv.id] ?? inv.verificationStatus,
          }))
        : liveInvoices,
    [isDemoMode, demoInvoiceOverrides, liveInvoices],
  );

  const filteredClients = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return clients;
    return clients.filter(
      (c) =>
        c.businessName.toLowerCase().includes(q) ||
        c.contactName.toLowerCase().includes(q) ||
        c.gstin.toLowerCase().includes(q),
    );
  }, [clients, searchQuery]);

  const filteredInvoices = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return invoices;
    return invoices.filter(
      (i) =>
        i.invoiceNumber.toLowerCase().includes(q) ||
        i.clientName.toLowerCase().includes(q),
    );
  }, [invoices, searchQuery]);

  const metrics = useMemo(() => {
    const activeClients = clients.filter((c) => c.status === 'active').length;
    const pendingClients = clients.filter((c) => c.status === 'pending').length;
    const inactiveClients = clients.filter((c) => c.status === 'inactive').length;
    const pendingInvoices = invoices.filter(
      (i) => i.verificationStatus === 'pending' || i.verificationStatus === 'flagged',
    ).length;
    const reviewedToday = invoices.filter((i) => i.verificationStatus === 'verified').length;

    return {
      totalClients: clients.length,
      activeClients,
      pendingClients,
      inactiveClients,
      pendingInvoices,
      reviewedToday,
    };
  }, [clients, invoices]);

  const donutData = useMemo(
    () => [
      { name: 'Active', value: metrics.activeClients },
      { name: 'Pending', value: metrics.pendingClients },
      { name: 'Inactive', value: metrics.inactiveClients },
    ],
    [metrics.activeClients, metrics.pendingClients, metrics.inactiveClients],
  );

  const financialBarData = useMemo(() => {
    return filteredClients.slice(0, 6).map((c) => ({
      name: c.businessName.length > 14 ? `${c.businessName.slice(0, 14)}…` : c.businessName,
      income: c.monthlyRevenue,
      expenses: c.monthlyExpenses,
    }));
  }, [filteredClients]);

  // Rule-derived bookkeeping & GST alerts (augmented when user runs Gemini AI Insights)
  const derivedAlerts = useMemo<AiInsightItem[]>(() => {
    const items: AiInsightItem[] = [];
    for (const c of clients) {
      if (!c.gstin) {
        items.push({
          id: `gst-${c.id}`,
          category: 'missing_gst',
          title: `Missing GSTIN: ${c.businessName}`,
          detail: 'GST registration number is missing from client compliance profile.',
          severity: 'warning',
        });
      }
      if (c.monthlyExpenses > c.monthlyRevenue * 0.78 && c.monthlyRevenue > 0) {
        items.push({
          id: `ratio-${c.id}`,
          category: 'payment_trend',
          title: `High Expense Ratio: ${c.businessName}`,
          detail: `Expenses (${formatINR(c.monthlyExpenses)}) exceed 78% of monthly revenue.`,
          severity: 'info',
        });
      }
    }
    for (const inv of invoices) {
      if (inv.verificationStatus === 'flagged' || !inv.gstComplete) {
        items.push({
          id: `inv-${inv.id}`,
          category: 'unusual_tx',
          title: `Verification Needed: ${inv.invoiceNumber}`,
          detail: `${inv.clientName} · ${formatINR(inv.amount)} (${!inv.gstComplete ? 'Incomplete GST fields' : 'Flagged for audit'}).`,
          severity: 'critical',
        });
      }
    }
    return items;
  }, [clients, invoices]);

  const activeInsightsList = aiInsights.length > 0 ? aiInsights : derivedAlerts;

  const notifications = useMemo<DashboardNotification[]>(
    () =>
      derivedAlerts.map((item) => ({
        id: item.id,
        title: item.title,
        detail: item.detail,
        severity: item.severity,
        timeLabel: 'Audit Queue',
        read: readNotifications,
      })),
    [derivedAlerts, readNotifications],
  );

  const handleUpdateInvoiceStatus = async (
    invoice: AccountantInvoice,
    nextStatus: 'verified' | 'flagged',
  ) => {
    if (isDemoMode) {
      setDemoInvoiceOverrides((prev) => ({ ...prev, [invoice.id]: nextStatus }));
      setReviewingInvoice(null);
      return;
    }

    try {
      if (canUseDirectFirestore(user)) {
        await updateAccountantFirestoreInvoiceStatus(user.id, invoice.id, nextStatus);
      } else {
        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
        if (authToken) headers['Authorization'] = `Bearer ${authToken}`;
        const res = await fetch(`/api/accountant/invoices/${encodeURIComponent(invoice.id)}`, {
          method: 'PATCH',
          credentials: 'include',
          headers,
          body: JSON.stringify({ verificationStatus: nextStatus }),
        });
        if (!res.ok) throw new Error('Could not update invoice status.');
      }

      setLiveInvoices((prev) =>
        prev.map((inv) =>
          inv.id === invoice.id ? { ...inv, verificationStatus: nextStatus } : inv,
        ),
      );
      setReviewingInvoice(null);
    } catch (err) {
      setDataError(err instanceof Error ? err.message : 'Failed to update invoice.');
    }
  };

  const handleAddClient = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const rev = Number(cliRevenue || 0);
    const exp = Number(cliExpenses || 0);
    if (cliBusiness.trim().length < 2 || cliContact.trim().length < 2) {
      setFormError('Please enter client business name and primary contact.');
      return;
    }

    setSavingForm(true);
    try {
      const payload = {
        businessName: cliBusiness.trim(),
        contactName: cliContact.trim(),
        gstin: cliGstin.trim().toUpperCase(),
        status: cliStatus,
        monthlyRevenue: Number.isFinite(rev) && rev >= 0 ? rev : 0,
        monthlyExpenses: Number.isFinite(exp) && exp >= 0 ? exp : 0,
      };

      if (canUseDirectFirestore(user)) {
        const created = await createAccountantFirestoreClient(user.id, payload);
        setLiveClients((prev) => [created, ...prev]);
      } else {
        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
        if (authToken) headers['Authorization'] = `Bearer ${authToken}`;
        const res = await fetch('/api/accountant/clients', {
          method: 'POST',
          credentials: 'include',
          headers,
          body: JSON.stringify(payload),
        });
        const data = (await res.json()) as { client?: AccountantClient; error?: string };
        if (!res.ok || !data.client) throw new Error(data.error || 'Could not add client.');
        setLiveClients((prev) => [data.client!, ...prev]);
      }

      setIsDemoMode(false);
      setCliBusiness('');
      setCliContact('');
      setCliGstin('');
      setCliRevenue('');
      setCliExpenses('');
      setModalMode(null);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to save client.');
    } finally {
      setSavingForm(false);
    }
  };

  const handleAddInvoice = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const amountNum = Number(invAmount);
    if (!invNumber.trim() || !invClientName.trim() || !Number.isFinite(amountNum) || amountNum <= 0) {
      setFormError('Enter valid invoice number, client name, and amount.');
      return;
    }

    setSavingForm(true);
    try {
      const payload = {
        invoiceNumber: invNumber.trim().toUpperCase(),
        clientName: invClientName.trim(),
        amount: amountNum,
        verificationStatus: 'pending' as const,
        gstComplete: invGstComplete,
        date: invDate,
      };

      if (canUseDirectFirestore(user)) {
        const created = await createAccountantFirestoreInvoice(user.id, payload);
        setLiveInvoices((prev) => [created, ...prev]);
      } else {
        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
        if (authToken) headers['Authorization'] = `Bearer ${authToken}`;
        const res = await fetch('/api/accountant/invoices', {
          method: 'POST',
          credentials: 'include',
          headers,
          body: JSON.stringify(payload),
        });
        const data = (await res.json()) as { invoice?: AccountantInvoice; error?: string };
        if (!res.ok || !data.invoice) throw new Error(data.error || 'Could not upload invoice.');
        setLiveInvoices((prev) => [data.invoice!, ...prev]);
      }

      setIsDemoMode(false);
      setInvNumber('');
      setInvClientName('');
      setInvAmount('');
      setModalMode(null);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to save invoice.');
    } finally {
      setSavingForm(false);
    }
  };

  const runGeminiInsights = async () => {
    setLoadingInsights(true);
    setInsightsError(null);
    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        'x-vyaparmantra-role': 'accountant',
      };
      if (authToken) headers['Authorization'] = `Bearer ${authToken}`;

      const res = await fetch('/api/ai/insights', {
        method: 'POST',
        credentials: 'include',
        headers,
        body: JSON.stringify({
          isDemoMode,
          summary: {
            clientsCount: clients.length,
            clients: clients.map((c) => ({
              businessName: c.businessName,
              gstinPresent: Boolean(c.gstin),
              status: c.status,
              monthlyRevenue: c.monthlyRevenue,
              monthlyExpenses: c.monthlyExpenses,
            })),
            invoices: invoices.map((i) => ({
              invoiceNumber: i.invoiceNumber,
              clientName: i.clientName,
              amount: i.amount,
              verificationStatus: i.verificationStatus,
              gstComplete: i.gstComplete,
            })),
          },
        }),
      });
      const data = (await res.json()) as { insights?: AiInsightItem[]; error?: string };
      if (!res.ok || !data.insights) {
        throw new Error(data.error || 'Failed to generate AI insights.');
      }
      setAiInsights(data.insights);
    } catch (err) {
      setInsightsError(err instanceof Error ? err.message : 'AI Insights unavailable.');
    } finally {
      setLoadingInsights(false);
    }
  };

  const exportCsvReport = () => {
    const rows = [
      ['Business Name', 'Contact', 'GSTIN', 'Status', 'Monthly Revenue (INR)', 'Monthly Expenses (INR)'],
      ...clients.map((c) => [
        c.businessName,
        c.contactName,
        c.gstin || 'MISSING',
        c.status,
        String(c.monthlyRevenue),
        String(c.monthlyExpenses),
      ]),
    ];
    const csv = rows.map((r) => r.map((cell) => `"${cell.replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `vyaparmantra-client-summary-${getTodayIsoDate()}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const invoiceColumns: TableColumn<AccountantInvoice>[] = [
    {
      key: 'invoiceNumber',
      header: 'Invoice Number',
      render: (inv) => <span className="font-bold text-[#171638] tabular-nums">{inv.invoiceNumber}</span>,
    },
    {
      key: 'clientName',
      header: 'Client Name',
      render: (inv) => (
        <div>
          <p className="font-semibold text-[#171638]">{inv.clientName}</p>
          <p className="text-[11.5px] text-[#6B648E]">{inv.date}</p>
        </div>
      ),
    },
    {
      key: 'amount',
      header: 'Amount',
      align: 'right',
      render: (inv) => <span className="font-bold text-[#171638]">{formatINR(inv.amount)}</span>,
    },
    {
      key: 'status',
      header: 'Verification Status',
      render: (inv) => (
        <span
          className={`inline-flex items-center rounded-lg px-2 py-0.5 text-[11.5px] font-semibold capitalize ${
            inv.verificationStatus === 'verified'
              ? 'bg-emerald-50 text-emerald-700'
              : inv.verificationStatus === 'flagged'
                ? 'bg-red-50 text-red-700'
                : 'bg-amber-50 text-amber-800'
          }`}
        >
          {inv.verificationStatus}
        </span>
      ),
    },
    {
      key: 'action',
      header: 'Action',
      align: 'right',
      render: (inv) => (
        <button
          type="button"
          onClick={() => setReviewingInvoice(inv)}
          className="rounded-lg bg-[#F7F3FF] px-3 py-1.5 text-[12px] font-bold text-[#5425B8] transition-colors hover:bg-[#5425B8] hover:text-white"
        >
          Review
        </button>
      ),
    },
  ];

  const clientColumns: TableColumn<AccountantClient>[] = [
    {
      key: 'business',
      header: 'Business Name',
      render: (c) => (
        <div>
          <p className="font-semibold text-[#171638]">{c.businessName}</p>
          <p className="text-[11.5px] text-[#6B648E]">{c.contactName}</p>
        </div>
      ),
    },
    {
      key: 'gstin',
      header: 'GSTIN',
      render: (c) =>
        c.gstin ? (
          <span className="font-mono text-[12px] text-[#171638]">{c.gstin}</span>
        ) : (
          <span className="text-[12px] font-semibold text-[#C83254]">Missing GSTIN</span>
        ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (c) => (
        <span
          className={`inline-flex rounded-lg px-2 py-0.5 text-[11.5px] font-semibold capitalize ${
            c.status === 'active'
              ? 'bg-emerald-50 text-emerald-700'
              : c.status === 'pending'
                ? 'bg-amber-50 text-amber-800'
                : 'bg-slate-100 text-slate-700'
          }`}
        >
          {c.status}
        </span>
      ),
    },
    {
      key: 'revenue',
      header: 'Monthly Income',
      align: 'right',
      render: (c) => <span className="font-bold text-[#171638]">{formatINR(c.monthlyRevenue)}</span>,
    },
  ];

  const accountantAiSummary = useMemo(() => {
    const totalMonthlyRevenueINR = clients.reduce((s, c) => s + c.monthlyRevenue, 0);
    const totalMonthlyExpensesINR = clients.reduce((s, c) => s + c.monthlyExpenses, 0);
    return {
      totalClients: metrics.totalClients,
      activeClients: metrics.activeClients,
      pendingClients: metrics.pendingClients,
      inactiveClients: metrics.inactiveClients,
      pendingInvoicesCount: metrics.pendingInvoices,
      reviewedTodayCount: metrics.reviewedToday,
      totalMonthlyRevenueINR,
      totalMonthlyExpensesINR,
      netClientPortfolioProfitINR: totalMonthlyRevenueINR - totalMonthlyExpensesINR,
      clientsMissingGst: clients.filter((c) => !c.gstin).map((c) => c.businessName),
      clients: clients.map((c) => ({
        businessName: c.businessName,
        contactName: c.contactName,
        gstin: c.gstin || 'MISSING',
        status: c.status,
        monthlyRevenueINR: c.monthlyRevenue,
        monthlyExpensesINR: c.monthlyExpenses,
      })),
      invoices: invoices.map((i) => ({
        invoiceNumber: i.invoiceNumber,
        clientName: i.clientName,
        amountINR: i.amount,
        verificationStatus: i.verificationStatus,
        gstComplete: i.gstComplete,
        date: i.date,
      })),
    };
  }, [metrics, clients, invoices]);

  return (
    <div className="min-h-screen w-full bg-[#F7F3FF] flex overflow-x-hidden">
      <DashboardSidebar
        items={ACCOUNTANT_NAV_ITEMS}
        activeId={activeNav}
        onSelect={setActiveNav}
        onLogout={() => void onLogout()}
        mobileOpen={mobileNavOpen}
        onCloseMobile={() => setMobileNavOpen(false)}
        roleLabel="Accountant"
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <DashboardHeader
          user={user}
          title={`Welcome back, ${user.fullName.split(' ')[0]}!`}
          subtitle={`${user.businessName} · Practice & GST Audit Workspace`}
          onOpenMobileNav={() => setMobileNavOpen(true)}
          notifications={notifications}
          onMarkAllRead={() => setReadNotifications(true)}
          onOpenSettings={() => setActiveNav('settings')}
          onLogout={() => void onLogout()}
          isDemoMode={isDemoMode}
          onToggleDemoMode={() => setIsDemoMode((prev) => !prev)}
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          searchPlaceholder="Search clients and businesses..."
        />

        <main className="flex-1 p-4 sm:p-6 lg:p-8 space-y-6">
          {isDemoMode && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E9AD36]/60 bg-[#FFF8E6] px-4 py-3 text-[13px] text-[#7A5107]">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 shrink-0 text-[#C98512]" aria-hidden="true" />
                <span>
                  <strong>Demo Mode Active:</strong> Displaying sample client portfolios and GST audit queues. Turn off Demo Mode for live practice records.
                </span>
              </div>
              <button
                type="button"
                onClick={() => setIsDemoMode(false)}
                className="rounded-lg bg-white px-3 py-1.5 text-[12px] font-bold text-[#7A5107] shadow-xs"
              >
                Exit Demo Mode
              </button>
            </div>
          )}

          {dataError && (
            <div
              role="alert"
              className="flex items-center justify-between gap-3 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-[13px] text-red-800"
            >
              <span>{dataError}</span>
              <button
                type="button"
                onClick={() => void loadLiveRecords()}
                className="rounded-lg bg-white px-3 py-1 text-[12px] font-bold text-red-700"
              >
                Retry
              </button>
            </div>
          )}

          {activeNav === 'dashboard' && (
            <>
              {/* 4 Accountant KPI Cards */}
              <section
                aria-label="Accountant Key Metrics"
                className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4"
              >
                <KpiCard
                  title="Total Clients"
                  value={String(metrics.totalClients)}
                  changeLabel={`${metrics.pendingClients} onboarding pending`}
                  trend={metrics.totalClients > 0 ? 'up' : 'neutral'}
                  icon={Users}
                  tone="lavender"
                />
                <KpiCard
                  title="Pending Invoices"
                  value={String(metrics.pendingInvoices)}
                  changeLabel={
                    metrics.pendingInvoices > 0 ? 'Requires GST review' : 'All invoices reviewed'
                  }
                  trend={metrics.pendingInvoices > 0 ? 'down' : 'up'}
                  icon={FileText}
                  tone="amber"
                />
                <KpiCard
                  title="Reviewed Today"
                  value={String(metrics.reviewedToday)}
                  changeLabel="Verified audit trail"
                  trend={metrics.reviewedToday > 0 ? 'up' : 'neutral'}
                  icon={FileCheck2}
                  tone="mint"
                />
                <KpiCard
                  title="Active Businesses"
                  value={String(metrics.activeClients)}
                  changeLabel="GST filings up to date"
                  trend={metrics.activeClients > 0 ? 'up' : 'neutral'}
                  icon={Building2}
                  tone="sky"
                />
              </section>

              {/* Quick Actions */}
              <section
                aria-label="Quick Actions"
                className="grid grid-cols-2 gap-3 sm:grid-cols-4"
              >
                <button
                  type="button"
                  onClick={() => {
                    setModalMode('client');
                    setFormError(null);
                  }}
                  className="flex min-h-[48px] items-center justify-center gap-2.5 rounded-2xl border border-[#DFD2FF] bg-white px-4 py-3 text-[13.5px] font-bold text-[#171638] shadow-xs transition-all hover:border-[#5425B8] hover:bg-[#FAF8FF]"
                >
                  <Plus className="h-4.5 w-4.5 text-[#5425B8]" aria-hidden="true" />
                  <span className="truncate">Add Client</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setModalMode('invoice');
                    setFormError(null);
                  }}
                  className="flex min-h-[48px] items-center justify-center gap-2.5 rounded-2xl border border-[#DFD2FF] bg-white px-4 py-3 text-[13.5px] font-bold text-[#171638] shadow-xs transition-all hover:border-[#5425B8] hover:bg-[#FAF8FF]"
                >
                  <Upload className="h-4.5 w-4.5 text-[#5425B8]" aria-hidden="true" />
                  <span className="truncate">Upload Invoice</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveNav('reports')}
                  className="flex min-h-[48px] items-center justify-center gap-2.5 rounded-2xl border border-[#DFD2FF] bg-white px-4 py-3 text-[13.5px] font-bold text-[#171638] shadow-xs transition-all hover:border-[#5425B8] hover:bg-[#FAF8FF]"
                >
                  <FileSpreadsheet className="h-4.5 w-4.5 text-[#5425B8]" aria-hidden="true" />
                  <span className="truncate">Generate Report</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveNav('ai')}
                  className="flex min-h-[48px] items-center justify-center gap-2.5 rounded-2xl bg-gradient-to-r from-[#5425B8] to-[#321078] px-4 py-3 text-[13.5px] font-bold text-white shadow-sm transition-opacity hover:opacity-95"
                >
                  <Sparkles className="h-4.5 w-4.5 text-[#E9AD36]" aria-hidden="true" />
                  <span className="truncate">Ask AI Assistant</span>
                </button>
              </section>

              {/* Client Overview (Donut) + Financial Summary (Bar Chart) */}
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                {/* Client Overview Donut Chart */}
                <section className="lg:col-span-5 rounded-2xl border border-[#E5D9FF] bg-white p-5 shadow-[0_10px_28px_-14px_rgba(50,16,120,0.12)]">
                  <div className="border-b border-[#F1EBFF] pb-4">
                    <h3 className="text-[16px] font-bold text-[#171638]">Client Overview</h3>
                    <p className="text-[12.5px] text-[#5D577E]">
                      Active, pending &amp; inactive client status
                    </p>
                  </div>

                  {clients.length === 0 ? (
                    <div className="mt-4 flex h-[240px] flex-col items-center justify-center rounded-xl border border-dashed border-[#DFD2FF] bg-[#FCFAFF] p-4 text-center">
                      <p className="text-[14px] font-bold text-[#171638]">No clients added yet</p>
                      <p className="mt-1 text-[12.5px] text-[#5D577E]">
                        Add your first client or enable Demo Mode to inspect client distribution.
                      </p>
                      <button
                        type="button"
                        onClick={() => setIsDemoMode(true)}
                        className="mt-3 rounded-xl border border-[#DFD2FF] bg-white px-3.5 py-2 text-[12px] font-semibold text-[#5425B8]"
                      >
                        Preview Demo Mode
                      </button>
                    </div>
                  ) : (
                    <>
                      <div className="mt-3 h-[210px] w-full">
                        <ResponsiveContainer width="100%" height="100%">
                          <PieChart>
                            <Pie
                              data={donutData}
                              dataKey="value"
                              nameKey="name"
                              cx="50%"
                              cy="50%"
                              innerRadius={56}
                              outerRadius={82}
                              paddingAngle={4}
                            >
                              {donutData.map((entry, idx) => (
                                <Cell
                                  key={entry.name}
                                  fill={DONUT_COLORS[idx % DONUT_COLORS.length]}
                                />
                              ))}
                            </Pie>
                            <Tooltip />
                            <Legend />
                          </PieChart>
                        </ResponsiveContainer>
                      </div>
                      <div className="mt-2 grid grid-cols-3 gap-2 text-center">
                        <div className="rounded-xl bg-[#F7F3FF] p-2.5">
                          <p className="text-[11px] font-semibold text-[#5D577E]">Active</p>
                          <p className="text-[17px] font-bold text-[#5425B8] tabular-nums">
                            {metrics.activeClients}
                          </p>
                        </div>
                        <div className="rounded-xl bg-[#FFF9EE] p-2.5">
                          <p className="text-[11px] font-semibold text-[#8B5D09]">Pending</p>
                          <p className="text-[17px] font-bold text-[#B87709] tabular-nums">
                            {metrics.pendingClients}
                          </p>
                        </div>
                        <div className="rounded-xl bg-[#F5F4F8] p-2.5">
                          <p className="text-[11px] font-semibold text-[#5D577E]">Inactive</p>
                          <p className="text-[17px] font-bold text-[#4D476E] tabular-nums">
                            {metrics.inactiveClients}
                          </p>
                        </div>
                      </div>
                    </>
                  )}
                </section>

                {/* Financial Summary: Income vs Expenses */}
                <section className="lg:col-span-7 rounded-2xl border border-[#E5D9FF] bg-white p-5 shadow-[0_10px_28px_-14px_rgba(50,16,120,0.12)]">
                  <div className="border-b border-[#F1EBFF] pb-4">
                    <h3 className="text-[16px] font-bold text-[#171638]">Financial Summary</h3>
                    <p className="text-[12.5px] text-[#5D577E]">
                      Monthly client income vs expenses trend
                    </p>
                  </div>

                  <div className="mt-4 h-[280px] w-full">
                    {financialBarData.length === 0 ? (
                      <div className="flex h-full flex-col items-center justify-center rounded-xl border border-dashed border-[#DFD2FF] bg-[#FCFAFF] p-6 text-center">
                        <p className="text-[14px] font-bold text-[#171638]">
                          No client financials to chart
                        </p>
                        <p className="mt-1 text-[12.5px] text-[#5D577E]">
                          Add clients with monthly revenue and expenses to compare trends.
                        </p>
                      </div>
                    ) : (
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={financialBarData} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                          <CartesianGrid strokeDasharray="4 4" stroke="#EFE7FF" />
                          <XAxis
                            dataKey="name"
                            tick={{ fill: '#5D577E', fontSize: 11 }}
                            axisLine={{ stroke: '#E5D9FF' }}
                          />
                          <YAxis
                            tickFormatter={formatShortINR}
                            tick={{ fill: '#5D577E', fontSize: 11.5 }}
                            axisLine={{ stroke: '#E5D9FF' }}
                            width={56}
                          />
                          <Tooltip formatter={(val) => formatINR(Number(val))} />
                          <Legend />
                          <Bar dataKey="income" name="Income" fill="#5425B8" radius={[6, 6, 0, 0]} />
                          <Bar dataKey="expenses" name="Expenses" fill="#E9AD36" radius={[6, 6, 0, 0]} />
                        </BarChart>
                      </ResponsiveContainer>
                    )}
                  </div>
                </section>
              </div>

              {/* Pending for Review Table + AI Insights */}
              <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
                <section className="xl:col-span-7 rounded-2xl border border-[#E5D9FF] bg-white p-5 shadow-[0_10px_28px_-14px_rgba(50,16,120,0.12)] space-y-4">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <h3 className="text-[16px] font-bold text-[#171638]">Pending for Review</h3>
                      <p className="text-[12.5px] text-[#5D577E]">
                        Invoices awaiting verification and GST audit
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setModalMode('invoice')}
                      className="text-[12.5px] font-semibold text-[#5425B8] hover:underline"
                    >
                      + Upload Invoice
                    </button>
                  </div>

                  <DataTable
                    columns={invoiceColumns}
                    rows={filteredInvoices}
                    rowKey={(inv) => inv.id}
                    loading={loadingData && !isDemoMode}
                    emptyTitle="No invoices queued for review"
                    emptyDescription="Upload an invoice or switch on Demo Mode to test the verification workflow."
                  />
                </section>

                <section className="xl:col-span-5 rounded-2xl border border-[#E5D9FF] bg-white p-5 shadow-[0_10px_28px_-14px_rgba(50,16,120,0.12)] space-y-4">
                  <div className="flex items-center justify-between gap-2 border-b border-[#F1EBFF] pb-3.5">
                    <div>
                      <h3 className="text-[16px] font-bold text-[#171638]">AI Insights</h3>
                      <p className="text-[12.5px] text-[#5D577E]">
                        Missing GST, payment trends &amp; bookkeeping alerts
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void runGeminiInsights()}
                      disabled={loadingInsights}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[#F7F3FF] px-3 py-1.5 text-[12px] font-bold text-[#5425B8] hover:bg-[#E9DEFF] disabled:opacity-60"
                    >
                      <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{loadingInsights ? 'Analyzing...' : 'Refresh AI'}</span>
                    </button>
                  </div>

                  {insightsError && (
                    <p className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-[12px] text-red-800">
                      {insightsError}
                    </p>
                  )}

                  <div className="space-y-2.5">
                    {activeInsightsList.length === 0 ? (
                      <div className="rounded-xl border border-dashed border-[#DFD2FF] bg-[#FCFAFF] p-6 text-center text-[13px] text-[#5D577E]">
                        Add client records or click &ldquo;Refresh AI&rdquo; to inspect GST and bookkeeping insights.
                      </div>
                    ) : (
                      activeInsightsList.map((item) => (
                        <div
                          key={item.id}
                          className="flex items-start gap-3 rounded-xl border border-[#EFE7FF] bg-[#FAF8FF] p-3"
                        >
                          <AlertTriangle
                            className={`mt-0.5 h-4.5 w-4.5 shrink-0 ${
                              item.severity === 'critical'
                                ? 'text-[#C83254]'
                                : item.severity === 'warning'
                                  ? 'text-[#C98512]'
                                  : 'text-[#5425B8]'
                            }`}
                            aria-hidden="true"
                          />
                          <div className="min-w-0">
                            <p className="text-[13px] font-bold text-[#171638]">{item.title}</p>
                            <p className="mt-0.5 text-[12px] text-[#5D577E]">{item.detail}</p>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </section>
              </div>
            </>
          )}

          {/* CLIENTS MODULE */}
          {activeNav === 'clients' && (
            <section className="rounded-2xl border border-[#E5D9FF] bg-white p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-[18px] font-bold text-[#171638]">Client Businesses</h2>
                  <p className="text-[13px] text-[#5D577E]">
                    Manage GST compliance and monthly bookkeeping status
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setModalMode('client')}
                  className="inline-flex min-h-[40px] items-center gap-2 rounded-xl bg-[#5425B8] px-4 py-2 text-[13px] font-semibold text-white"
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  <span>Add Client</span>
                </button>
              </div>
              <DataTable
                columns={clientColumns}
                rows={filteredClients}
                rowKey={(c) => c.id}
                loading={loadingData && !isDemoMode}
                emptyTitle="No client businesses found"
                emptyDescription="Add a client business or adjust your search query."
              />
            </section>
          )}

          {/* INVOICES / VERIFICATION / BOOKKEEPING */}
          {(['invoices', 'verification', 'bookkeeping'] as AccountantNavSection[]).includes(activeNav) && (
            <section className="rounded-2xl border border-[#E5D9FF] bg-white p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-[18px] font-bold text-[#171638] capitalize">
                    {activeNav === 'verification' ? 'Invoice Verification Queue' : `${activeNav} Workspace`}
                  </h2>
                  <p className="text-[13px] text-[#5D577E]">
                    Click Review on any invoice to verify or flag GST details
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setModalMode('invoice')}
                  className="inline-flex min-h-[40px] items-center gap-2 rounded-xl bg-[#5425B8] px-4 py-2 text-[13px] font-semibold text-white"
                >
                  <Upload className="h-4 w-4" aria-hidden="true" />
                  <span>Upload Invoice</span>
                </button>
              </div>
              <DataTable
                columns={invoiceColumns}
                rows={filteredInvoices}
                rowKey={(inv) => inv.id}
                loading={loadingData && !isDemoMode}
                emptyTitle="No invoices in queue"
                emptyDescription="Upload an invoice above to begin GST verification."
              />
            </section>
          )}

          {/* REPORTS */}
          {activeNav === 'reports' && (
            <section className="rounded-2xl border border-[#E5D9FF] bg-white p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-[18px] font-bold text-[#171638]">Compliance &amp; Financial Reports</h2>
                  <p className="text-[13px] text-[#5D577E]">
                    Export client GST &amp; income summary as CSV
                  </p>
                </div>
                <button
                  type="button"
                  onClick={exportCsvReport}
                  disabled={clients.length === 0}
                  className="inline-flex min-h-[40px] items-center gap-2 rounded-xl bg-gradient-to-r from-[#5425B8] to-[#321078] px-4 py-2 text-[13px] font-semibold text-white disabled:opacity-50"
                >
                  <Download className="h-4 w-4" aria-hidden="true" />
                  <span>Download CSV Report</span>
                </button>
              </div>
              <DataTable
                columns={clientColumns}
                rows={filteredClients}
                rowKey={(c) => c.id}
                emptyTitle="No report data available"
                emptyDescription="Add clients or toggle Demo Mode to generate a client compliance report."
              />
            </section>
          )}

          {/* AI INSIGHTS & ASSISTANT */}
          {activeNav === 'ai' && (
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
              <section className="lg:col-span-7">
                <AiAssistantPanel
                  title="VyaparMantra CA & Audit Assistant"
                  subtitle="Query missing GSTINs, pending invoices, expenses, and client ratios"
                  suggestedPrompts={[
                    'Which clients are missing GSTIN details?',
                    'Which invoices are unpaid or pending verification?',
                    'Summarize monthly income vs expenses across all clients.',
                    'Which client has the highest monthly profit margin?',
                  ]}
                  summaryPayload={accountantAiSummary}
                  isDemoMode={isDemoMode}
                  authToken={authToken}
                  roleHeader="accountant"
                  storageKey={`vm_ai_chat_${user.id}_accountant`}
                  expanded
                />
              </section>
              <section className="lg:col-span-5 rounded-2xl border border-[#E5D9FF] bg-white p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-[16px] font-bold text-[#171638]">Automated Audit Signals</h3>
                  <button
                    type="button"
                    onClick={() => void runGeminiInsights()}
                    disabled={loadingInsights}
                    className="rounded-xl bg-[#5425B8] px-3 py-1.5 text-[12px] font-semibold text-white disabled:opacity-60"
                  >
                    {loadingInsights ? 'Running...' : 'Run Gemini Audit'}
                  </button>
                </div>
                {activeInsightsList.map((item) => (
                  <div
                    key={item.id}
                    className="rounded-xl border border-[#EFE7FF] bg-[#FAF8FF] p-3.5"
                  >
                    <p className="text-[13px] font-bold text-[#171638]">{item.title}</p>
                    <p className="mt-1 text-[12px] text-[#5D577E]">{item.detail}</p>
                  </div>
                ))}
              </section>
            </div>
          )}

          {/* SETTINGS */}
          {activeNav === 'settings' && (
            <section className="max-w-2xl rounded-2xl border border-[#E5D9FF] bg-white p-6 space-y-4">
              <h2 className="text-[18px] font-bold text-[#171638]">Accountant Practice Settings</h2>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 text-[13.5px]">
                <div className="rounded-xl border border-[#EFE7FF] bg-[#FAF8FF] p-4">
                  <p className="text-[12px] font-semibold text-[#6B648E]">Accountant Name</p>
                  <p className="mt-1 font-bold text-[#171638]">{user.fullName}</p>
                </div>
                <div className="rounded-xl border border-[#EFE7FF] bg-[#FAF8FF] p-4">
                  <p className="text-[12px] font-semibold text-[#6B648E]">Firm Name</p>
                  <p className="mt-1 font-bold text-[#171638]">{user.businessName}</p>
                </div>
                <div className="rounded-xl border border-[#EFE7FF] bg-[#FAF8FF] p-4">
                  <p className="text-[12px] font-semibold text-[#6B648E]">Registered Contact</p>
                  <p className="mt-1 font-bold text-[#171638]">{user.identifier}</p>
                </div>
                <div className="rounded-xl border border-[#EFE7FF] bg-[#FAF8FF] p-4">
                  <p className="text-[12px] font-semibold text-[#6B648E]">Access Role</p>
                  <p className="mt-1 font-bold text-[#5425B8]">Accountant (Verified)</p>
                </div>
              </div>
            </section>
          )}
        </main>
      </div>

      {/* REVIEW INVOICE MODAL */}
      {reviewingInvoice && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#171638]/55 p-4 backdrop-blur-xs"
        >
          <div className="w-full max-w-md rounded-2xl border border-[#E5D9FF] bg-white p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-[#EFE7FF] pb-3">
              <div className="flex items-center gap-2">
                <Briefcase className="h-5 w-5 text-[#5425B8]" aria-hidden="true" />
                <h3 className="text-[17px] font-bold text-[#171638]">
                  Review {reviewingInvoice.invoiceNumber}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setReviewingInvoice(null)}
                className="flex h-9 w-9 items-center justify-center rounded-lg text-[#5D577E] hover:bg-[#F7F3FF]"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <div className="space-y-2 rounded-xl border border-[#EFE7FF] bg-[#FAF8FF] p-4 text-[13.5px]">
              <p>
                <span className="font-semibold text-[#5D577E]">Client: </span>
                <strong className="text-[#171638]">{reviewingInvoice.clientName}</strong>
              </p>
              <p>
                <span className="font-semibold text-[#5D577E]">Amount: </span>
                <strong className="text-[#171638] tabular-nums">
                  {formatINR(reviewingInvoice.amount)}
                </strong>
              </p>
              <p>
                <span className="font-semibold text-[#5D577E]">GST Compliance: </span>
                <strong className={reviewingInvoice.gstComplete ? 'text-emerald-700' : 'text-[#C83254]'}>
                  {reviewingInvoice.gstComplete ? 'GST Details Complete' : 'Missing GST Details'}
                </strong>
              </p>
            </div>

            {isDemoMode && (
              <p className="text-[12px] text-[#8B5D09]">
                In Demo Mode, status changes are preview-only. Turn off Demo Mode to persist verification updates.
              </p>
            )}

            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => void handleUpdateInvoiceStatus(reviewingInvoice, 'verified')}
                className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2.5 text-[13.5px] font-semibold text-white hover:bg-emerald-700"
              >
                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                <span>Mark Verified</span>
              </button>
              <button
                type="button"
                onClick={() => void handleUpdateInvoiceStatus(reviewingInvoice, 'flagged')}
                className="flex-1 rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-[13.5px] font-semibold text-red-700 hover:bg-red-100"
              >
                Flag Issue
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ADD CLIENT / UPLOAD INVOICE MODAL */}
      {modalMode && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#171638]/55 p-4 backdrop-blur-xs"
        >
          <div className="w-full max-w-md rounded-2xl border border-[#E5D9FF] bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#EFE7FF] pb-3">
              <h3 className="text-[17px] font-bold text-[#171638]">
                {modalMode === 'client' ? 'Add Client Business' : 'Upload Invoice for Review'}
              </h3>
              <button
                type="button"
                onClick={() => setModalMode(null)}
                className="flex h-9 w-9 items-center justify-center rounded-lg text-[#5D577E] hover:bg-[#F7F3FF]"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            {formError && (
              <p className="mt-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-[12.5px] text-red-800">
                {formError}
              </p>
            )}

            {modalMode === 'client' ? (
              <form onSubmit={handleAddClient} className="mt-4 space-y-3.5">
                <div>
                  <label className="mb-1 block text-[12px] font-semibold text-[#171638]">Business Name</label>
                  <input
                    type="text"
                    required
                    value={cliBusiness}
                    onChange={(e) => setCliBusiness(e.target.value)}
                    placeholder="e.g. Bharat Textiles Pvt Ltd"
                    className="h-10 w-full rounded-xl border border-[#DFD2FF] bg-[#FAF8FF] px-3 text-[13px]"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1 block text-[12px] font-semibold text-[#171638]">Contact Person</label>
                    <input
                      type="text"
                      required
                      value={cliContact}
                      onChange={(e) => setCliContact(e.target.value)}
                      placeholder="Rohan Verma"
                      className="h-10 w-full rounded-xl border border-[#DFD2FF] bg-[#FAF8FF] px-3 text-[13px]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[12px] font-semibold text-[#171638]">Status</label>
                    <select
                      value={cliStatus}
                      onChange={(e) => setCliStatus(e.target.value as 'active' | 'pending' | 'inactive')}
                      className="h-10 w-full rounded-xl border border-[#DFD2FF] bg-[#FAF8FF] px-3 text-[13px]"
                    >
                      <option value="active">Active</option>
                      <option value="pending">Pending</option>
                      <option value="inactive">Inactive</option>
                    </select>
                  </div>
                </div>
                <div>
                  <label className="mb-1 block text-[12px] font-semibold text-[#171638]">GSTIN (Optional)</label>
                  <input
                    type="text"
                    maxLength={15}
                    value={cliGstin}
                    onChange={(e) => setCliGstin(e.target.value)}
                    placeholder="27AABCU9603R1ZM"
                    className="h-10 w-full rounded-xl border border-[#DFD2FF] bg-[#FAF8FF] px-3 text-[13px] font-mono uppercase"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1 block text-[12px] font-semibold text-[#171638]">Monthly Income (₹)</label>
                    <input
                      type="number"
                      min="0"
                      value={cliRevenue}
                      onChange={(e) => setCliRevenue(e.target.value)}
                      placeholder="250000"
                      className="h-10 w-full rounded-xl border border-[#DFD2FF] bg-[#FAF8FF] px-3 text-[13px]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[12px] font-semibold text-[#171638]">Monthly Expenses (₹)</label>
                    <input
                      type="number"
                      min="0"
                      value={cliExpenses}
                      onChange={(e) => setCliExpenses(e.target.value)}
                      placeholder="160000"
                      className="h-10 w-full rounded-xl border border-[#DFD2FF] bg-[#FAF8FF] px-3 text-[13px]"
                    />
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={savingForm}
                  className="w-full rounded-xl bg-gradient-to-r from-[#5425B8] to-[#321078] py-2.5 text-[14px] font-semibold text-white disabled:opacity-60"
                >
                  {savingForm ? 'Saving...' : 'Save Client'}
                </button>
              </form>
            ) : (
              <form onSubmit={handleAddInvoice} className="mt-4 space-y-3.5">
                <div>
                  <label className="mb-1 block text-[12px] font-semibold text-[#171638]">Invoice Number</label>
                  <input
                    type="text"
                    required
                    value={invNumber}
                    onChange={(e) => setInvNumber(e.target.value)}
                    placeholder="INV-2026-1050"
                    className="h-10 w-full rounded-xl border border-[#DFD2FF] bg-[#FAF8FF] px-3 text-[13px]"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[12px] font-semibold text-[#171638]">Client Name</label>
                  <input
                    type="text"
                    required
                    value={invClientName}
                    onChange={(e) => setInvClientName(e.target.value)}
                    placeholder="Sharma Supermart Pvt Ltd"
                    className="h-10 w-full rounded-xl border border-[#DFD2FF] bg-[#FAF8FF] px-3 text-[13px]"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1 block text-[12px] font-semibold text-[#171638]">Amount (₹)</label>
                    <input
                      type="number"
                      min="1"
                      required
                      value={invAmount}
                      onChange={(e) => setInvAmount(e.target.value)}
                      placeholder="54000"
                      className="h-10 w-full rounded-xl border border-[#DFD2FF] bg-[#FAF8FF] px-3 text-[13px]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[12px] font-semibold text-[#171638]">Invoice Date</label>
                    <input
                      type="date"
                      required
                      value={invDate}
                      onChange={(e) => setInvDate(e.target.value)}
                      className="h-10 w-full rounded-xl border border-[#DFD2FF] bg-[#FAF8FF] px-3 text-[13px]"
                    />
                  </div>
                </div>
                <label className="flex items-center gap-2 text-[13px] font-medium text-[#171638]">
                  <input
                    type="checkbox"
                    checked={invGstComplete}
                    onChange={(e) => setInvGstComplete(e.target.checked)}
                    className="h-4 w-4 accent-[#5425B8]"
                  />
                  <span>GSTIN &amp; HSN details verified complete</span>
                </label>
                <button
                  type="submit"
                  disabled={savingForm}
                  className="w-full rounded-xl bg-gradient-to-r from-[#5425B8] to-[#321078] py-2.5 text-[14px] font-semibold text-white disabled:opacity-60"
                >
                  {savingForm ? 'Uploading...' : 'Submit for Review'}
                </button>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
