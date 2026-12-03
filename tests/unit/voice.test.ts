import { describe, expect, it } from "vitest";
import { chunk } from "@/features/voice/extract";

describe("lecteur vocal : découpage", () => {
  it("garde les lignes courtes intactes", () => {
    expect(chunk(["Bonjour.", "Statut : En cours."])).toEqual(["Bonjour.", "Statut : En cours."]);
  });
  it("découpe les longs paragraphes sur les phrases sans dépasser la limite", () => {
    const long = Array.from({ length: 12 }, (_, i) => `Phrase numéro ${i} du récapitulatif.`).join(" ");
    const parts = chunk([long], 100);
    expect(parts.length).toBeGreaterThan(3);
    expect(parts.every((p) => p.length <= 100)).toBe(true);
    expect(parts.join(" ")).toBe(long);
  });
});
