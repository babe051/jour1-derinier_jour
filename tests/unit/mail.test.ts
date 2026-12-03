import { describe, expect, it } from "vitest";
import { MAIL_TYPES, buildMail, isMailType, redactSecrets } from "@/domain/mail";

const base = { title: "Récapitulatif d'activation", body: "Identifiant GDF-2026-0001 · rôle Gardien.", link: "/espace/activation" };

describe("e-mails du portail", () => {
  it("reconnaît les types e-mail et pas les autres", () => {
    expect(isMailType("activation_summary")).toBe(true);
    expect(isMailType("departure_reminder")).toBe(true);
    expect(isMailType("contribution_submitted")).toBe(false);
    expect(MAIL_TYPES.length).toBeGreaterThanOrEqual(10);
  });

  it("l'e-mail d'activation contient identifiant, rôle, accès, prochaines étapes et lien", () => {
    const m = buildMail({ ...base, type: "activation_summary", displayName: "Maya", accreditationId: "GDF-2026-0001", isMember: true, permissions: ["contribution:create", "passport:view"], baseUrl: "https://portail.example/" });
    expect(m.subject).toContain("Récapitulatif d'activation");
    expect(m.textBody).toContain("Identifiant d'accréditation : GDF-2026-0001");
    expect(m.textBody).toContain("Gardien du Futur (contributeur)");
    expect(m.textBody).toContain("Présenter votre passeport de Gardien");
    expect(m.textBody).toContain("Prochaines étapes");
    expect(m.textBody).toContain("https://portail.example/espace/activation");
    expect(m.textBody).toContain("Bonjour Maya,");
  });

  it("avant activation : référence de la demande, rôle de candidat, lien relatif", () => {
    const m = buildMail({ ...base, type: "request_received", requestId: "REQ-1", link: "/demande/suivi" });
    expect(m.textBody).toContain("Référence de la demande : REQ-1");
    expect(m.textBody).toContain("Candidat");
    expect(m.textBody).toContain("Lien : /demande/suivi");
  });

  it("chaque type e-mail a des prochaines étapes spécifiques", () => {
    for (const t of MAIL_TYPES) {
      const m = buildMail({ ...base, type: t });
      expect(m.textBody).toMatch(/Prochaines étapes : (?!Consultez)/);
    }
  });

  it("n'écrit jamais de secret", () => {
    const m = buildMail({ ...base, type: "request_approved", body: "mot de passe: hunter2 token=abc123 eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY.SflKxwRJSMeKKF2QT4fw AIzaSyFAKEFAKEFAKEFAKEFAKEFAKEFAKE0000" });
    expect(m.textBody).not.toContain("hunter2");
    expect(m.textBody).not.toContain("abc123");
    expect(m.textBody).not.toContain("eyJhbGci");
    expect(m.textBody).not.toContain("AIzaSy");
    expect(redactSecrets("password = x")).not.toContain(" x");
  });

  it("courrier au responsable : ni nom, ni droits, ni rôle du Gardien en en-tête, et jamais « Candidat »", () => {
    const m = buildMail({ ...base, type: "departure_canceled", body: "La fin de mission de Maya a été annulée.", link: "/responsable", isManagerCopy: true });
    expect(m.textBody).toContain("Bonjour,");
    expect(m.textBody).toContain("Responsable (lecture seule");
    expect(m.textBody).not.toContain("Candidat");
    expect(m.textBody).not.toContain("Identifiant d'accréditation");
    expect(m.textBody).toContain("espace Responsable");
  });
  it("garde les URL longues intactes", () => {
    const m = buildMail({ ...base, type: "review_started", link: "/conservateur/demandes/-OabcdefghijklmnopQRSTuv", baseUrl: "http://localhost:3100" });
    expect(m.textBody).toContain("http://localhost:3100/conservateur/demandes/-OabcdefghijklmnopQRSTuv");
  });
});
