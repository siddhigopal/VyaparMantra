import { useState } from 'react';
import { Bell, Menu, Search, Sparkles } from 'lucide-react';
import type { PublicUser } from '../../types/auth';
import type { DashboardNotification, DateRangeFilter } from '../../types/dashboard';
import { NotificationPanel } from './NotificationPanel';
import { ProfileMenu } from './ProfileMenu';

interface DashboardHeaderProps {
  user: PublicUser;
  title: string;
  subtitle: string;
  onOpenMobileNav: () => void;
  notifications: DashboardNotification[];
  onMarkAllRead: () => void;
  onOpenSettings: () => void;
  onLogout: () => void;
  isDemoMode: boolean;
  onToggleDemoMode: () => void;
  dateRange?: DateRangeFilter;
  onDateRangeChange?: (range: DateRangeFilter) => void;
  searchQuery?: string;
  onSearchChange?: (value: string) => void;
  searchPlaceholder?: string;
}

export function DashboardHeader({
  user,
  title,
  subtitle,
  onOpenMobileNav,
  notifications,
  onMarkAllRead,
  onOpenSettings,
  onLogout,
  isDemoMode,
  onToggleDemoMode,
  dateRange,
  onDateRangeChange,
  searchQuery,
  onSearchChange,
  searchPlaceholder = 'Search...',
}: DashboardHeaderProps) {
  const [notifOpen, setNotifOpen] = useState(false);
  const unreadCount = notifications.filter((n) => !n.read).length;

  return (
    <header className="sticky top-0 z-30 border-b border-[#E7DCFF] bg-white/95 backdrop-blur-md px-4 py-3.5 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        {/* Left: Hamburger + Greeting */}
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onOpenMobileNav}
            aria-label="Open navigation menu"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[#E5D9FF] bg-[#FAF8FF] text-[#171638] hover:bg-[#EFE7FF] lg:hidden"
          >
            <Menu className="h-5 w-5" aria-hidden="true" />
          </button>

          <div className="min-w-0">
            <h1 className="text-[18px] sm:text-[22px] font-bold tracking-tight text-[#171638] truncate">
              {title}
            </h1>
            <p className="text-[12.5px] sm:text-[13px] font-medium text-[#5D577E] truncate">
              {subtitle}
            </p>
          </div>
        </div>

        {/* Right Controls */}
        <div className="flex flex-wrap items-center gap-2 sm:gap-3">
          {/* Optional Search Input (Accountant & Admin) */}
          {typeof searchQuery === 'string' && onSearchChange && (
            <div className="relative w-full sm:w-56 md:w-64 order-last sm:order-none">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#7A739D]"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => onSearchChange(e.target.value)}
                placeholder={searchPlaceholder}
                className="h-10 w-full rounded-xl border border-[#E2D9F8] bg-[#FAF8FF] pl-9 pr-3 text-[13px] text-[#171638] placeholder:text-[#8E87AF] focus:border-[#5425B8] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#5425B8]/20"
              />
            </div>
          )}

          {/* Optional Date Range Selector (Owner) */}
          {dateRange && onDateRangeChange && (
            <div
              role="group"
              aria-label="Date range selector"
              className="hidden sm:flex items-center gap-1 rounded-xl border border-[#E5D9FF] bg-[#F7F3FF] p-1"
            >
              {(['7D', '30D', '3M', '1Y'] as DateRangeFilter[]).map((range) => (
                <button
                  key={range}
                  type="button"
                  onClick={() => onDateRangeChange(range)}
                  className={`rounded-lg px-2.5 py-1 text-[12px] font-semibold transition-colors whitespace-nowrap ${
                    dateRange === range
                      ? 'bg-[#5425B8] text-white shadow-xs'
                      : 'text-[#534D73] hover:bg-white hover:text-[#171638]'
                  }`}
                >
                  {range}
                </button>
              ))}
            </div>
          )}

          {/* Explicit Demo Mode / Live Records Switch */}
          <button
            type="button"
            onClick={onToggleDemoMode}
            className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border px-3 py-1.5 text-[12px] font-semibold transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5425B8] ${
              isDemoMode
                ? 'border-[#E9AD36] bg-[#FFF8E6] text-[#8B5D09]'
                : 'border-[#E2D9F8] bg-[#FAF8FF] text-[#5425B8] hover:bg-[#EFE7FF]'
            }`}
          >
            <Sparkles className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{isDemoMode ? 'Demo Mode: On' : 'Demo Mode: Off'}</span>
          </button>

          {/* Notifications */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setNotifOpen((prev) => !prev)}
              aria-label="Notifications"
              aria-expanded={notifOpen}
              className="relative flex h-10 w-10 items-center justify-center rounded-xl border border-[#E5D9FF] bg-[#FAF8FF] text-[#171638] transition-colors hover:bg-[#EFE7FF] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5425B8]"
            >
              <Bell className="h-4.5 w-4.5" aria-hidden="true" />
              {unreadCount > 0 && (
                <span className="absolute -right-1 -top-1 flex h-4.5 min-w-[18px] items-center justify-center rounded-full bg-[#C83254] px-1 text-[10px] font-bold text-white tabular-nums">
                  {unreadCount}
                </span>
              )}
            </button>

            <NotificationPanel
              open={notifOpen}
              onClose={() => setNotifOpen(false)}
              notifications={notifications}
              onMarkAllRead={onMarkAllRead}
            />
          </div>

          {/* Profile Menu */}
          <ProfileMenu user={user} onOpenSettings={onOpenSettings} onLogout={onLogout} />
        </div>
      </div>

      {/* Mobile Date Range Strip (only for Owner when <sm) */}
      {dateRange && onDateRangeChange && (
        <div className="mt-2.5 flex sm:hidden items-center justify-between gap-2">
          <span className="text-[11.5px] font-semibold text-[#5D577E]">Period:</span>
          <div className="flex items-center gap-1 rounded-xl border border-[#E5D9FF] bg-[#F7F3FF] p-1">
            {(['7D', '30D', '3M', '1Y'] as DateRangeFilter[]).map((range) => (
              <button
                key={range}
                type="button"
                onClick={() => onDateRangeChange(range)}
                className={`rounded-lg px-2.5 py-1 text-[11.5px] font-semibold transition-colors whitespace-nowrap ${
                  dateRange === range ? 'bg-[#5425B8] text-white' : 'text-[#534D73]'
                }`}
              >
                {range}
              </button>
            ))}
          </div>
        </div>
      )}
    </header>
  );
}
