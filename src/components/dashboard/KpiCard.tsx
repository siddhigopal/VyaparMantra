import type { LucideIcon } from 'lucide-react';
import { TrendingDown, TrendingUp } from 'lucide-react';

export type KpiTone = 'lavender' | 'mint' | 'amber' | 'rose' | 'sky';

interface KpiCardProps {
  title: string;
  value: string;
  changeLabel: string;
  trend: 'up' | 'down' | 'neutral';
  icon: LucideIcon;
  tone: KpiTone;
}

const TONE_MAP: Record<KpiTone, { bg: string; iconBg: string; iconText: string; border: string }> = {
  lavender: {
    bg: 'bg-gradient-to-br from-[#F7F3FF] to-[#EFE7FF]',
    iconBg: 'bg-[#5425B8] text-white',
    iconText: 'text-[#5425B8]',
    border: 'border-[#E5D9FF]',
  },
  mint: {
    bg: 'bg-gradient-to-br from-[#F2FBF7] to-[#E4F7EE]',
    iconBg: 'bg-[#0F8A5F] text-white',
    iconText: 'text-[#0F8A5F]',
    border: 'border-[#CDEEE0]',
  },
  amber: {
    bg: 'bg-gradient-to-br from-[#FFF9EE] to-[#FDF1D6]',
    iconBg: 'bg-[#C98512] text-white',
    iconText: 'text-[#9F680A]',
    border: 'border-[#F7DFAA]',
  },
  rose: {
    bg: 'bg-gradient-to-br from-[#FFF4F6] to-[#FDE7EB]',
    iconBg: 'bg-[#C83254] text-white',
    iconText: 'text-[#A82040]',
    border: 'border-[#FAD0D9]',
  },
  sky: {
    bg: 'bg-gradient-to-br from-[#F3F8FF] to-[#E6F0FF]',
    iconBg: 'bg-[#2B5CE0] text-white',
    iconText: 'text-[#2B5CE0]',
    border: 'border-[#CFE0FF]',
  },
};

export function KpiCard({ title, value, changeLabel, trend, icon: Icon, tone }: KpiCardProps) {
  const styles = TONE_MAP[tone];

  return (
    <div
      className={`rounded-2xl border ${styles.border} ${styles.bg} p-4 sm:p-5 shadow-[0_8px_24px_-14px_rgba(50,16,120,0.14)] transition-transform duration-150 hover:-translate-y-0.5`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[12.5px] font-semibold text-[#534D73] truncate">{title}</p>
          <p className="mt-2 text-[21px] sm:text-[23px] font-bold tracking-tight text-[#171638] tabular-nums truncate">
            {value}
          </p>
        </div>
        <span
          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl shadow-xs ${styles.iconBg}`}
        >
          <Icon className="h-5 w-5" aria-hidden="true" />
        </span>
      </div>

      <div className="mt-3 flex items-center gap-1.5 text-[12px] font-semibold">
        {trend === 'up' && (
          <TrendingUp className="h-3.5 w-3.5 shrink-0 text-[#0F8A5F]" aria-hidden="true" />
        )}
        {trend === 'down' && (
          <TrendingDown className="h-3.5 w-3.5 shrink-0 text-[#C83254]" aria-hidden="true" />
        )}
        <span
          className={
            trend === 'up'
              ? 'text-[#0F8A5F]'
              : trend === 'down'
                ? 'text-[#B42344]'
                : 'text-[#5B557E]'
          }
        >
          {changeLabel}
        </span>
      </div>
    </div>
  );
}
