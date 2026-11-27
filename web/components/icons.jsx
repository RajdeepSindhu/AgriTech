// Small line icons for the home-page tool rows (decorative; the row title carries the meaning).
const common = {
  width: 30,
  height: 30,
  viewBox: "0 0 30 30",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.8,
  "aria-hidden": true,
};

export const DashboardIcon = () => (
  <svg {...common}>
    <rect x="4" y="4" width="9" height="9" />
    <rect x="17" y="4" width="9" height="13" />
    <rect x="4" y="17" width="9" height="9" />
    <rect x="17" y="21" width="9" height="5" />
  </svg>
);
export const ForecastIcon = () => (
  <svg {...common}>
    <path d="M4 22l6-6 5 3 5-7" />
    <path d="M20 12l6-4" strokeDasharray="2.5 2.5" />
    <path d="M4 26h22" />
  </svg>
);
export const SproutIcon = () => (
  <svg {...common}>
    <path d="M15 27V13" />
    <path d="M15 16c0-5-4-8-10-8 0 5 4 8 10 8Z" />
    <path d="M15 13c0-4 3-7 9-7 0 4-3 7-9 7Z" />
    <path d="M8 27h14" />
  </svg>
);
export const AskIcon = () => (
  <svg {...common}>
    <path d="M5 6h20v14H13l-6 5v-5H5Z" />
    <path d="M12.5 11a2.5 2.5 0 1 1 3.5 2.3c-.7.3-1 .9-1 1.7" />
    <circle cx="15" cy="17.5" r=".6" fill="currentColor" />
  </svg>
);
export const ShuffleIcon = () => (
  <svg
    width="18"
    height="18"
    viewBox="0 0 18 18"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.6"
    aria-hidden="true"
  >
    <path d="M15 7.5A6 6 0 0 0 4.2 4.8L3 6" />
    <path d="M3 2.5V6h3.5" />
    <path d="M3 10.5a6 6 0 0 0 10.8 2.7L15 12" />
    <path d="M15 15.5V12h-3.5" />
  </svg>
);
