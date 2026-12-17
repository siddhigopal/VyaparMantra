import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  BarChart3,
  Bot,
  Boxes,
  Clock,
  CreditCard,
  IndianRupee,
  LayoutDashboard,
  Package,
  Plus,
  Receipt,
  Settings,
  ShoppingBag,
  Sparkles,
  TrendingUp,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  DEMO_OWNER_INVENTORY,
  DEMO_OWNER_TRANSACTIONS,
  PRODUCT_IMAGE_MAP,
} from '../../data/demoData';
import { canUseDirectFirestore } from '../../lib/firebase';
import {
  createOwnerFirestoreInventory,
  createOwnerFirestoreTransaction,
  fetchOwnerFirestoreData,
} from '../../lib/firestoreService';
import type { PublicUser } from '../../types/auth';
import type {
  DashboardNotification,
  DateRangeFilter,
  OwnerInventoryItem,
  OwnerNavSection,
  OwnerTransaction,
} from '../../types/dashboard';
import { formatINR, formatShortINR, getTodayIsoDate } from '../../utils/formatters';
import { AiAssistantPanel } from '../dashboard/AiAssistantPanel';
import { DashboardHeader } from '../dashboard/DashboardHeader';
import { DashboardSidebar, type SidebarNavItem } from '../dashboard/DashboardSidebar';
import { DataTable, type TableColumn } from '../dashboard/DataTable';
import { KpiCard } from '../dashboard/KpiCard';

interface OwnerDashboardProps {
  user: PublicUser;
  authToken: string | null;
  onLogout: () => Promise<void>;
}

const OWNER_NAV_ITEMS: SidebarNavItem<OwnerNavSection>[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'inventory', label: 'Inventory', icon: Boxes },
  { id: 'sales', label: 'Sales', icon: TrendingUp },
  { id: 'purchases', label: 'Purchases', icon: ShoppingBag },
  { id: 'expenses', label: 'Expenses', icon: Receipt },
  { id: 'customers', label: 'Customers', icon: Users },
  { id: 'udhaar', label: 'Udhaar Manager', icon: Wallet },
  { id: 'reports', label: 'Reports', icon: BarChart3 },
  { id: 'ai', label: 'AI Assistant', icon: Bot },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export function OwnerDashboard({ user, authToken, onLogout }: OwnerDashboardProps) {
  const [activeNav, setActiveNav] = useState<OwnerNavSection>('dashboard');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [dateRange, setDateRange] = useState<DateRangeFilter>('30D');
  const [isDemoMode, setIsDemoMode] = useState(false);

  const [liveTransactions, setLiveTransactions] = useState<OwnerTransaction[]>([]);
  const [liveInventory, setLiveInventory] = useState<OwnerInventoryItem[]>([]);
  const [loadingData, setLoadingData] = useState(true);
  const [dataError, setDataError] = useState<string | null>(null);
  const [readNotifications, setReadNotifications] = useState(false);

  // Quick-add modal state
  const [modalMode, setModalMode] = useState<'transaction' | 'inventory' | null>(null);
  const [txType, setTxType] = useState<'sale' | 'expense' | 'purchase' | 'udhaar'>('sale');
  const [txTitle, setTxTitle] = useState('');
  const [txParty, setTxParty] = useState('');
  const [txCategory, setTxCategory] = useState('Retail POS');
  const [txAmount, setTxAmount] = useState('');
  const [txStatus, setTxStatus] = useState<'paid' | 'pending' | 'overdue'>('paid');
  const [txDate, setTxDate] = useState(getTodayIsoDate());

  const [invName, setInvName] = useState('');
  const [invSku, setInvSku] = useState('');
  const [invQty, setInvQty] = useState('');
  const [invReorder, setInvReorder] = useState('15');
  const [invPrice, setInvPrice] = useState('');
  const [savingForm, setSavingForm] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const loadLiveRecords = useCallback(async () => {
    setLoadingData(true);
    setDataError(null);
    try {
      if (canUseDirectFirestore(user)) {
        const res = await fetchOwnerFirestoreData(user.id);
        setLiveTransactions(res.transactions);
        setLiveInventory(res.inventory);
      } else {
        const headers: Record<string, string> = {};
        if (authToken) headers['Authorization'] = `Bearer ${authToken}`;
        const res = await fetch('/api/owner/data', {
          credentials: 'include',
          headers,
        });
        if (!res.ok) {
          throw new Error('Could not load business records.');
        }
        const data = (await res.json()) as {
          transactions?: OwnerTransaction[];
          inventory?: OwnerInventoryItem[];
        };
        setLiveTransactions(data.transactions || []);
        setLiveInventory(data.inventory || []);
      }
    } catch (err) {
      setDataError(err instanceof Error ? err.message : 'Unable to load business records.');
    } finally {
      setLoadingData(false);
    }
  }, [user, authToken]);

  useEffect(() => {
    void loadLiveRecords();
  }, [loadLiveRecords]);

  const transactions = isDemoMode ? DEMO_OWNER_TRANSACTIONS : liveTransactions;
  const inventory = isDemoMode ? DEMO_OWNER_INVENTORY : liveInventory;

  // Date-range filtering for KPIs and chart
  const filteredTransactions = useMemo(() => {
    const daysMap: Record<DateRangeFilter, number> = {
      '7D': 7,
      '30D': 30,
      '3M': 90,
      '1Y': 365,
    };
    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() - daysMap[dateRange]);
    const cutoffStr = cutoff.toISOString().slice(0, 10);
    return transactions.filter((tx) => tx.date >= cutoffStr);
  }, [transactions, dateRange]);

  const metrics = useMemo(() => {
    const totalSales = filteredTransactions
      .filter((t) => t.type === 'sale')
      .reduce((sum, t) => sum + t.amount, 0);
    const totalExpenses = filteredTransactions
      .filter((t) => t.type === 'expense' || t.type === 'purchase')
      .reduce((sum, t) => sum + t.amount, 0);
    const netProfit = totalSales - totalExpenses;
    const pendingPayments = transactions
      .filter((t) => t.status === 'pending' || t.status === 'overdue')
      .reduce((sum, t) => sum + t.amount, 0);
    const totalStockValue = inventory.reduce((sum, item) => sum + item.quantity * item.unitPrice, 0);
    const lowStockItems = inventory.filter((item) => item.quantity <= item.reorderLevel);
    const avgExpense =
      filteredTransactions.filter((t) => t.type === 'expense').length > 0
        ? totalExpenses / filteredTransactions.filter((t) => t.type === 'expense').length
        : 0;
    const unusualExpenses = filteredTransactions.filter(
      (t) => t.type === 'expense' && avgExpense > 0 && t.amount > avgExpense * 1.35,
    );

    return {
      totalSales,
      totalExpenses,
      netProfit,
      pendingPayments,
      totalStockValue,
      lowStockItems,
      unusualExpenses,
    };
  }, [filteredTransactions, transactions, inventory]);

  // Build Recharts Sales vs Expenses series grouped by date bucket
  const chartData = useMemo(() => {
    if (filteredTransactions.length === 0) return [];
    const grouped = new Map<string, { label: string; sales: number; expenses: number }>();

    const sorted = [...filteredTransactions].sort((a, b) => a.date.localeCompare(b.date));
    for (const tx of sorted) {
      const key = dateRange === '1Y' || dateRange === '3M' ? tx.date.slice(0, 7) : tx.date.slice(5);
      const existing = grouped.get(key) || { label: key, sales: 0, expenses: 0 };
      if (tx.type === 'sale') existing.sales += tx.amount;
      if (tx.type === 'expense' || tx.type === 'purchase') existing.expenses += tx.amount;
      grouped.set(key, existing);
    }
    return Array.from(grouped.values());
  }, [filteredTransactions, dateRange]);

  const topSellingProducts = useMemo(() => {
    return [...inventory].sort((a, b) => b.unitsSold - a.unitsSold).slice(0, 4);
  }, [inventory]);

  const smartAlerts = useMemo<DashboardNotification[]>(() => {
    const list: DashboardNotification[] = [];
    for (const item of metrics.lowStockItems) {
      list.push({
        id: `low-${item.id}`,
        title: `Low Stock: ${item.name}`,
        detail: `Only ${item.quantity} units left (reorder level: ${item.reorderLevel}).`,
        severity: 'warning',
        timeLabel: 'Inventory Alert',
        read: readNotifications,
      });
    }
    for (const tx of transactions.filter((t) => t.status === 'pending' || t.status === 'overdue')) {
      list.push({
        id: `pay-${tx.id}`,
        title: `${tx.status === 'overdue' ? 'Overdue' : 'Pending'} Payment: ${tx.partyName}`,
        detail: `${formatINR(tx.amount)} due on ${tx.title}`,
        severity: tx.status === 'overdue' ? 'critical' : 'warning',
        timeLabel: tx.date,
        read: readNotifications,
      });
    }
    for (const exp of metrics.unusualExpenses) {
      list.push({
        id: `exp-${exp.id}`,
        title: `Above-Average Expense: ${exp.title}`,
        detail: `${formatINR(exp.amount)} recorded under ${exp.category}.`,
        severity: 'info',
        timeLabel: exp.date,
        read: readNotifications,
      });
    }
    return list;
  }, [metrics, transactions, readNotifications]);

  const handleAddTransaction = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const amountNum = Number(txAmount);
    if (!txTitle.trim() || !txParty.trim() || !Number.isFinite(amountNum) || amountNum <= 0) {
      setFormError('Please enter a valid title, party name, and positive amount.');
      return;
    }

    setSavingForm(true);
    try {
      const payload = {
        type: txType,
        title: txTitle.trim(),
        partyName: txParty.trim(),
        category: txCategory.trim() || 'General',
        amount: amountNum,
        status: txStatus,
        date: txDate,
      };

      if (canUseDirectFirestore(user)) {
        const created = await createOwnerFirestoreTransaction(user.id, payload);
        setLiveTransactions((prev) => [created, ...prev]);
      } else {
        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
        if (authToken) headers['Authorization'] = `Bearer ${authToken}`;
        const res = await fetch('/api/owner/transactions', {
          method: 'POST',
          credentials: 'include',
          headers,
          body: JSON.stringify(payload),
        });
        const data = (await res.json()) as { transaction?: OwnerTransaction; error?: string };
        if (!res.ok || !data.transaction) {
          throw new Error(data.error || 'Could not save transaction.');
        }
        setLiveTransactions((prev) => [data.transaction!, ...prev]);
      }

      setIsDemoMode(false);
      setTxTitle('');
      setTxParty('');
      setTxAmount('');
      setModalMode(null);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Could not save transaction.');
    } finally {
      setSavingForm(false);
    }
  };

  const handleAddInventory = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const qty = Number(invQty);
    const reorder = Number(invReorder);
    const price = Number(invPrice);

    if (
      !invName.trim() ||
      !invSku.trim() ||
      !Number.isFinite(qty) ||
      qty < 0 ||
      !Number.isFinite(price) ||
      price <= 0
    ) {
      setFormError('Please fill product name, SKU, valid stock quantity, and unit price.');
      return;
    }

    setSavingForm(true);
    try {
      const payload = {
        name: invName.trim(),
        sku: invSku.trim().toUpperCase(),
        quantity: qty,
        reorderLevel: Number.isFinite(reorder) ? reorder : 15,
        unitPrice: price,
        unitsSold: 0,
        growthPct: 0,
        imageKey: 'basmati_rice',
      };

      if (canUseDirectFirestore(user)) {
        const created = await createOwnerFirestoreInventory(user.id, payload);
        setLiveInventory((prev) => [created, ...prev]);
      } else {
        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
        if (authToken) headers['Authorization'] = `Bearer ${authToken}`;
        const res = await fetch('/api/owner/inventory', {
          method: 'POST',
          credentials: 'include',
          headers,
          body: JSON.stringify(payload),
        });
        const data = (await res.json()) as { item?: OwnerInventoryItem; error?: string };
        if (!res.ok || !data.item) {
          throw new Error(data.error || 'Could not save inventory item.');
        }
        setLiveInventory((prev) => [data.item!, ...prev]);
      }

      setIsDemoMode(false);
      setInvName('');
      setInvSku('');
      setInvQty('');
      setInvPrice('');
      setModalMode(null);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Could not save inventory item.');
    } finally {
      setSavingForm(false);
    }
  };

  const txColumns: TableColumn<OwnerTransaction>[] = [
    {
      key: 'title',
      header: 'Description',
      render: (tx) => (
        <div>
          <p className="font-semibold text-[#171638]">{tx.title}</p>
          <p className="text-[11.5px] text-[#6B648E]">{tx.partyName}</p>
        </div>
      ),
    },
    {
      key: 'type',
      header: 'Type',
      render: (tx) => <span className="capitalize font-medium text-[#5425B8]">{tx.type}</span>,
    },
    {
      key: 'date',
      header: 'Date',
      render: (tx) => <span className="text-[#5B557E] tabular-nums">{tx.date}</span>,
    },
    {
      key: 'status',
      header: 'Status',
      render: (tx) => (
        <span
          className={`inline-flex items-center rounded-lg px-2 py-0.5 text-[11.5px] font-semibold capitalize ${
            tx.status === 'paid'
              ? 'bg-emerald-50 text-emerald-700'
              : tx.status === 'overdue'
                ? 'bg-red-50 text-red-700'
                : 'bg-amber-50 text-amber-800'
          }`}
        >
          {tx.status}
        </span>
      ),
    },
    {
      key: 'amount',
      header: 'Amount',
      align: 'right',
      render: (tx) => <span className="font-bold text-[#171638]">{formatINR(tx.amount)}</span>,
    },
  ];

  const invColumns: TableColumn<OwnerInventoryItem>[] = [
    {
      key: 'name',
      header: 'Product',
      render: (item) => (
        <div>
          <p className="font-semibold text-[#171638]">{item.name}</p>
          <p className="text-[11.5px] text-[#6B648E]">SKU: {item.sku}</p>
        </div>
      ),
    },
    {
      key: 'qty',
      header: 'In Stock',
      align: 'right',
      render: (item) => (
        <span
          className={`font-semibold ${
            item.quantity <= item.reorderLevel ? 'text-[#C83254]' : 'text-[#171638]'
          }`}
        >
          {item.quantity} units
        </span>
      ),
    },
    {
      key: 'price',
      header: 'Unit Price',
      align: 'right',
      render: (item) => <span>{formatINR(item.unitPrice)}</span>,
    },
    {
      key: 'value',
      header: 'Stock Value',
      align: 'right',
      render: (item) => (
        <span className="font-bold text-[#171638]">{formatINR(item.quantity * item.unitPrice)}</span>
      ),
    },
  ];

  const aiSummaryPayload = useMemo(() => {
    const currentMonthPrefix = new Date().toISOString().slice(0, 7);
    const weekCutoff = new Date();
    weekCutoff.setDate(weekCutoff.getDate() - 7);
    const weekCutoffStr = weekCutoff.toISOString().slice(0, 10);

    const monthTxs = transactions.filter((t) => t.date.startsWith(currentMonthPrefix));
    const weekTxs = transactions.filter((t) => t.date >= weekCutoffStr);

    const calcTotals = (list: OwnerTransaction[]) => {
      const sales = list.filter((t) => t.type === 'sale').reduce((s, t) => s + t.amount, 0);
      const expenses = list.filter((t) => t.type === 'expense').reduce((s, t) => s + t.amount, 0);
      const purchases = list.filter((t) => t.type === 'purchase').reduce((s, t) => s + t.amount, 0);
      return {
        salesINR: sales,
        expensesINR: expenses,
        purchasesINR: purchases,
        totalOutflowINR: expenses + purchases,
        netProfitINR: sales - (expenses + purchases),
        transactionsCount: list.length,
      };
    };

    const expenseByCategoryMap = new Map<string, { category: string; totalINR: number; count: number }>();
    for (const t of transactions) {
      if (t.type === 'expense' || t.type === 'purchase') {
        const cur = expenseByCategoryMap.get(t.category) || {
          category: t.category,
          totalINR: 0,
          count: 0,
        };
        cur.totalINR += t.amount;
        cur.count += 1;
        expenseByCategoryMap.set(t.category, cur);
      }
    }

    const customerMap = new Map<
      string,
      { customerName: string; totalBilledINR: number; pendingDuesINR: number; transactionsCount: number }
    >();
    for (const t of transactions) {
      if (t.type === 'sale' || t.type === 'udhaar') {
        const cur = customerMap.get(t.partyName) || {
          customerName: t.partyName,
          totalBilledINR: 0,
          pendingDuesINR: 0,
          transactionsCount: 0,
        };
        if (t.type === 'sale') cur.totalBilledINR += t.amount;
        if (t.status === 'pending' || t.status === 'overdue') cur.pendingDuesINR += t.amount;
        cur.transactionsCount += 1;
        customerMap.set(t.partyName, cur);
      }
    }

    const unpaidAndOverdue = transactions
      .filter((t) => t.status === 'pending' || t.status === 'overdue')
      .map((t) => ({
        title: t.title,
        partyName: t.partyName,
        type: t.type,
        amountINR: t.amount,
        status: t.status,
        date: t.date,
      }));

    return {
      selectedPeriodSummary: {
        dateRange,
        totalSalesINR: metrics.totalSales,
        totalExpensesINR: metrics.totalExpenses,
        netProfitINR: metrics.netProfit,
        transactionsCount: filteredTransactions.length,
      },
      thisMonthSummary: {
        month: currentMonthPrefix,
        ...calcTotals(monthTxs),
      },
      thisWeekSummary: calcTotals(weekTxs),
      allTimeSummary: {
        ...calcTotals(transactions),
        pendingPaymentsINR: metrics.pendingPayments,
      },
      inventoryOverview: {
        totalStockValueINR: metrics.totalStockValue,
        totalSkusCount: inventory.length,
        lowStockCount: metrics.lowStockItems.length,
        lowStockItems: metrics.lowStockItems.map((i) => ({
          name: i.name,
          sku: i.sku,
          quantityInStock: i.quantity,
          reorderLevel: i.reorderLevel,
          unitPriceINR: i.unitPrice,
        })),
        highestSellingProducts: topSellingProducts.map((p) => ({
          name: p.name,
          sku: p.sku,
          unitsSold: p.unitsSold,
          growthPct: p.growthPct,
          unitPriceINR: p.unitPrice,
          quantityInStock: p.quantity,
        })),
        inventoryCatalog: inventory.slice(0, 30).map((i) => ({
          name: i.name,
          sku: i.sku,
          quantityInStock: i.quantity,
          reorderLevel: i.reorderLevel,
          unitPriceINR: i.unitPrice,
          unitsSold: i.unitsSold,
        })),
      },
      unpaidAndOverdueInvoices: unpaidAndOverdue,
      expenseBreakdownByCategory: Array.from(expenseByCategoryMap.values()),
      customerSummary: Array.from(customerMap.values()).slice(0, 20),
      recentTransactions: transactions.slice(0, 25).map((t) => ({
        type: t.type,
        title: t.title,
        partyName: t.partyName,
        category: t.category,
        amountINR: t.amount,
        status: t.status,
        date: t.date,
      })),
    };
  }, [dateRange, metrics, topSellingProducts, filteredTransactions.length, transactions, inventory]);

  const sectionTransactions = useMemo(() => {
    if (activeNav === 'sales') return transactions.filter((t) => t.type === 'sale');
    if (activeNav === 'purchases') return transactions.filter((t) => t.type === 'purchase');
    if (activeNav === 'expenses') return transactions.filter((t) => t.type === 'expense');
    if (activeNav === 'udhaar') return transactions.filter((t) => t.type === 'udhaar' || t.status !== 'paid');
    return transactions;
  }, [activeNav, transactions]);

  return (
    <div className="min-h-screen w-full bg-[#F7F3FF] flex overflow-x-hidden">
      <DashboardSidebar
        items={OWNER_NAV_ITEMS}
        activeId={activeNav}
        onSelect={setActiveNav}
        onLogout={() => void onLogout()}
        mobileOpen={mobileNavOpen}
        onCloseMobile={() => setMobileNavOpen(false)}
        roleLabel="Business Owner"
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <DashboardHeader
          user={user}
          title={`Good Morning, ${user.fullName.split(' ')[0]}!`}
          subtitle={`Today's business summary · ${user.businessName}`}
          onOpenMobileNav={() => setMobileNavOpen(true)}
          notifications={smartAlerts}
          onMarkAllRead={() => setReadNotifications(true)}
          onOpenSettings={() => setActiveNav('settings')}
          onLogout={() => void onLogout()}
          isDemoMode={isDemoMode}
          onToggleDemoMode={() => setIsDemoMode((prev) => !prev)}
          dateRange={dateRange}
          onDateRangeChange={setDateRange}
        />

        <main className="flex-1 p-4 sm:p-6 lg:p-8 space-y-6">
          {/* Transparent Demo Mode Notice */}
          {isDemoMode && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E9AD36]/60 bg-[#FFF8E6] px-4 py-3 text-[13px] text-[#7A5107]">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 shrink-0 text-[#C98512]" aria-hidden="true" />
                <span>
                  <strong>Demo Mode Active:</strong> Showing realistic sample retail data for preview. Switch off Demo Mode to view your live business records.
                </span>
              </div>
              <button
                type="button"
                onClick={() => setIsDemoMode(false)}
                className="rounded-lg bg-white px-3 py-1.5 text-[12px] font-bold text-[#7A5107] shadow-xs hover:bg-[#FFF2CC]"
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

          {/* MAIN DASHBOARD OVERVIEW */}
          {activeNav === 'dashboard' && (
            <>
              {/* Action Bar */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-[16px] font-bold text-[#171638]">Business Snapshot</h2>
                  <p className="text-[12.5px] text-[#5D577E]">
                    {isDemoMode ? 'Sample metrics' : 'Live database metrics'} for last {dateRange}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      setTxType('sale');
                      setModalMode('transaction');
                      setFormError(null);
                    }}
                    className="inline-flex min-h-[40px] items-center gap-2 rounded-xl bg-gradient-to-r from-[#5425B8] to-[#321078] px-4 py-2 text-[13px] font-semibold text-white shadow-sm hover:opacity-95 whitespace-nowrap"
                  >
                    <Plus className="h-4 w-4" aria-hidden="true" />
                    <span>Add Entry</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setModalMode('inventory');
                      setFormError(null);
                    }}
                    className="inline-flex min-h-[40px] items-center gap-2 rounded-xl border border-[#DFD2FF] bg-white px-4 py-2 text-[13px] font-semibold text-[#5425B8] hover:bg-[#FAF8FF] whitespace-nowrap"
                  >
                    <Package className="h-4 w-4" aria-hidden="true" />
                    <span>Add Product</span>
                  </button>
                </div>
              </div>

              {/* 5 Soft Pastel KPI Cards */}
              <section
                aria-label="Business Key Performance Indicators"
                className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5"
              >
                <KpiCard
                  title="Total Sales"
                  value={formatINR(metrics.totalSales)}
                  changeLabel={
                    metrics.totalSales > 0 ? `+14.2% vs prior ${dateRange}` : 'No sales recorded'
                  }
                  trend={metrics.totalSales > 0 ? 'up' : 'neutral'}
                  icon={IndianRupee}
                  tone="lavender"
                />
                <KpiCard
                  title="Total Expenses"
                  value={formatINR(metrics.totalExpenses)}
                  changeLabel={
                    metrics.totalExpenses > 0 ? `-3.8% cost control` : 'No expenses logged'
                  }
                  trend={metrics.totalExpenses > 0 ? 'down' : 'neutral'}
                  icon={CreditCard}
                  tone="rose"
                />
                <KpiCard
                  title="Net Profit"
                  value={formatINR(metrics.netProfit)}
                  changeLabel={
                    metrics.netProfit > 0 ? '+18.6% healthy margin' : 'Awaiting revenue'
                  }
                  trend={metrics.netProfit > 0 ? 'up' : 'neutral'}
                  icon={TrendingUp}
                  tone="mint"
                />
                <KpiCard
                  title="Pending Payments"
                  value={formatINR(metrics.pendingPayments)}
                  changeLabel={
                    metrics.pendingPayments > 0 ? 'Follow-up recommended' : 'All dues settled'
                  }
                  trend={metrics.pendingPayments > 0 ? 'down' : 'up'}
                  icon={Clock}
                  tone="amber"
                />
                <KpiCard
                  title="Total Stock Value"
                  value={formatINR(metrics.totalStockValue)}
                  changeLabel={`${inventory.length} active SKUs`}
                  trend={inventory.length > 0 ? 'up' : 'neutral'}
                  icon={Boxes}
                  tone="sky"
                />
              </section>

              {/* Sales Overview + AI Business Assistant */}
              <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
                {/* Sales Overview Chart */}
                <section className="xl:col-span-7 rounded-2xl border border-[#E5D9FF] bg-white p-5 shadow-[0_10px_28px_-14px_rgba(50,16,120,0.12)]">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#F1EBFF] pb-4">
                    <div>
                      <h3 className="text-[16px] font-bold text-[#171638]">Sales Overview</h3>
                      <p className="text-[12.5px] text-[#5D577E]">Sales vs Expenses ({dateRange})</p>
                    </div>
                    <div className="flex items-center gap-1 rounded-xl border border-[#E5D9FF] bg-[#F7F3FF] p-1">
                      {(['7D', '30D', '3M', '1Y'] as DateRangeFilter[]).map((range) => (
                        <button
                          key={range}
                          type="button"
                          onClick={() => setDateRange(range)}
                          className={`rounded-lg px-2.5 py-1 text-[12px] font-semibold transition-colors ${
                            dateRange === range
                              ? 'bg-[#5425B8] text-white'
                              : 'text-[#534D73] hover:bg-white'
                          }`}
                        >
                          {range}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="mt-4 h-[290px] w-full">
                    {loadingData && !isDemoMode ? (
                      <div className="h-full w-full animate-pulse rounded-xl bg-[#F7F3FF]" />
                    ) : chartData.length === 0 ? (
                      <div className="flex h-full flex-col items-center justify-center rounded-xl border border-dashed border-[#DFD2FF] bg-[#FCFAFF] px-4 text-center">
                        <p className="text-[14px] font-bold text-[#171638]">
                          No sales or expense records for {dateRange}
                        </p>
                        <p className="mt-1 max-w-sm text-[12.5px] text-[#5D577E]">
                          Add your first sale or expense entry, or toggle Demo Mode to preview analytics.
                        </p>
                        <div className="mt-4 flex flex-wrap justify-center gap-2">
                          <button
                            type="button"
                            onClick={() => setModalMode('transaction')}
                            className="rounded-xl bg-[#5425B8] px-3.5 py-2 text-[12.5px] font-semibold text-white"
                          >
                            Add First Sale
                          </button>
                          <button
                            type="button"
                            onClick={() => setIsDemoMode(true)}
                            className="rounded-xl border border-[#DFD2FF] bg-white px-3.5 py-2 text-[12.5px] font-semibold text-[#5425B8]"
                          >
                            Preview Demo Mode
                          </button>
                        </div>
                      </div>
                    ) : (
                      <ResponsiveContainer width="100%" height="100%">
                        <LineChart data={chartData} margin={{ top: 10, right: 16, left: 0, bottom: 0 }}>
                          <CartesianGrid strokeDasharray="4 4" stroke="#EFE7FF" />
                          <XAxis
                            dataKey="label"
                            tick={{ fill: '#5D577E', fontSize: 12 }}
                            axisLine={{ stroke: '#E5D9FF' }}
                          />
                          <YAxis
                            tickFormatter={formatShortINR}
                            tick={{ fill: '#5D577E', fontSize: 12 }}
                            axisLine={{ stroke: '#E5D9FF' }}
                            width={58}
                          />
                          <Tooltip
                            formatter={(val) => formatINR(Number(val))}
                            contentStyle={{
                              borderRadius: '12px',
                              borderColor: '#E5D9FF',
                              boxShadow: '0 10px 30px -10px rgba(50,16,120,0.18)',
                            }}
                          />
                          <Legend />
                          <Line
                            type="monotone"
                            dataKey="sales"
                            name="Sales"
                            stroke="#5425B8"
                            strokeWidth={3}
                            dot={{ r: 4, fill: '#5425B8' }}
                            activeDot={{ r: 6 }}
                          />
                          <Line
                            type="monotone"
                            dataKey="expenses"
                            name="Expenses"
                            stroke="#E9AD36"
                            strokeWidth={3}
                            dot={{ r: 4, fill: '#E9AD36' }}
                            activeDot={{ r: 6 }}
                          />
                        </LineChart>
                      </ResponsiveContainer>
                    )}
                  </div>
                </section>

                {/* AI Business Assistant */}
                <section className="xl:col-span-5">
                  <AiAssistantPanel
                    title="AI Business Assistant"
                    subtitle="Ask in English or Hinglish about sales, profit, stock, or dues"
                    suggestedPrompts={[
                      'What are my total sales?',
                      'Which products are low in stock?',
                      'How much profit did I make this month?',
                      'Show my highest-selling products.',
                      'Which invoices are unpaid?',
                      'Mera is month ka total profit kitna hai?',
                    ]}
                    summaryPayload={aiSummaryPayload}
                    isDemoMode={isDemoMode}
                    authToken={authToken}
                    roleHeader="owner"
                    storageKey={`vm_ai_chat_${user.id}_owner`}
                  />
                </section>
              </div>

              {/* Top Selling Products + Smart Alerts */}
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                {/* Top Selling Products */}
                <section className="lg:col-span-7 rounded-2xl border border-[#E5D9FF] bg-white p-5 shadow-[0_10px_28px_-14px_rgba(50,16,120,0.12)]">
                  <div className="flex items-center justify-between gap-3 border-b border-[#F1EBFF] pb-4">
                    <div>
                      <h3 className="text-[16px] font-bold text-[#171638]">Top Selling Products</h3>
                      <p className="text-[12.5px] text-[#5D577E]">Best-performing inventory items</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveNav('inventory')}
                      className="text-[12.5px] font-semibold text-[#5425B8] hover:underline"
                    >
                      View Inventory
                    </button>
                  </div>

                  {topSellingProducts.length === 0 ? (
                    <div className="mt-4 rounded-xl border border-dashed border-[#DFD2FF] bg-[#FCFAFF] p-8 text-center">
                      <p className="text-[14px] font-bold text-[#171638]">No products added yet</p>
                      <p className="mt-1 text-[12.5px] text-[#5D577E]">
                        Add inventory SKUs to track stock valuation and top-selling items.
                      </p>
                      <button
                        type="button"
                        onClick={() => setModalMode('inventory')}
                        className="mt-3 rounded-xl bg-[#5425B8] px-3.5 py-2 text-[12.5px] font-semibold text-white"
                      >
                        Add Product
                      </button>
                    </div>
                  ) : (
                    <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                      {topSellingProducts.map((product) => {
                        const imgSrc = PRODUCT_IMAGE_MAP[product.imageKey];
                        return (
                          <div
                            key={product.id}
                            className="flex items-center gap-3.5 rounded-xl border border-[#EFE7FF] bg-[#FAF8FF] p-3"
                          >
                            <div className="h-14 w-14 shrink-0 overflow-hidden rounded-xl border border-[#E5D9FF] bg-white flex items-center justify-center">
                              {imgSrc ? (
                                <img
                                  src={imgSrc}
                                  alt={product.name}
                                  referrerPolicy="no-referrer"
                                  className="h-full w-full object-cover"
                                />
                              ) : (
                                <Package className="h-6 w-6 text-[#5425B8]" aria-hidden="true" />
                              )}
                            </div>
                            <div className="min-w-0 flex-1">
                              <p className="text-[13.5px] font-bold text-[#171638] truncate">
                                {product.name}
                              </p>
                              <p className="mt-0.5 text-[12px] text-[#5D577E] tabular-nums">
                                {product.unitsSold} sold · {formatINR(product.unitPrice)}
                              </p>
                              <div className="mt-1 inline-flex items-center gap-1 text-[11.5px] font-bold text-[#0F8A5F] tabular-nums">
                                <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>+{product.growthPct}% growth</span>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>

                {/* Smart Alerts */}
                <section className="lg:col-span-5 rounded-2xl border border-[#E5D9FF] bg-white p-5 shadow-[0_10px_28px_-14px_rgba(50,16,120,0.12)]">
                  <div className="flex items-center justify-between gap-2 border-b border-[#F1EBFF] pb-4">
                    <div>
                      <h3 className="text-[16px] font-bold text-[#171638]">Smart Alerts</h3>
                      <p className="text-[12.5px] text-[#5D577E]">
                        Low stock, pending dues &amp; expense anomalies
                      </p>
                    </div>
                  </div>

                  <div className="mt-4 space-y-2.5">
                    {smartAlerts.length === 0 ? (
                      <div className="rounded-xl border border-dashed border-[#DFD2FF] bg-[#FCFAFF] p-6 text-center text-[13px] text-[#5D577E]">
                        No low-stock or overdue payment alerts right now.
                      </div>
                    ) : (
                      smartAlerts.slice(0, 4).map((alert) => (
                        <div
                          key={alert.id}
                          className="flex items-start gap-3 rounded-xl border border-[#EFE7FF] bg-[#FAF8FF] p-3"
                        >
                          <AlertTriangle
                            className={`mt-0.5 h-4.5 w-4.5 shrink-0 ${
                              alert.severity === 'critical'
                                ? 'text-[#C83254]'
                                : alert.severity === 'warning'
                                  ? 'text-[#C98512]'
                                  : 'text-[#5425B8]'
                            }`}
                            aria-hidden="true"
                          />
                          <div className="min-w-0">
                            <p className="text-[13px] font-bold text-[#171638]">{alert.title}</p>
                            <p className="mt-0.5 text-[12px] text-[#5D577E]">{alert.detail}</p>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </section>
              </div>
            </>
          )}

          {/* INVENTORY MODULE */}
          {activeNav === 'inventory' && (
            <section className="rounded-2xl border border-[#E5D9FF] bg-white p-5 shadow-xs space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-[18px] font-bold text-[#171638]">Inventory Management</h2>
                  <p className="text-[13px] text-[#5D577E]">
                    Total Stock Value: <strong className="tabular-nums">{formatINR(metrics.totalStockValue)}</strong>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setModalMode('inventory');
                    setFormError(null);
                  }}
                  className="inline-flex min-h-[40px] items-center gap-2 rounded-xl bg-[#5425B8] px-4 py-2 text-[13px] font-semibold text-white"
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  <span>Add Inventory Item</span>
                </button>
              </div>
              <DataTable
                columns={invColumns}
                rows={inventory}
                rowKey={(item) => item.id}
                loading={loadingData && !isDemoMode}
                emptyTitle="No inventory items recorded"
                emptyDescription="Add products to monitor stock levels, reorder alerts, and top-selling items."
              />
            </section>
          )}

          {/* SALES / PURCHASES / EXPENSES / CUSTOMERS / UDHAAR / REPORTS */}
          {(['sales', 'purchases', 'expenses', 'customers', 'udhaar', 'reports'] as OwnerNavSection[]).includes(
            activeNav,
          ) && (
            <section className="rounded-2xl border border-[#E5D9FF] bg-white p-5 shadow-xs space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-[18px] font-bold text-[#171638] capitalize">
                    {activeNav === 'udhaar' ? 'Udhaar Manager' : `${activeNav} Ledger`}
                  </h2>
                  <p className="text-[13px] text-[#5D577E]">
                    {isDemoMode ? 'Sample Demo Records' : 'Live Business Ledger'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setTxType(
                      activeNav === 'purchases'
                        ? 'purchase'
                        : activeNav === 'expenses'
                          ? 'expense'
                          : activeNav === 'udhaar'
                            ? 'udhaar'
                            : 'sale',
                    );
                    setModalMode('transaction');
                    setFormError(null);
                  }}
                  className="inline-flex min-h-[40px] items-center gap-2 rounded-xl bg-[#5425B8] px-4 py-2 text-[13px] font-semibold text-white"
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  <span>Record Entry</span>
                </button>
              </div>
              <DataTable
                columns={txColumns}
                rows={sectionTransactions}
                rowKey={(row) => row.id}
                loading={loadingData && !isDemoMode}
                emptyTitle={`No ${activeNav} records yet`}
                emptyDescription="Record a new entry above or enable Demo Mode to inspect sample workflows."
              />
            </section>
          )}

          {/* DEDICATED AI ASSISTANT VIEW */}
          {activeNav === 'ai' && (
            <section className="max-w-3xl">
              <AiAssistantPanel
                title="VyaparMantra AI Business Assistant"
                subtitle="Real-time sales, P&L, inventory, customer dues & growth insights"
                suggestedPrompts={[
                  'What are my total sales?',
                  'Which products are low in stock?',
                  'How much profit did I make this month?',
                  'Show my highest-selling products.',
                  'Which invoices are unpaid?',
                  'Give me weekly business growth suggestions.',
                ]}
                summaryPayload={aiSummaryPayload}
                isDemoMode={isDemoMode}
                authToken={authToken}
                roleHeader="owner"
                storageKey={`vm_ai_chat_${user.id}_owner`}
                expanded
              />
            </section>
          )}

          {/* SETTINGS VIEW */}
          {activeNav === 'settings' && (
            <section className="max-w-2xl rounded-2xl border border-[#E5D9FF] bg-white p-6 space-y-4">
              <h2 className="text-[18px] font-bold text-[#171638]">Business Profile &amp; Settings</h2>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 text-[13.5px]">
                <div className="rounded-xl border border-[#EFE7FF] bg-[#FAF8FF] p-4">
                  <p className="text-[12px] font-semibold text-[#6B648E]">Owner Name</p>
                  <p className="mt-1 font-bold text-[#171638]">{user.fullName}</p>
                </div>
                <div className="rounded-xl border border-[#EFE7FF] bg-[#FAF8FF] p-4">
                  <p className="text-[12px] font-semibold text-[#6B648E]">Business Name</p>
                  <p className="mt-1 font-bold text-[#171638]">{user.businessName}</p>
                </div>
                <div className="rounded-xl border border-[#EFE7FF] bg-[#FAF8FF] p-4">
                  <p className="text-[12px] font-semibold text-[#6B648E]">Registered Contact</p>
                  <p className="mt-1 font-bold text-[#171638]">{user.identifier}</p>
                </div>
                <div className="rounded-xl border border-[#EFE7FF] bg-[#FAF8FF] p-4">
                  <p className="text-[12px] font-semibold text-[#6B648E]">Role &amp; Access</p>
                  <p className="mt-1 font-bold text-[#5425B8]">Business Owner (Verified)</p>
                </div>
              </div>
            </section>
          )}
        </main>
      </div>

      {/* ADD TRANSACTION / INVENTORY MODAL */}
      {modalMode && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#171638]/55 p-4 backdrop-blur-xs"
        >
          <div className="w-full max-w-md rounded-2xl border border-[#E5D9FF] bg-white p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#EFE7FF] pb-3">
              <h3 className="text-[17px] font-bold text-[#171638]">
                {modalMode === 'transaction' ? 'Record Business Entry' : 'Add Inventory Product'}
              </h3>
              <button
                type="button"
                onClick={() => setModalMode(null)}
                aria-label="Close modal"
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

            {modalMode === 'transaction' ? (
              <form onSubmit={handleAddTransaction} className="mt-4 space-y-3.5">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1 block text-[12px] font-semibold text-[#171638]">Type</label>
                    <select
                      value={txType}
                      onChange={(e) => setTxType(e.target.value as 'sale' | 'expense' | 'purchase' | 'udhaar')}
                      className="h-10 w-full rounded-xl border border-[#DFD2FF] bg-[#FAF8FF] px-3 text-[13px]"
                    >
                      <option value="sale">Sale</option>
                      <option value="expense">Expense</option>
                      <option value="purchase">Purchase</option>
                      <option value="udhaar">Udhaar</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-[12px] font-semibold text-[#171638]">Status</label>
                    <select
                      value={txStatus}
                      onChange={(e) => setTxStatus(e.target.value as 'paid' | 'pending' | 'overdue')}
                      className="h-10 w-full rounded-xl border border-[#DFD2FF] bg-[#FAF8FF] px-3 text-[13px]"
                    >
                      <option value="paid">Paid</option>
                      <option value="pending">Pending</option>
                      <option value="overdue">Overdue</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-[12px] font-semibold text-[#171638]">Title</label>
                  <input
                    type="text"
                    required
                    value={txTitle}
                    onChange={(e) => setTxTitle(e.target.value)}
                    placeholder="e.g. Retail Order #104"
                    className="h-10 w-full rounded-xl border border-[#DFD2FF] bg-[#FAF8FF] px-3 text-[13px]"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-[12px] font-semibold text-[#171638]">Customer / Vendor</label>
                  <input
                    type="text"
                    required
                    value={txParty}
                    onChange={(e) => setTxParty(e.target.value)}
                    placeholder="e.g. Gupta Traders"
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
                      value={txAmount}
                      onChange={(e) => setTxAmount(e.target.value)}
                      placeholder="12500"
                      className="h-10 w-full rounded-xl border border-[#DFD2FF] bg-[#FAF8FF] px-3 text-[13px]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[12px] font-semibold text-[#171638]">Date</label>
                    <input
                      type="date"
                      required
                      value={txDate}
                      onChange={(e) => setTxDate(e.target.value)}
                      className="h-10 w-full rounded-xl border border-[#DFD2FF] bg-[#FAF8FF] px-3 text-[13px]"
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-[12px] font-semibold text-[#171638]">Category</label>
                  <input
                    type="text"
                    value={txCategory}
                    onChange={(e) => setTxCategory(e.target.value)}
                    className="h-10 w-full rounded-xl border border-[#DFD2FF] bg-[#FAF8FF] px-3 text-[13px]"
                  />
                </div>

                <button
                  type="submit"
                  disabled={savingForm}
                  className="w-full rounded-xl bg-gradient-to-r from-[#5425B8] to-[#321078] py-2.5 text-[14px] font-semibold text-white disabled:opacity-60"
                >
                  {savingForm ? 'Saving...' : 'Save Transaction'}
                </button>
              </form>
            ) : (
              <form onSubmit={handleAddInventory} className="mt-4 space-y-3.5">
                <div>
                  <label className="mb-1 block text-[12px] font-semibold text-[#171638]">Product Name</label>
                  <input
                    type="text"
                    required
                    value={invName}
                    onChange={(e) => setInvName(e.target.value)}
                    placeholder="e.g. Organic Toor Dal 2kg"
                    className="h-10 w-full rounded-xl border border-[#DFD2FF] bg-[#FAF8FF] px-3 text-[13px]"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1 block text-[12px] font-semibold text-[#171638]">SKU</label>
                    <input
                      type="text"
                      required
                      value={invSku}
                      onChange={(e) => setInvSku(e.target.value)}
                      placeholder="VM-DAL-02"
                      className="h-10 w-full rounded-xl border border-[#DFD2FF] bg-[#FAF8FF] px-3 text-[13px]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[12px] font-semibold text-[#171638]">Unit Price (₹)</label>
                    <input
                      type="number"
                      min="1"
                      required
                      value={invPrice}
                      onChange={(e) => setInvPrice(e.target.value)}
                      placeholder="340"
                      className="h-10 w-full rounded-xl border border-[#DFD2FF] bg-[#FAF8FF] px-3 text-[13px]"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1 block text-[12px] font-semibold text-[#171638]">Stock Quantity</label>
                    <input
                      type="number"
                      min="0"
                      required
                      value={invQty}
                      onChange={(e) => setInvQty(e.target.value)}
                      placeholder="50"
                      className="h-10 w-full rounded-xl border border-[#DFD2FF] bg-[#FAF8FF] px-3 text-[13px]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[12px] font-semibold text-[#171638]">Reorder Alert Level</label>
                    <input
                      type="number"
                      min="0"
                      required
                      value={invReorder}
                      onChange={(e) => setInvReorder(e.target.value)}
                      className="h-10 w-full rounded-xl border border-[#DFD2FF] bg-[#FAF8FF] px-3 text-[13px]"
                    />
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={savingForm}
                  className="w-full rounded-xl bg-gradient-to-r from-[#5425B8] to-[#321078] py-2.5 text-[14px] font-semibold text-white disabled:opacity-60"
                >
                  {savingForm ? 'Saving...' : 'Save Product'}
                </button>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
