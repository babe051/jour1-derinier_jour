"use client";

import { useId, useState } from "react";

const START = 2006;
const NOW = 2026;
const END = 2046;
const YEARS = Array.from({ length: END - START + 1 }, (_, i) => START + i);

type Era = "doc" | "now" | "imag";

function eraOf(y: number): Era {
  return y < NOW ? "doc" : y === NOW ? "now" : "imag";
}

function labelOf(y: number): string {
  if (y === END) return "Dernier jour : l'horizon du musée";
  if (y === NOW) return "Jour 1 : aujourd'hui";
  return y < NOW ? "Réussite documentée" : "Futur imaginé";
}

/**
 * La frise du musée : 41 années, 2006 → 2046. Un curseur natif (clavier, souris, tactile) la parcourt ;
 * l'année choisie s'affiche en grand. Avant 2026 : réussites documentées. Après : futurs imaginés,
 * toujours signalés comme tels, exactement comme dans les contributions du portail.
 */
export function Frise({ children }: { children?: React.ReactNode }) {
  const id = useId();
  const [year, setYear] = useState(NOW);
  const [hover, setHover] = useState<number | null>(null);
  const shown = hover ?? year;
  const idx = shown - START;
  const pct = (idx / (END - START)) * 100;

  function fromPointer(e: React.PointerEvent<HTMLDivElement>) {
    if (e.pointerType === "touch") return;
    const r = e.currentTarget.getBoundingClientRect();
    const t = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
    setHover(Math.round(START + t * (END - START)));
  }

  return (
    <div className="frise">
      <div className="hero__grid">
        <div>{children}</div>
        <div className="hero__year" data-era={eraOf(shown)} aria-hidden="true">
          <span className="hero__year-num">{shown}</span>
          <span className="hero__year-label">{labelOf(shown)}</span>
        </div>
      </div>

      <div className="frise__track" onPointerMove={fromPointer} onPointerLeave={() => setHover(null)}>
        <div className="frise__ticks" aria-hidden="true">
          {YEARS.map((y, i) => (
            <i
              key={y}
              data-era={eraOf(y)}
              data-major={i % 10 === 0 ? "true" : undefined}
              data-on={y >= Math.min(shown, NOW) && y <= Math.max(shown, NOW) ? "true" : undefined}
              style={{ ["--i" as string]: i, ["--d" as string]: Math.abs(i - idx) }}
            />
          ))}
        </div>
        <span className="frise__marker" style={{ left: `${pct}%` }} aria-hidden="true" />
        <input
          id={id}
          className="frise__input"
          type="range"
          min={START}
          max={END}
          step={1}
          value={year}
          onChange={(e) => setYear(Number(e.target.value))}
          onFocus={() => setHover(null)}
          aria-label="Parcourir la frise du musée, de 2006 à 2046"
          aria-valuetext={`${year} : ${labelOf(year)}`}
        />
      </div>

      <div className="frise__legend">
        <span><b>2006</b>Début de la période couverte</span>
        <span><b>2026</b>Jour 1</span>
        <span><b>2046</b>Dernier jour</span>
      </div>
      <div className="frise__eras" aria-hidden="true">
        <span style={{ width: "50%" }}>Réussites documentées</span>
        <span style={{ width: "50%" }}>Futurs imaginés, signalés comme tels</span>
      </div>
    </div>
  );
}
