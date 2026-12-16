import { useEffect, useRef } from 'react';
import { AlertTriangle, Bell, CheckCheck, Info } from 'lucide-react';
import type { DashboardNotification } from '../../types/dashboard';

interface NotificationPanelProps {
  open: boolean;
  onClose: () => void;
  notifications: DashboardNotification[];
  onMarkAllRead: () => void;
}

export function NotificationPanel({
  open,
  onClose,
  notifications,
  onMarkAllRead,
}: NotificationPanelProps) {
  const panelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      ref={panelRef}
      role="region"
      aria-label="Notifications"
      className="absolute right-0 top-full z-40 mt-2 w-[310px] sm:w-[350px] max-w-[calc(100vw-2rem)] rounded-2xl border border-[#E5D9FF] bg-white p-4 shadow-[0_20px_50px_-14px_rgba(23,22,56,0.22)]"
    >
      <div className="flex items-center justify-between gap-2 border-b border-[#EFE8FF] pb-3">
        <div className="flex items-center gap-2">
          <Bell className="h-4 w-4 text-[#5425B8]" aria-hidden="true" />
          <h3 className="text-[14px] font-bold text-[#171638]">Notifications</h3>
        </div>
        {notifications.some((n) => !n.read) && (
          <button
            type="button"
            onClick={onMarkAllRead}
            className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[12px] font-semibold text-[#5425B8] hover:bg-[#F7F3FF]"
          >
            <CheckCheck className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Mark read</span>
          </button>
        )}
      </div>

      <div className="mt-3 max-h-[300px] space-y-2.5 overflow-y-auto pr-0.5">
        {notifications.length === 0 ? (
          <p className="py-6 text-center text-[13px] text-[#6B648E]">
            All clear — no new alerts right now.
          </p>
        ) : (
          notifications.map((item) => (
            <div
              key={item.id}
              className={`flex items-start gap-2.5 rounded-xl border p-3 text-left ${
                item.read ? 'border-[#F1EBFF] bg-[#FCFAFF]' : 'border-[#DECFFF] bg-[#F7F3FF]'
              }`}
            >
              {item.severity === 'critical' || item.severity === 'warning' ? (
                <AlertTriangle
                  className={`mt-0.5 h-4 w-4 shrink-0 ${
                    item.severity === 'critical' ? 'text-[#C83254]' : 'text-[#C98512]'
                  }`}
                  aria-hidden="true"
                />
              ) : (
                <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#5425B8]" aria-hidden="true" />
              )}
              <div className="min-w-0 flex-1">
                <p className="text-[13px] font-semibold text-[#171638] leading-snug">{item.title}</p>
                <p className="mt-0.5 text-[12px] text-[#5B557E] leading-relaxed">{item.detail}</p>
                <p className="mt-1 text-[11px] font-medium text-[#857EA6]">{item.timeLabel}</p>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
