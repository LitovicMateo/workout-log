import type { SVGAttributes } from 'preact'

type P = SVGAttributes<SVGSVGElement>

const Svg = ({ children, ...p }: P) => (
  <svg
    viewBox="0 0 24 24"
    width="24"
    height="24"
    fill="none"
    stroke="currentColor"
    stroke-width="2"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
    {...p}
  >
    {children}
  </svg>
)

export const IconToday = (p: P) => (
  <Svg {...p}>
    <circle cx="12" cy="12" r="8.5" />
    <path d="M12 3.5a8.5 8.5 0 0 1 8.5 8.5" stroke-width="3.2" />
  </Svg>
)

export const IconTrain = (p: P) => (
  <Svg {...p}>
    <path d="M7 12h10" />
    <rect x="3.5" y="8" width="3" height="8" rx="1" />
    <rect x="17.5" y="8" width="3" height="8" rx="1" />
    <path d="M2 10.5v3M22 10.5v3" />
  </Svg>
)

export const IconFood = (p: P) => (
  <Svg {...p}>
    <path d="M12 7c-2.5-2-7-1.5-7 4 0 5 3.5 9 5.5 9 .8 0 1-.5 1.5-.5s.7.5 1.5.5c2 0 5.5-4 5.5-9 0-5.5-4.5-6-7-4z" />
    <path d="M12 7c0-2 1-3.5 3-4" />
  </Svg>
)

export const IconHistory = (p: P) => (
  <Svg {...p}>
    <path d="M4 12a8 8 0 1 0 2.4-5.7" />
    <path d="M4 4v4h4" />
    <path d="M12 8v4l3 2" />
  </Svg>
)

export const IconSettings = (p: P) => (
  <Svg {...p}>
    <circle cx="12" cy="12" r="3" />
    <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />
  </Svg>
)

export const IconScan = (p: P) => (
  <Svg {...p}>
    <path d="M3 7V5a2 2 0 0 1 2-2h2M17 3h2a2 2 0 0 1 2 2v2M21 17v2a2 2 0 0 1-2 2h-2M7 21H5a2 2 0 0 1-2-2v-2" />
    <path d="M7 8v8M10 8v8M13 8v8M17 8v8" />
  </Svg>
)

export const IconBike = (p: P) => (
  <Svg {...p}>
    <circle cx="6" cy="17" r="3.5" />
    <circle cx="18" cy="17" r="3.5" />
    <path d="M6 17l4-8h5l3 8M10 9l2 8h-6M14 5h2" />
  </Svg>
)

export const IconWalk = (p: P) => (
  <Svg {...p}>
    <circle cx="13" cy="4" r="1.8" />
    <path d="M9 21l2.5-6 2.5 2v4M11.5 15l1-5.5 3 3h3M12.5 9.5l-3 1.5-1.5 3" />
  </Svg>
)

export const IconEdit = (p: P) => (
  <Svg {...p}>
    <path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16z M13.5 6.5l4 4" />
  </Svg>
)

/** A flame: the oven step of a recipe. */
export const IconFlame = (p: P) => (
  <Svg {...p}>
    <path d="M12 21c-3.9 0-6.5-2.6-6.5-6.2 0-3.3 2.3-5.4 3.6-7.6.4 1.6 1.3 2.7 2.4 3.3.2-2.8 1.5-5.3 3.4-7 .3 2.6 1.7 4.3 2.9 6 .9 1.3 1.7 2.7 1.7 4.8 0 3.9-3 6.7-7.5 6.7z M12 21c-1.6 0-2.7-1.1-2.7-2.6 0-1.7 1.4-2.7 2.3-4 .9 1.3 3.1 2.3 3.1 4 0 1.5-1.1 2.6-2.7 2.6z" />
  </Svg>
)

/** A bowl: a saved meal. */
export const IconMeal = (p: P) => (
  <Svg {...p}>
    <path d="M3 11h18a9 8 0 0 1-18 0z M8 7.5c0-1.2 1-1.3 1-2.5 M12 7.5c0-1.2 1-1.3 1-2.5 M16 7.5c0-1.2 1-1.3 1-2.5" />
  </Svg>
)

/** Outline when off; filled with the current colour when on. */
export const IconStar = ({ on, ...p }: P & { on?: boolean }) => (
  <Svg {...p}>
    <path d="M12 3.6l2.6 5.3 5.8.8-4.2 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.2-4.1 5.8-.8z" fill={on ? 'currentColor' : 'none'} />
  </Svg>
)
