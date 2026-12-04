"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

/** Entrée douce à chaque changement de page. Désactivée par `prefers-reduced-motion` (voir museum.css). */
export function PageTransition({ children }: { children: ReactNode }) {
  const path = usePathname();
  return (
    <div key={path} className="route">
      {children}
    </div>
  );
}
