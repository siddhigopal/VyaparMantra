import type { LucideIcon } from 'lucide-react';
import { LogOut, X } from 'lucide-react';

export interface SidebarNavItem<T extends string> {
  id: T;
  label: string;
  icon: LucideIcon;
  badgeCount?: number;
}

interface DashboardSidebarProps<T extends string> {
  items: SidebarNavItem<T>[];
  activeId: T;
  onSelect: (id: T) => void;
  onLogout: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  roleLabel: string;
}

export function DashboardSidebar<T extends string>({
  items,
  activeId,
  onSelect,
  onLogout,
  mobileOpen,
  onCloseMobile,
  roleLabel,
}: DashboardSidebarProps<T>) {
  const sidebarBody = (
    <div className="flex h-full flex-col justify-between bg-gradient-to-b from-[#171638] via-[#1D184A] to-[#2C126B] text-white">
      <div>
        {/* Brand Header */}
        <div className="flex items-center justify-between gap-3 border-b border-white/10 px-5 py-5">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#6E3FF2] to-[#5425B8] shadow-[0_6px_16px_-4px_rgba(110,63,242,0.6)]">
              <svg viewBox="0 0 40 40" className="h-6 w-6" fill="none" aria-hidden="true">
                <path
                  d="M8.5 12.5L17.2 28.5C17.8 29.6 19.3 29.6 20 28.6"
                  stroke="#FFFFFF"
                  strokeWidth="3.6"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <path d="M19.2 28.5L30.5 10.5" stroke="#E9AD36" strokeWidth="3.8" strokeLinecap="round" />
                <path
                  d="M23.8 10.5H31.2V17.9"
                  stroke="#E9AD36"
                  strokeWidth="3.4"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </div>
            <div className="min-w-0">
              <div className="text-[17px] font-bold tracking-tight leading-tight truncate">
                <span className="text-white">Vyapar</span>
                <span className="text-[#C8B2FF]">Mantra</span>
              </div>
              <p className="text-[11px] font-medium text-[#B8AFDC] truncate">
                Smart Business. Smarter Decisions.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Close navigation menu"
            className="flex h-10 w-10 items-center justify-center rounded-xl text-white/80 hover:bg-white/10 hover:text-white lg:hidden"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {/* Workspace Role Label */}
        <div className="px-5 pt-4 pb-2">
          <p className="text-[11px] font-semibold tracking-wider text-[#A99FD6]/85 uppercase">
            {roleLabel} Workspace
          </p>
        </div>

        {/* Navigation Links */}
        <nav aria-label="Sidebar Navigation" className="space-y-1 px-3 pb-4">
          {items.map((item) => {
            const Icon = item.icon;
            const isActive = activeId === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onSelect(item.id);
                  onCloseMobile();
                }}
                className={`flex min-h-[42px] w-full items-center justify-between gap-3 rounded-xl px-3.5 py-2 text-[13.5px] font-medium transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E9AD36] ${
                  isActive
                    ? 'bg-gradient-to-r from-[#6D3CEB] to-[#5425B8] text-white shadow-[0_8px_20px_-6px_rgba(109,60,235,0.65)]'
                    : 'text-[#D4CCF3] hover:bg-white/8 hover:text-white'
                }`}
              >
                <span className="flex items-center gap-3 min-w-0">
                  <Icon className="h-4.5 w-4.5 shrink-0" aria-hidden="true" />
                  <span className="truncate whitespace-nowrap">{item.label}</span>
                </span>
                {typeof item.badgeCount === 'number' && item.badgeCount > 0 && (
                  <span className="shrink-0 rounded-md bg-[#E9AD36] px-1.5 py-0.5 text-[11px] font-bold text-[#171638] tabular-nums">
                    {item.badgeCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>

      {/* Bottom Logout Button */}
      <div className="border-t border-white/10 p-3">
        <button
          type="button"
          onClick={onLogout}
          className="flex min-h-[44px] w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-[13.5px] font-semibold text-[#F6B8B8] transition-colors hover:bg-red-500/15 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E9AD36]"
        >
          <LogOut className="h-4.5 w-4.5 shrink-0" aria-hidden="true" />
          <span>Logout</span>
        </button>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop Fixed Sidebar */}
      <aside className="hidden lg:block lg:w-[258px] lg:shrink-0">
        <div className="sticky top-0 h-screen overflow-y-auto shadow-[4px_0_24px_-12px_rgba(23,22,56,0.3)]">
          {sidebarBody}
        </div>
      </aside>

      {/* Tablet / Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden" role="dialog" aria-modal="true" aria-label="Navigation Menu">
          <div
            className="fixed inset-0 bg-[#171638]/55 backdrop-blur-xs"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-10 h-full w-[276px] max-w-[85vw] overflow-y-auto shadow-2xl">
            {sidebarBody}
          </aside>
        </div>
      )}
    </>
  );
}
