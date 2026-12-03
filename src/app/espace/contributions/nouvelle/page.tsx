"use client";

import Link from "next/link";
import { ContributionForm } from "@/features/contributions/ContributionForm";

export default function NouvelleContributionPage() {
  return (
    <>
      <header className="page-head">
        <p className="eyebrow"><Link className="link" href="/espace/contributions">Mes contributions</Link></p>
        <h1>Nouvelle proposition</h1>
        <p className="lede">Proposez une réussite, une découverte ou une innovation au musée. Un brouillon peut être complété plus tard.</p>
      </header>
      <ContributionForm />
    </>
  );
}
