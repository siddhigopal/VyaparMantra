export function RetailShopIllustration() {
  return (
    <div className="relative w-full max-w-[430px] mx-auto select-none">
      <svg
        viewBox="0 0 460 340"
        className="w-full h-auto drop-shadow-[0_14px_28px_rgba(50,16,120,0.08)]"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        role="img"
        aria-label="Modern Indian retail shop with VyaparMantra signboard, striped purple and white awning, plants, business growth bar chart, upward arrow, invoice clipboard, and calculator"
      >
        <defs>
          <linearGradient id="vmBackdrop" x1="60" y1="30" x2="400" y2="310" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.92" />
            <stop offset="100%" stopColor="#E9DEFF" stopOpacity="0.7" />
          </linearGradient>
          <linearGradient id="vmPurpleGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#6A3CE0" />
            <stop offset="100%" stopColor="#321078" />
          </linearGradient>
          <linearGradient id="vmBarLight" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#B89BFF" />
            <stop offset="100%" stopColor="#7C53DF" />
          </linearGradient>
          <linearGradient id="vmBarGold" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#F5C451" />
            <stop offset="100%" stopColor="#E9AD36" />
          </linearGradient>
          <linearGradient id="vmArrowGrad" x1="190" y1="155" x2="405" y2="32" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#5425B8" />
            <stop offset="100%" stopColor="#E9AD36" />
          </linearGradient>
          <linearGradient id="vmGlass" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#F7F3FF" />
            <stop offset="100%" stopColor="#DED0FF" />
          </linearGradient>
          <filter id="vmSoftShadow" x="-10%" y="-10%" width="120%" height="125%">
            <feDropShadow dx="0" dy="6" stdDeviation="6" floodColor="#321078" floodOpacity="0.14" />
          </filter>
        </defs>

        {/* Soft organic lavender arch backdrop */}
        <ellipse cx="236" cy="296" rx="196" ry="18" fill="#D8C6FF" fillOpacity="0.48" />
        <path
          d="M54 282C46 196 92 78 198 54C295 32 396 86 410 182C421 255 376 286 300 288H96C68 288 57 286 54 282Z"
          fill="url(#vmBackdrop)"
        />

        {/* Business Growth Bar Chart (top-right behind shop) */}
        <g>
          {/* Subtle chart grid lines */}
          <line x1="252" y1="145" x2="412" y2="145" stroke="#D2BFFF" strokeWidth="1.2" strokeDasharray="4 4" />
          <line x1="252" y1="110" x2="412" y2="110" stroke="#D2BFFF" strokeWidth="1.2" strokeDasharray="4 4" />
          <line x1="252" y1="75" x2="412" y2="75" stroke="#D2BFFF" strokeWidth="1.2" strokeDasharray="4 4" />

          {/* Bars */}
          <rect x="278" y="138" width="22" height="52" rx="5" fill="#D8C5FF" />
          <rect x="309" y="114" width="22" height="76" rx="5" fill="url(#vmBarLight)" />
          <rect x="340" y="88" width="22" height="102" rx="5" fill="url(#vmPurpleGrad)" />
          <rect x="371" y="56" width="24" height="134" rx="5" fill="url(#vmBarGold)" />
        </g>

        {/* Upward Trending Arrow */}
        <g>
          <path
            d="M250 156L300 124L336 106L396 42"
            stroke="url(#vmArrowGrad)"
            strokeWidth="5.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M376 41H399V64"
            stroke="#E9AD36"
            strokeWidth="5.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <circle cx="300" cy="124" r="4.5" fill="#FFFFFF" stroke="#5425B8" strokeWidth="2.5" />
          <circle cx="336" cy="106" r="4.5" fill="#FFFFFF" stroke="#5425B8" strokeWidth="2.5" />
        </g>

        {/* MODERN INDIAN RETAIL SHOP */}
        <g filter="url(#vmSoftShadow)">
          {/* Main Building Body */}
          <rect x="94" y="112" width="228" height="174" rx="10" fill="#FFFFFF" stroke="#D9C8FF" strokeWidth="2" />

          {/* Upper Facade Parapet */}
          <rect x="88" y="96" width="240" height="36" rx="8" fill="#321078" />
          {/* Gold architectural trim */}
          <rect x="92" y="99" width="232" height="30" rx="6" stroke="#E9AD36" strokeOpacity="0.65" strokeWidth="1.5" />

          {/* VyaparMantra Signboard */}
          <g transform="translate(122, 102)">
            {/* Mini V-arrow badge on signboard */}
            <rect x="0" y="3" width="18" height="18" rx="4" fill="#5425B8" />
            <path d="M4.5 8L8.8 16L14 7" stroke="#FFFFFF" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
            <path d="M11.2 7H14.5V10.3" stroke="#E9AD36" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
            <text
              x="24"
              y="16.5"
              fill="#FFFFFF"
              fontSize="13.5"
              fontWeight="700"
              fontFamily="Plus Jakarta Sans, sans-serif"
              letterSpacing="0.2"
            >
              VyaparMantra
            </text>
          </g>

          {/* Awning Shadow */}
          <rect x="94" y="166" width="228" height="8" fill="#321078" fillOpacity="0.12" />

          {/* Purple & White Striped Shop Awning */}
          <g>
            {/* Sloped trapezoid awning base */}
            <path d="M90 132H326L336 164H80L90 132Z" fill="#FFFFFF" />
            {/* Alternating Purple Stripes */}
            <path d="M90 132H118L111 164H80L90 132Z" fill="#5425B8" />
            <path d="M146 132H174L170 164H141L146 132Z" fill="#5425B8" />
            <path d="M202 132H230L230 164H202L202 132Z" fill="#5425B8" />
            <path d="M258 132H286L291 164H262L258 132Z" fill="#5425B8" />
            <path d="M314 132H326L336 164H320L314 132Z" fill="#5425B8" />

            {/* Scalloped Valance Bottom */}
            <path d="M80 164C80 172 95 172 95 164Z" fill="#321078" />
            <path d="M95 164C95 172 111 172 111 164Z" fill="#321078" />
            <path d="M111 164C111 172 126 172 126 164Z" fill="#EDE5FF" />
            <path d="M126 164C126 172 141 172 141 164Z" fill="#EDE5FF" />
            <path d="M141 164C141 172 156 172 156 164Z" fill="#321078" />
            <path d="M156 164C156 172 170 172 170 164Z" fill="#321078" />
            <path d="M170 164C170 172 186 172 186 164Z" fill="#EDE5FF" />
            <path d="M186 164C186 172 202 172 202 164Z" fill="#EDE5FF" />
            <path d="M202 164C202 172 216 172 216 164Z" fill="#321078" />
            <path d="M216 164C216 172 230 172 230 164Z" fill="#321078" />
            <path d="M230 164C230 172 246 172 246 164Z" fill="#EDE5FF" />
            <path d="M246 164C246 172 262 172 262 164Z" fill="#EDE5FF" />
            <path d="M262 164C262 172 277 172 277 164Z" fill="#321078" />
            <path d="M277 164C277 172 291 172 291 164Z" fill="#321078" />
            <path d="M291 164C291 172 306 172 306 164Z" fill="#EDE5FF" />
            <path d="M306 164C306 172 320 172 320 164Z" fill="#EDE5FF" />
            <path d="M320 164C320 172 336 172 336 164Z" fill="#321078" />
          </g>

          {/* Left Glass Display Window */}
          <rect x="108" y="182" width="66" height="72" rx="6" fill="url(#vmGlass)" stroke="#5425B8" strokeWidth="2" />
          {/* Storefront window shelves & merchandise */}
          <line x1="112" y1="208" x2="170" y2="208" stroke="#9B7BE8" strokeWidth="2" />
          <line x1="112" y1="232" x2="170" y2="232" stroke="#9B7BE8" strokeWidth="2" />
          <rect x="118" y="193" width="14" height="14" rx="2.5" fill="#E9AD36" />
          <rect x="136" y="196" width="12" height="11" rx="2" fill="#5425B8" />
          <rect x="152" y="191" width="13" height="16" rx="2.5" fill="#7D56DF" />
          <rect x="120" y="217" width="18" height="14" rx="2.5" fill="#5425B8" />
          <rect x="143" y="219" width="20" height="12" rx="2.5" fill="#E9AD36" />
          {/* Window diagonal glare */}
          <path d="M115 246L142 188" stroke="#FFFFFF" strokeOpacity="0.6" strokeWidth="4" strokeLinecap="round" />

          {/* Center Double Glass Entrance Door */}
          <rect x="184" y="182" width="52" height="100" rx="5" fill="#321078" />
          <rect x="189" y="188" width="20" height="66" rx="3" fill="url(#vmGlass)" />
          <rect x="211" y="188" width="20" height="66" rx="3" fill="url(#vmGlass)" />
          {/* Brass/Gold Door Handles */}
          <rect x="204" y="216" width="2.5" height="12" rx="1.2" fill="#E9AD36" />
          <rect x="213.5" y="216" width="2.5" height="12" rx="1.2" fill="#E9AD36" />
          {/* Warm "OPEN" sign in glass door */}
          <rect x="193" y="196" width="34" height="12" rx="3" fill="#5425B8" />
          <text x="210" y="204.5" textAnchor="middle" fill="#FFFFFF" fontSize="6.5" fontWeight="700" fontFamily="Plus Jakarta Sans, sans-serif">
            OPEN
          </text>

          {/* Right Glass Display Window */}
          <rect x="246" y="182" width="62" height="72" rx="6" fill="url(#vmGlass)" stroke="#5425B8" strokeWidth="2" />
          <line x1="250" y1="210" x2="304" y2="210" stroke="#9B7BE8" strokeWidth="2" />
          <line x1="250" y1="234" x2="304" y2="234" stroke="#9B7BE8" strokeWidth="2" />
          {/* Retail jars / boxes */}
          <rect x="255" y="194" width="12" height="15" rx="3" fill="#5425B8" />
          <rect x="271" y="197" width="14" height="12" rx="2.5" fill="#E9AD36" />
          <rect x="289" y="193" width="10" height="16" rx="2.5" fill="#7D56DF" />
          <rect x="256" y="219" width="16" height="14" rx="2.5" fill="#E9AD36" />
          <rect x="276" y="220" width="22" height="13" rx="2.5" fill="#5425B8" />

          {/* Shop Base Plinth & Entrance Steps */}
          <rect x="88" y="280" width="240" height="10" rx="4" fill="#321078" />
          <rect x="176" y="286" width="68" height="7" rx="3" fill="#E9AD36" />
        </g>

        {/* POTTED PLANTS BESIDE THE SHOP */}
        {/* Left Potted Plant */}
        <g>
          <path d="M58 256C44 242 44 224 58 220C64 218 68 232 66 256Z" fill="#2A9D8F" />
          <path d="M68 256C66 232 74 210 84 216C92 221 86 244 76 256Z" fill="#38B2A3" />
          <path d="M63 256C56 236 62 208 71 208C79 208 78 236 71 256Z" fill="#1F7A6E" />
          {/* Planter */}
          <path d="M52 254H86L81 288H57L52 254Z" fill="#E9AD36" />
          <rect x="50" y="250" width="38" height="6" rx="3" fill="#D2921E" />
        </g>

        {/* Right Potted Plant */}
        <g>
          <path d="M332 256C320 242 322 222 334 222C340 222 341 236 338 256Z" fill="#2A9D8F" />
          <path d="M342 256C342 232 352 214 360 222C366 228 358 246 348 256Z" fill="#38B2A3" />
          <path d="M337 256C333 236 338 212 346 212C353 212 351 238 344 256Z" fill="#1F7A6E" />
          {/* Planter */}
          <path d="M326 254H358L353 288H331L326 254Z" fill="#5425B8" />
          <rect x="324" y="250" width="36" height="6" rx="3" fill="#321078" />
        </g>

        {/* INVOICE CLIPBOARD (Right Foreground) */}
        <g transform="translate(346, 174) rotate(5)" filter="url(#vmSoftShadow)">
          <rect x="0" y="8" width="84" height="106" rx="10" fill="#FFFFFF" stroke="#D9C8FF" strokeWidth="2" />
          {/* Clipboard metal clip */}
          <rect x="24" y="0" width="36" height="14" rx="4" fill="#5425B8" />
          <circle cx="42" cy="7" r="2.2" fill="#E9AD36" />
          {/* Invoice Header */}
          <rect x="12" y="24" width="36" height="6" rx="3" fill="#321078" />
          <circle cx="64" cy="27" r="8" fill="#E9DEFF" />
          <text x="64" y="30.5" textAnchor="middle" fill="#5425B8" fontSize="9.5" fontWeight="700" fontFamily="Plus Jakarta Sans, sans-serif">
            ₹
          </text>
          {/* Invoice Line Items */}
          <rect x="12" y="42" width="44" height="5" rx="2.5" fill="#C9B3FA" />
          <rect x="60" y="42" width="12" height="5" rx="2.5" fill="#5425B8" />
          <rect x="12" y="55" width="38" height="5" rx="2.5" fill="#DFD1FF" />
          <rect x="56" y="55" width="16" height="5" rx="2.5" fill="#5425B8" />
          <rect x="12" y="68" width="42" height="5" rx="2.5" fill="#DFD1FF" />
          <rect x="58" y="68" width="14" height="5" rx="2.5" fill="#5425B8" />
          <line x1="12" y1="82" x2="72" y2="82" stroke="#E9DEFF" strokeWidth="1.5" />
          {/* Paid badge / total */}
          <rect x="12" y="90" width="32" height="7" rx="3.5" fill="#171638" />
          <circle cx="64" cy="94" r="9" fill="#E9AD36" />
          <path d="M60 94L63 97L68.5 91" stroke="#FFFFFF" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
        </g>

        {/* CALCULATOR (Lower Left Foreground) */}
        <g transform="translate(36, 208) rotate(-6)" filter="url(#vmSoftShadow)">
          <rect x="0" y="0" width="66" height="86" rx="10" fill="#171638" />
          {/* Screen */}
          <rect x="7" y="8" width="52" height="20" rx="4" fill="#E9DEFF" />
          <text
            x="54"
            y="21.5"
            textAnchor="end"
            fill="#321078"
            fontSize="10"
            fontWeight="700"
            fontFamily="Plus Jakarta Sans, sans-serif"
          >
            ₹ 8,450
          </text>
          {/* Keypad Grid */}
          <rect x="8" y="35" width="14" height="10" rx="2.5" fill="#5425B8" />
          <rect x="26" y="35" width="14" height="10" rx="2.5" fill="#5425B8" />
          <rect x="44" y="35" width="14" height="10" rx="2.5" fill="#7D56DF" />

          <rect x="8" y="49" width="14" height="10" rx="2.5" fill="#3B386B" />
          <rect x="26" y="49" width="14" height="10" rx="2.5" fill="#3B386B" />
          <rect x="44" y="49" width="14" height="10" rx="2.5" fill="#7D56DF" />

          <rect x="8" y="63" width="14" height="10" rx="2.5" fill="#3B386B" />
          <rect x="26" y="63" width="14" height="10" rx="2.5" fill="#3B386B" />
          <rect x="44" y="63" width="14" height="10" rx="2.5" fill="#E9AD36" />
        </g>

        {/* Subtle Gold Rupee Coin Accent */}
        <g transform="translate(232, 48)">
          <circle cx="14" cy="14" r="14" fill="#E9AD36" />
          <circle cx="14" cy="14" r="10.5" stroke="#FFF4D4" strokeWidth="1.5" />
          <text
            x="14"
            y="18.5"
            textAnchor="middle"
            fill="#FFFFFF"
            fontSize="13"
            fontWeight="700"
            fontFamily="Plus Jakarta Sans, sans-serif"
          >
            ₹
          </text>
        </g>
      </svg>
    </div>
  );
}
