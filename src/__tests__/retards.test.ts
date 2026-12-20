import { describe, expect, it } from "vitest";
import { calculerRetardMembre } from "@/lib/utils/retards";

const mara = { volet: "mara", montant_jour: 1000, date_debut: "2026-12-01" };

describe("Jours consécutifs sans versement", () => {
  it("versement d'un jour le 15, nous sommes le 20 : 16 au 19 manqués (aujourd'hui non compté)", () => {
    const r = calculerRetardMembre(
      [mara],
      [{ volet: "mara", date_operation: "2026-12-15", jours_couverts: 1 }],
      "2026-12-20"
    );
    expect(r.jours_manques).toBe(4);
    expect(r.montant_manque).toBe(4000);
    expect(r.dernier_versement).toBe("2026-12-15");
    expect(r.paye_aujourd_hui).toBe(false);
  });

  it("un versement de plusieurs jours d'avance couvre ces jours", () => {
    const r = calculerRetardMembre(
      [mara],
      [{ volet: "mara", date_operation: "2026-12-15", jours_couverts: 5 }],
      "2026-12-20"
    );
    expect(r.jours_manques).toBe(0);
    expect(r.volets[0].couvert_jusqu_au).toBe("2026-12-19");
  });

  it("payé hier : aucun retard ; payé aujourd'hui est signalé", () => {
    expect(
      calculerRetardMembre([mara], [{ volet: "mara", date_operation: "2026-12-19", jours_couverts: 1 }], "2026-12-20")
        .jours_manques
    ).toBe(0);
    const r = calculerRetardMembre(
      [mara],
      [{ volet: "mara", date_operation: "2026-12-20", jours_couverts: 1 }],
      "2026-12-20"
    );
    expect(r.paye_aujourd_hui).toBe(true);
    expect(r.jours_manques).toBe(0);
  });

  it("aucun versement : compté depuis le début de la souscription", () => {
    const r = calculerRetardMembre([mara], [], "2026-12-05");
    expect(r.jours_manques).toBe(4); // 1er au 4
    expect(r.dernier_versement).toBeNull();
  });

  it("souscription commencée aujourd'hui : pas de retard", () => {
    expect(calculerRetardMembre([{ ...mara, date_debut: "2026-12-20" }], [], "2026-12-20").jours_manques).toBe(0);
  });

  it("plusieurs volets : jours = le plus long, montant = la somme", () => {
    const r = calculerRetardMembre(
      [mara, { volet: "pari", montant_jour: 500, date_debut: "2026-12-01" }],
      [
        { volet: "mara", date_operation: "2026-12-17", jours_couverts: 1 },
        { volet: "pari", date_operation: "2026-12-14", jours_couverts: 1 },
      ],
      "2026-12-20"
    );
    expect(r.jours_manques).toBe(5); // pari : 15 au 19
    expect(r.montant_manque).toBe(2 * 1000 + 5 * 500);
    expect(r.dernier_versement).toBe("2026-12-17");
  });
});
