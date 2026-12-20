// =============================================================================
// IKA-MARA — Jours consécutifs sans versement (suivi des passages de l'agent)
// =============================================================================
// Pour chaque souscription active :
//   couvert jusqu'au = date du dernier versement + (jours couverts − 1)
//   (aucun versement : la veille du début de la souscription)
//   jours manqués    = jours écoulés entre « couvert jusqu'au » et HIER inclus
// Aujourd'hui n'est jamais compté : l'agent peut encore passer dans la journée.
// Exemple : versement de 1 jour le 15, nous sommes le 20 → 16, 17, 18, 19
// non payés → 4 jours manqués. Un versement de 5 jours le 15 couvre jusqu'au 19 → 0.
//
// Au niveau du membre : jours = maximum des volets, montant = somme des volets.
// =============================================================================

export interface SouscriptionRetard {
  volet: string;
  montant_jour: number;
  /** AAAA-MM-JJ */
  date_debut: string;
}

export interface VersementRetard {
  volet: string;
  /** AAAA-MM-JJ */
  date_operation: string;
  jours_couverts: number | null;
}

export interface RetardVolet {
  volet: string;
  montant_jour: number;
  dernier_versement: string | null;
  couvert_jusqu_au: string;
  jours_manques: number;
  montant_manque: number;
}

export interface RetardMembre {
  jours_manques: number;
  montant_manque: number;
  /** Date du dernier versement, tous volets confondus (dernier passage encaissé) */
  dernier_versement: string | null;
  paye_aujourd_hui: boolean;
  volets: RetardVolet[];
}

const JOUR_MS = 86_400_000;

/** « AAAA-MM-JJ » → nombre de jours depuis l'époque (UTC, sans fuseau). */
export function jourIndex(date: string): number {
  const [a, m, j] = date.slice(0, 10).split("-").map(Number);
  return Math.floor(Date.UTC(a, m - 1, j) / JOUR_MS);
}

export function dateDepuisIndex(index: number): string {
  return new Date(index * JOUR_MS).toISOString().slice(0, 10);
}

export function calculerRetardMembre(
  souscriptions: SouscriptionRetard[],
  versements: VersementRetard[],
  aujourdhui: string
): RetardMembre {
  const auj = jourIndex(aujourdhui);
  const hier = auj - 1;
  const volets: RetardVolet[] = [];

  for (const s of souscriptions) {
    const duVolet = versements.filter((v) => v.volet === s.volet);
    // Dernier versement (le plus récent ; à date égale, celui qui couvre le plus)
    let dernier: VersementRetard | null = null;
    let couvert = jourIndex(s.date_debut) - 1;
    for (const v of duVolet) {
      const fin = jourIndex(v.date_operation) + Math.max(1, v.jours_couverts ?? 1) - 1;
      if (fin > couvert) couvert = fin;
      if (!dernier || jourIndex(v.date_operation) > jourIndex(dernier.date_operation)) dernier = v;
    }
    const jours = Math.max(0, hier - couvert);
    volets.push({
      volet: s.volet,
      montant_jour: s.montant_jour,
      dernier_versement: dernier ? dernier.date_operation.slice(0, 10) : null,
      couvert_jusqu_au: dateDepuisIndex(couvert),
      jours_manques: jours,
      montant_manque: jours * s.montant_jour,
    });
  }

  const dates = versements.map((v) => v.date_operation.slice(0, 10)).sort();
  const dernierVersement = dates.length ? dates[dates.length - 1] : null;

  return {
    jours_manques: volets.reduce((max, v) => Math.max(max, v.jours_manques), 0),
    montant_manque: volets.reduce((somme, v) => somme + v.montant_manque, 0),
    dernier_versement: dernierVersement,
    paye_aujourd_hui: dernierVersement !== null && jourIndex(dernierVersement) === auj,
    volets,
  };
}
