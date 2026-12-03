import { describe, expect, it } from "vitest";
import {
  isPlausibleEmail,
  managerActivationCopy,
  managerClosureCopy,
  managerDepartureScheduledCopy,
  managerReminderCopy,
  normalizeEmail,
} from "@/domain/manager";
import { notificationId } from "@/domain/notifications";
import { P } from "@/domain/paths";
import { submitRequestSchema } from "@/domain/validation";

const base = { displayName: "Nora", collection: "sante", area: "science", motivation: "Je souhaite documenter les réussites solaires du Maghreb." };

describe("responsable : e-mail", () => {
  it("normalise en minuscules sans espaces", () => {
    expect(normalizeEmail("  Chef.Equipe@Entreprise.FR ")).toBe("chef.equipe@entreprise.fr");
  });
  it("rejette les adresses invalides", () => {
    for (const bad of ["", "abc", "a@b", "a b@c.fr", "a@@c.fr", "<x>@c.fr", `${"a".repeat(250)}@c.fr`]) expect(isPlausibleEmail(bad)).toBe(false);
    expect(isPlausibleEmail("prenom.nom@entreprise.fr")).toBe(true);
  });
  it("le schéma de demande exige l'e-mail du responsable et le normalise", () => {
    expect(submitRequestSchema.safeParse(base).success).toBe(false);
    expect(submitRequestSchema.safeParse({ ...base, managerEmail: "pas-un-mail" }).success).toBe(false);
    const ok = submitRequestSchema.safeParse({ ...base, managerEmail: " Chef@Entreprise.FR " });
    expect(ok.success && ok.data.managerEmail).toBe("chef@entreprise.fr");
  });
});

describe("responsable : notifications", () => {
  const copies = [
    managerActivationCopy({ requestId: "r1", displayName: "Nora", accreditationId: "GDF-AB12", collection: "sante", permissionCount: 6 }),
    managerDepartureScheduledCopy({ uid: "u1", displayName: "Nora", closureLabel: "1 janvier", retentionLabel: "30 jours", closureAt: 5 }),
    managerReminderCopy({ uid: "u1", displayName: "Nora", key: "d7", when: "dans 7 jours", closureAt: 5 }),
    managerReminderCopy({ uid: "u1", displayName: "Nora", key: "d1", when: "dans moins de 24 heures", closureAt: 5 }),
    managerClosureCopy({ uid: "u1", displayName: "Nora", closureAt: 5, days: 30 }),
  ];
  it("ne contient ni mot de passe ni jeton", () => {
    for (const c of copies) expect(`${c.title} ${c.body}`).not.toMatch(/mot de passe|password|token|jeton|secret/i);
  });
  it("pointe vers la page en lecture seule du responsable", () => {
    for (const c of copies) expect(c.link).toBe("/responsable");
  });
  it("les rappels 7 jours et 24 h ont des clés de déduplication distinctes ; pas de collision avec les conservateurs", () => {
    const keys = new Set(copies.map((c) => c.dedupKey));
    expect(keys.size).toBe(copies.length);
    expect(notificationId("m1", copies[0]!.dedupKey)).not.toBe(notificationId("m1", "activation_summary:r1"));
  });
});

describe("responsable : index serveur", () => {
  it("chemin gdf/managerIndex/{responsable}/{demande}", () => {
    expect(P.managerIndexEntry("m", "r")).toBe("gdf/managerIndex/m/r");
    expect(P.managerIndexOf("m")).toBe("gdf/managerIndex/m");
  });
});
