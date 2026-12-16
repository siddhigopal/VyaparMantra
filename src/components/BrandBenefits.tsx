import { BarChart3, Calculator, ReceiptText, ShieldCheck } from 'lucide-react';

const BENEFITS = [
  {
    id: 'billing',
    label: 'Smart Billing & Inventory',
    icon: ReceiptText,
  },
  {
    id: 'accounting',
    label: 'Easy Accounting',
    icon: Calculator,
  },
  {
    id: 'insights',
    label: 'Powerful Business Insights',
    icon: BarChart3,
  },
  {
    id: 'secure',
    label: 'Secure & Reliable',
    icon: ShieldCheck,
  },
] as const;

export function BrandBenefits() {
  return (
    <ul className="space-y-3.5" aria-label="VyaparMantra Key Benefits">
      {BENEFITS.map((item) => {
        const Icon = item.icon;
        return (
          <li key={item.id} className="flex items-center gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#5425B8] to-[#321078] text-white shadow-sm ring-4 ring-[#E9DEFF]/80">
              <Icon className="h-4 w-4" strokeWidth={2.2} aria-hidden="true" />
            </span>
            <span className="text-[14px] sm:text-[15px] font-semibold text-[#171638] leading-snug">
              {item.label}
            </span>
          </li>
        );
      })}
    </ul>
  );
}
