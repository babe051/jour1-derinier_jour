"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { Guard } from "@/components/Guard";

const TABS = [
  { href: "/conservateur", label: "Demandes", match: (p: string) => p === "/conservateur" || p.startsWith("/conservateur/demandes") },
  { href: "/conservateur/contributions", label: "Contributions", match: (p: string) => p.startsWith("/conservateur/contributions") },
  { href: "/conservateur/membres", label: "Membres & départs", match: (p: string) => p.startsWith("/conservateur/membres") },
  { href: "/conservateur/continuite", label: "Continuité", match: (p: string) => p.startsWith("/conservateur/continuite") },
];

export default function AdministrateurLayout({ children }: { children: ReactNode }) {
  const path = (usePathname() ?? "").replace(/\/$/, "") || "/";
  return (
    <Guard need="staff">
      <div className="page">
        <div className="container page-top">
          <p className="eyebrow">Espace des administrateurs</p>
          <nav className="subnav" aria-label="Espace des administrateurs" style={{ marginTop: "0.8rem" }}>
            <ul>
              {TABS.map((t) => (
                <li key={t.href}>
                  <Link href={t.href} aria-current={t.match(path) ? "page" : undefined}>
                    {t.label}
                  </Link>
                </li>
              ))}
              <li>
                <Link href="/notifications">Notifications</Link>
              </li>
            </ul>
          </nav>
          {children}
        </div>
      </div>
    </Guard>
  );
}
