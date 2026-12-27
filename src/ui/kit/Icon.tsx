import type { ReactNode } from 'react';

/** Line icons on a 24 px grid, drawn for this app. */
const PATHS = {
  menu: <path d="M4 7h16M4 12h16M4 17h10" />,
  bulb: <path d="M9 18h6M10 21h4M8.500 14.500A6 6 0 1 1 15.500 14.500c-.6.6-1 1.200-1 2v.5h-5v-.5c0-.8-.4-1.400-1-2z" />,
  sort: <path d="M4 18V11M9 18V6M14 18V13M19 18V8" />,
  card: <path d="M4 4h7v16H4zM13 4h7v16h-7zM6.500 8h2M6.500 11.500h2M15.500 8h2M15.500 11.500h2M15.500 15h2" />,
  swap: <path d="M4 8h14l-3.500-3.500M20 16H6l3.500 3.500" />,
  up: <path d="M12 19V5M6 11l6-6 6 6" />,
  down: <path d="M12 5v14M6 13l6 6 6-6" />,
  right: <path d="M5 12h14M13 6l6 6-6 6" />,
  left: <path d="M19 12H5M11 6l-6 6 6 6" />,
  chevron: <path d="M9 5l7 7-7 7" />,
  back: <path d="M15 5l-7 7 7 7" />,
  close: <path d="M6 6l12 12M18 6L6 18" />,
  gear: (
    <>
      <path d="M4 7h9M19 7h1M4 17h2M12 17h8" />
      <circle cx="16" cy="7" r="2.600" />
      <circle cx="9" cy="17" r="2.600" />
    </>
  ),
  phone: (
    <>
      <rect x="8" y="5" width="8" height="14" rx="2" />
      <path d="M4 9.500 2 12l2 2.500M20 9.500 22 12l-2 2.500" />
    </>
  ),
  book: <path d="M12 6.500C10 5 7 4.500 3.500 4.500v13.500c3.500 0 6.500.5 8.500 2 2-1.500 5-2 8.500-2V4.500C17 4.500 14 5 12 6.500zM12 6.500V20" />,
  globe: (
    <>
      <circle cx="12" cy="12" r="8.500" />
      <path d="M3.500 12h17M12 3.500c5 5 5 12 0 17M12 3.500c-5 5-5 12 0 17" />
    </>
  ),
  play: <path d="M8 5.500v13l10.500-6.500z" fill="currentColor" />,
  pause: <path d="M8 5v14M16 5v14" />,
  check: <path d="M5 12.500l4.500 4.500L19 7.500" />,
  list: <path d="M9 6h11M9 12h11M9 18h11M4.500 6h.01M4.500 12h.01M4.500 18h.01" />,
  exit: <path d="M14 4H5v16h9M10 12h11M17 8l4 4-4 4" />,
  alert: <path d="M12 4 2.500 20h19zM12 10v4.500M12 17.300h.01" />,
  eye: (
    <>
      <path d="M2.500 12S6 5.500 12 5.500 21.500 12 21.500 12 18 18.500 12 18.500 2.500 12 2.500 12z" />
      <circle cx="12" cy="12" r="2.800" />
    </>
  ),
  plus: <path d="M12 5v14M5 12h14" />,
  edit: <path d="M4 20l1-4.500L16.500 4 20 7.500 8.500 19z" />,
  trash: <path d="M4 7h16M9 7V4h6v3M6.500 7l1 13h9l1-13" />,
  pin: (
    <>
      <path d="M8.500 3.500h7l-.7 6.300 3.200 3.400v1.300H6v-1.300l3.200-3.400z" />
      <path d="M12 14.500V21" />
    </>
  ),
  share: <path d="M12 15V4M7.500 8 12 3.500 16.500 8M5 13v7h14v-7" />,
} satisfies Record<string, ReactNode>;

export type IconName = keyof typeof PATHS;

/** Decorative: always pair it with text or an aria-label. */
export function Icon({ name, className }: { name: IconName; className?: string }) {
  return (
    <svg className={className ? `ui-icon ${className}` : 'ui-icon'} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      {PATHS[name]}
    </svg>
  );
}
