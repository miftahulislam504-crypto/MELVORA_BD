import type { SVGProps } from "react";

const base = { width: 20, height: 20, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true } as const;

export const SearchIcon = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base} {...p}><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
);
export const ChevronLeftIcon = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base} {...p}><path d="m15 18-6-6 6-6" /></svg>
);
export const ChevronRightIcon = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base} {...p}><path d="m9 18 6-6-6-6" /></svg>
);
export const ArrowRightIcon = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base} {...p}><path d="M5 12h14" /><path d="m13 6 6 6-6 6" /></svg>
);
export const TruckIcon = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base} {...p}><path d="M3 6h11v10H3z" /><path d="M14 10h4l3 3v3h-7z" /><circle cx="7.5" cy="17.5" r="1.8" /><circle cx="17.5" cy="17.5" r="1.8" /></svg>
);
export const CashIcon = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base} {...p}><rect x="3" y="6" width="18" height="12" rx="2" /><circle cx="12" cy="12" r="2.5" /><path d="M7 9.5v.01M17 14.5v.01" /></svg>
);
export const FilterIcon = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base} {...p}><path d="M4 6h16M7 12h10M10 18h4" /></svg>
);
export const ImageIcon = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base} {...p}><rect x="3" y="4" width="18" height="16" rx="2" /><circle cx="9" cy="10" r="1.8" /><path d="m21 16-5-5-9 9" /></svg>
);
export const InfoIcon = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base} {...p}><circle cx="12" cy="12" r="9" /><path d="M12 11v5M12 8v.01" /></svg>
);
export const CartIcon = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base} {...p}><path d="M3 4h2.2l2 11h10.4l2-8H6.4" /><circle cx="9" cy="19.5" r="1.4" /><circle cx="17" cy="19.5" r="1.4" /></svg>
);
export const UserIcon = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base} {...p}><circle cx="12" cy="8" r="3.6" /><path d="M4.5 20c.6-3.6 3.6-5.6 7.5-5.6s6.9 2 7.5 5.6" /></svg>
);
export const TrashIcon = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base} {...p}><path d="M4 7h16M9 7V4.5h6V7M6.5 7l1 13h9l1-13M10 11v5M14 11v5" /></svg>
);
export const CheckIcon = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base} {...p}><path d="m5 12.5 4.5 4.5L19 7.5" /></svg>
);
export const CloseIcon = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base} {...p}><path d="M6 6l12 12M18 6 6 18" /></svg>
);

// Homepage icons (same line style as the ones above).
export const ChevronDownIcon = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base} {...p}><path d="m6 9 6 6 6-6" /></svg>
);
export const MenuIcon = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base} {...p}><path d="M4 6h16M4 12h16M4 18h16" /></svg>
);
export const HomeIcon = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base} {...p}><path d="M3.5 10.5 12 3.5l8.5 7" /><path d="M5.5 9.5V20h13V9.5" /><path d="M10 20v-5.5h4V20" /></svg>
);
export const HomeFilledIcon = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base} {...p} fill="currentColor"><path d="M12 3.2 2.9 10.7a.8.8 0 0 0 .5 1.4h1.4V20a.8.8 0 0 0 .8.8h4.1v-5.6h4.6v5.6h4.1a.8.8 0 0 0 .8-.8v-7.9h1.4a.8.8 0 0 0 .5-1.4z" stroke="none" /></svg>
);
export const GridIcon = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base} {...p}><rect x="4" y="4" width="6.5" height="6.5" rx="1.5" /><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.5" /><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.5" /><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.5" /></svg>
);
export const TagIcon = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base} {...p}><path d="M3.5 12.2V4.5a1 1 0 0 1 1-1h7.7a1 1 0 0 1 .7.3l7.3 7.3a1 1 0 0 1 0 1.4l-7.7 7.7a1 1 0 0 1-1.4 0l-7.3-7.3a1 1 0 0 1-.3-.7z" /><circle cx="8.3" cy="8.3" r="1.3" /></svg>
);
export const HeartIcon = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base} {...p}><path d="M12 20.2S3.8 15 3.8 9.2a4.5 4.5 0 0 1 8.2-2.5 4.5 4.5 0 0 1 8.2 2.5c0 5.8-8.2 11-8.2 11z" /></svg>
);
export const HeartFilledIcon = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base} {...p} fill="currentColor"><path d="M12 20.2S3.8 15 3.8 9.2a4.5 4.5 0 0 1 8.2-2.5 4.5 4.5 0 0 1 8.2 2.5c0 5.8-8.2 11-8.2 11z" /></svg>
);
export const StarIcon = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base} {...p} fill="currentColor" strokeWidth={1.2}><path d="m12 3.4 2.6 5.4 5.9.8-4.3 4.1 1 5.9L12 16.9l-5.2 2.7 1-5.9-4.3-4.1 5.9-.8z" /></svg>
);
export const ShieldCheckIcon = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base} {...p}><path d="M12 3 4.5 6v5.5c0 4.4 3.1 8 7.5 9.5 4.4-1.5 7.5-5.1 7.5-9.5V6z" /><path d="m8.8 12 2.4 2.4 4.2-4.6" /></svg>
);
export const HeadsetIcon = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base} {...p}><path d="M4.5 14v-2.5a7.5 7.5 0 0 1 15 0V14" /><rect x="3.5" y="13" width="3.5" height="6" rx="1.5" /><rect x="17" y="13" width="3.5" height="6" rx="1.5" /><path d="M19 19c0 1.4-1.6 2.2-4 2.2h-1.5" /></svg>
);
export const ReturnIcon = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base} {...p}><path d="M4.5 12a7.5 7.5 0 1 0 2.4-5.5" /><path d="M4 4v4.5h4.5" /><path d="M10.5 9.8v4.4l3.5-2.2z" /></svg>
);
export const DiamondIcon = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base} {...p}><path d="M6.5 4h11l3.5 5-9 11L3 9z" /><path d="M3 9h18M9.5 4 8 9l4 11 4-11-1.5-5" /></svg>
);
export const BoltIcon = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base} {...p}><path d="M13.5 3 5 13.5h6L10 21l9-11h-6z" /></svg>
);
export const GiftIcon = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base} {...p}><rect x="3.5" y="8.5" width="17" height="4" rx="1" /><path d="M5 12.5V20h14v-7.5M12 8.5V20" /><path d="M12 8.5C12 6 10.8 4 9 4a2 2 0 0 0 0 4.5zM12 8.5C12 6 13.2 4 15 4a2 2 0 0 1 0 4.5z" /></svg>
);
export const PinIcon = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base} {...p}><path d="M12 21s-6.5-6-6.5-11a6.5 6.5 0 0 1 13 0c0 5-6.5 11-6.5 11z" /><circle cx="12" cy="10" r="2.4" /></svg>
);
export const HelpIcon = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base} {...p}><circle cx="12" cy="12" r="9" /><path d="M9.6 9.4a2.5 2.5 0 0 1 4.8.8c0 1.7-2.4 2-2.4 3.6M12 17v.01" /></svg>
);
export const PackageIcon = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base} {...p}><path d="M12 3 3.5 7.5v9L12 21l8.5-4.5v-9z" /><path d="m3.5 7.5 8.5 4.5 8.5-4.5M12 12v9" /></svg>
);
export const FlameIcon = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base} {...p} fill="currentColor" strokeWidth={0}><path d="M12.6 2.5c.4 2.7-.9 4.3-2.3 5.9-1.3 1.5-2.6 3-2.6 5.3a4.9 4.9 0 0 0 1.4 3.5c-.2-1.7.4-2.9 1.4-3.9.9-.9 1.8-1.6 2-3.2 2.3 1.6 3.6 3.9 3.6 6.4a5 5 0 0 1-5 5.2 5.4 5.4 0 0 1-5.5-5.6c0-3 1.7-5 3.3-6.8C11.5 6 12.8 4.6 12.6 2.5z" /></svg>
);
export const PercentIcon = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base} {...p}><path d="M19 5 5 19" /><circle cx="7" cy="7" r="2.3" /><circle cx="17" cy="17" r="2.3" /></svg>
);
export const LaptopIcon = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base} {...p}><rect x="5" y="5" width="14" height="10" rx="1.5" /><path d="M2.5 19h19l-1.8-4H4.3z" /></svg>
);
export const BearIcon = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base} {...p}><circle cx="6.8" cy="6.8" r="2.3" /><circle cx="17.2" cy="6.8" r="2.3" /><path d="M7.5 9.5A6 6 0 0 0 6 13.5c0 3.5 2.7 6 6 6s6-2.5 6-6a6 6 0 0 0-1.5-4" /><path d="M9.5 12.5v.01M14.5 12.5v.01" /><ellipse cx="12" cy="15.5" rx="2" ry="1.4" /></svg>
);
export const ShirtIcon = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base} {...p}><path d="M8.5 4 3.5 6.5l2 4.2 2-.9V20h9V9.8l2 .9 2-4.2-5-2.5a3.7 3.7 0 0 1-7 0z" /></svg>
);
export const DressIcon = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base} {...p}><path d="M9.5 3.5 10 8l-2.2 4.5L5 20.5h14l-2.8-8L14 8l.5-4.5" /><path d="M10 8h4M8 12.5h8" /></svg>
);
export const SnowflakeIcon = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base} {...p}><path d="M12 2.5v19M3.8 7.2l16.4 9.6M3.8 16.8l16.4-9.6" /><path d="m9.5 4.5 2.5 2 2.5-2M9.5 19.5l2.5-2 2.5 2M3.6 10.6l3.1-.5-.9-3M20.4 13.4l-3.1.5.9 3M3.6 13.4l3.1.5-.9 3M20.4 10.6l-3.1-.5.9-3" /></svg>
);
export const SparklesIcon = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base} {...p}><path d="M10 4.5 11.6 9l4.4 1.6L11.6 12 10 16.5 8.4 12 4 10.6 8.4 9z" /><path d="M18 4v4M16 6h4M18.5 15v4M16.5 17h4" /></svg>
);
export const ClockIcon = (p: SVGProps<SVGSVGElement>) => (
  <svg {...base} {...p}><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>
);
