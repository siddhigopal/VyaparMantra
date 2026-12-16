interface VyaparMantraLogoProps {
  compact?: boolean;
}

export function VyaparMantraLogo({ compact = false }: VyaparMantraLogoProps) {
  return (
    <div className="flex items-center gap-3.5 select-none">
      {/* V-shaped upward growth arrow mark */}
      <div className="relative flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-[#5425B8] to-[#321078] shadow-[0_8px_20px_-6px_rgba(84,37,184,0.55)]">
        <svg
          viewBox="0 0 40 40"
          className="h-8 w-8"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          aria-hidden="true"
        >
          {/* Left descending arm of V */}
          <path
            d="M8.5 12.5L17.2 28.5C17.8 29.6 19.3 29.6 20 28.6"
            stroke="#FFFFFF"
            strokeWidth="3.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          {/* Right upward growth arrow arm of V */}
          <path
            d="M19.2 28.5L30.5 10.5"
            stroke="#E9AD36"
            strokeWidth="3.8"
            strokeLinecap="round"
          />
          {/* Arrowhead pointing up-right */}
          <path
            d="M23.8 10.5H31.2V17.9"
            stroke="#E9AD36"
            strokeWidth="3.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          {/* Subtle inner accent bar */}
          <circle cx="19" cy="28.6" r="1.8" fill="#FFFFFF" />
        </svg>
      </div>

      <div className="min-w-0">
        <div className="flex items-baseline tracking-tight">
          <span className="text-[22px] sm:text-[25px] font-bold text-[#171638] leading-none">
            Vyapar
          </span>
          <span className="text-[22px] sm:text-[25px] font-bold text-[#5425B8] leading-none">
            Mantra
          </span>
        </div>
        {!compact && (
          <p className="mt-1 text-[12px] sm:text-[13px] font-medium text-[#524E72] tracking-wide">
            Smart Business. Smarter Decisions.
          </p>
        )}
      </div>
    </div>
  );
}
