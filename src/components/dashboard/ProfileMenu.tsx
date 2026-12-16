import { useEffect, useRef, useState } from 'react';
import { ChevronDown, LogOut, Settings, User as UserIcon } from 'lucide-react';
import type { PublicUser } from '../../types/auth';

interface ProfileMenuProps {
  user: PublicUser;
  onOpenSettings: () => void;
  onLogout: () => void;
}

export function ProfileMenu({ user, onOpenSettings, onLogout }: ProfileMenuProps) {
  const [open, setOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [open]);

  const initials = user.fullName
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join('') || 'VM';

  const roleText =
    user.role === 'owner' ? 'Business Owner' : user.role === 'accountant' ? 'Accountant' : 'Admin';

  return (
    <div ref={menuRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-haspopup="menu"
        className="flex min-h-[42px] items-center gap-2.5 rounded-xl border border-[#E5D9FF] bg-white px-2.5 py-1.5 text-left transition-colors hover:bg-[#F7F3FF] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5425B8]"
      >
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-[#5425B8] to-[#321078] text-[12px] font-bold text-white">
          {initials}
        </span>
        <span className="hidden sm:block max-w-[130px] truncate">
          <span className="block text-[13px] font-bold text-[#171638] leading-tight truncate">
            {user.fullName}
          </span>
          <span className="block text-[11px] font-medium text-[#6B648E] leading-tight truncate">
            {roleText}
          </span>
        </span>
        <ChevronDown className="h-4 w-4 text-[#6B648E] shrink-0" aria-hidden="true" />
      </button>

      {open && (
        <div
          role="menu"
          className="absolute right-0 top-full z-40 mt-2 w-60 rounded-2xl border border-[#E5D9FF] bg-white p-2 shadow-[0_20px_50px_-14px_rgba(23,22,56,0.22)]"
        >
          <div className="border-b border-[#EFE8FF] px-3 py-2.5">
            <p className="text-[13.5px] font-bold text-[#171638] truncate">{user.fullName}</p>
            <p className="text-[12px] text-[#5B557E] truncate">{user.businessName}</p>
            <p className="mt-0.5 text-[11px] font-medium text-[#857EA6] truncate">{user.identifier}</p>
          </div>

          <div className="mt-1 space-y-1">
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                onOpenSettings();
              }}
              className="flex min-h-[40px] w-full items-center gap-2.5 rounded-xl px-3 py-2 text-[13px] font-medium text-[#171638] hover:bg-[#F7F3FF]"
            >
              <Settings className="h-4 w-4 text-[#5425B8]" aria-hidden="true" />
              <span>Workspace Settings</span>
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                onOpenSettings();
              }}
              className="flex min-h-[40px] w-full items-center gap-2.5 rounded-xl px-3 py-2 text-[13px] font-medium text-[#171638] hover:bg-[#F7F3FF]"
            >
              <UserIcon className="h-4 w-4 text-[#5425B8]" aria-hidden="true" />
              <span>Role: {roleText}</span>
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                onLogout();
              }}
              className="flex min-h-[40px] w-full items-center gap-2.5 rounded-xl px-3 py-2 text-[13px] font-semibold text-[#C83254] hover:bg-red-50"
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
              <span>Logout</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
