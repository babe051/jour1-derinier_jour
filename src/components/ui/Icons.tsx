import type { SVGProps } from "react";

const base = { viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true, focusable: false } as const;
export const IconCheck = (p: SVGProps<SVGSVGElement>) => (<svg {...base} {...p}><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>);
export const IconDot = (p: SVGProps<SVGSVGElement>) => (<svg {...base} {...p}><circle cx="12" cy="12" r="4" fill="currentColor" /></svg>);
export const IconPause = (p: SVGProps<SVGSVGElement>) => (<svg {...base} {...p}><path d="M9 6v12M15 6v12" /></svg>);
export const IconX = (p: SVGProps<SVGSVGElement>) => (<svg {...base} {...p}><path d="M6 6l12 12M18 6L6 18" /></svg>);
export const IconClock = (p: SVGProps<SVGSVGElement>) => (<svg {...base} {...p}><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5V12l3 2" /></svg>);
export const IconSend = (p: SVGProps<SVGSVGElement>) => (<svg {...base} {...p}><path d="M4 12l16-7-6 15-3-6-7-2z" /></svg>);
export const IconBell = (p: SVGProps<SVGSVGElement>) => (<svg {...base} {...p}><path d="M6 17V11a6 6 0 1 1 12 0v6l1.5 2h-15z" /><path d="M10 21h4" /></svg>);
export const IconAlert = (p: SVGProps<SVGSVGElement>) => (<svg {...base} {...p}><path d="M12 4l9 16H3z" /><path d="M12 10v4M12 17.5v.5" /></svg>);
