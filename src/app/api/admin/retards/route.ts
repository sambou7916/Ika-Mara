import { type NextRequest, NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createServerSupabaseClient, createServiceRoleClient } from "@/lib/supabase/server";
import {
  calculerRetardMembre,
  dateDepuisIndex,
  jourIndex,
  type VersementRetard,
} from "@/lib/utils/retards";

export const dynamic = "force-dynamic";

/** Fenêtre d'historique examinée (au-delà : « plus de N jours »). */
const FENETRE_JOURS = 120;

/** Vérification du rôle admin */
async function checkAdmin(request: NextRequest) {
  const serviceRole = createServiceRoleClient();
  const clientSupabase = createServerSupabaseClient();

  const {
    data: { user },
  } = await clientSupabase.auth.getUser();

  let adminUser = user;
  if (!adminUser) {
    const authHeader = request.headers.get("authorization");
    if (authHeader?.startsWith("Bearer ")) {
      const { data } = await serviceRole.auth.getUser(authHeader.replace("Bearer ", ""));
      adminUser = data.user;
    }
  }
  if (!adminUser) return null;

  const { data: profile } = await serviceRole
    .from("profiles")
    .select("id, role, statut")
    .eq("id", adminUser.id)
    .single();

  if (!profile || profile.role !== "admin" || profile.statut !== "actif") return null;
  return { serviceRole };
}

/** Lit toutes les lignes d'une requête (PostgREST limite chaque réponse à 1000 lignes). */
async function toutesLesLignes<T>(
  construire: (de: number, a: number) => PromiseLike<{ data: T[] | null; error: unknown }>
): Promise<T[]> {
  const PAGE = 1000;
  const lignes: T[] = [];
  for (let de = 0; ; de += PAGE) {
    const { data, error } = await construire(de, de + PAGE - 1);
    if (error) throw error;
    lignes.push(...(data ?? []));
    if (!data || data.length < PAGE) return lignes;
  }
}

interface MembreLigne {
  id: string;
  numero: string;
  nom: string;
  prenom: string;
  telephone: string | null;
  quartier: string | null;
  agent_id: string;
  souscriptions: { volet: string; montant_jour: number; date_debut: string; statut: string }[];
}

interface OperationLigne {
  id: string;
  membre_id: string;
  volet: string;
  type: string;
  date_operation: string;
  jours_couverts: number | null;
  annule_ref: string | null;
}

/**
 * GET /api/admin/retards
 * Jours consécutifs sans versement pour chaque membre actif (suivi des passages
 * des agents). Le filtrage par seuil, agent et recherche se fait à l'écran.
 */
export async function GET(request: NextRequest) {
  try {
    const auth = await checkAdmin(request);
    if (!auth) {
      return NextResponse.json({ success: false, error: "Non autorisé" }, { status: 403 });
    }
    const supabase: SupabaseClient = auth.serviceRole;

    // Date du jour au Mali (UTC+0)
    const aujourdhui = new Date().toISOString().slice(0, 10);
    const debutFenetre = dateDepuisIndex(jourIndex(aujourdhui) - FENETRE_JOURS);

    const [{ data: agents }, { data: seuilRows }, membres, operations] = await Promise.all([
      supabase.from("profiles").select("id, nom, identifiant, statut").eq("role", "agent").order("nom"),
      supabase.from("parametres").select("cle, valeur").in("cle", ["seuil_retard_jours", "seuil_alerte_retard_jours"]),
      toutesLesLignes<MembreLigne>((de, a) =>
        supabase
          .from("membres")
          .select("id, numero, nom, prenom, telephone, quartier, agent_id, souscriptions(volet, montant_jour, date_debut, statut)")
          .eq("statut", "actif")
          .order("numero")
          .range(de, a)
      ),
      toutesLesLignes<OperationLigne>((de, a) =>
        supabase
          .from("operations")
          .select("id, membre_id, volet, type, date_operation, jours_couverts, annule_ref")
          .in("type", ["depot", "remboursement", "annulation"])
          .in("statut", ["validee", "en_attente"])
          .gte("date_operation", debutFenetre)
          .order("id")
          .range(de, a)
      ),
    ]);

    const valeurSeuil = (cle: string) => {
      const v = (seuilRows ?? []).find((r) => r.cle === cle)?.valeur;
      const n = Number(v);
      return Number.isInteger(n) && n > 0 ? n : null;
    };
    const seuil = valeurSeuil("seuil_retard_jours") ?? valeurSeuil("seuil_alerte_retard_jours") ?? 3;

    // Versements valides (hors versements annulés par écriture inverse)
    const annules = new Set(
      operations.filter((o) => o.type === "annulation" && o.annule_ref).map((o) => o.annule_ref as string)
    );
    const versementsParMembre = new Map<string, VersementRetard[]>();
    for (const o of operations) {
      if (o.type === "annulation" || annules.has(o.id)) continue;
      const liste = versementsParMembre.get(o.membre_id) ?? [];
      liste.push({ volet: o.volet, date_operation: o.date_operation, jours_couverts: o.jours_couverts });
      versementsParMembre.set(o.membre_id, liste);
    }

    const agentsParId = new Map((agents ?? []).map((a) => [a.id, a]));

    const lignes = membres
      .map((m) => {
        const souscriptions = (m.souscriptions ?? []).filter((s) => s.statut === "active");
        if (souscriptions.length === 0) return null;
        const r = calculerRetardMembre(souscriptions, versementsParMembre.get(m.id) ?? [], aujourdhui);
        const agent = agentsParId.get(m.agent_id);
        return {
          membre_id: m.id,
          numero: m.numero.trim(),
          prenom: m.prenom,
          nom: m.nom,
          telephone: m.telephone,
          quartier: m.quartier,
          agent_id: m.agent_id,
          agent_nom: agent?.nom ?? "—",
          agent_identifiant: agent?.identifiant ?? "—",
          cotisation_jour: souscriptions.reduce((s, x) => s + x.montant_jour, 0),
          jours_manques: r.jours_manques,
          montant_manque: r.montant_manque,
          dernier_versement: r.dernier_versement,
          paye_aujourd_hui: r.paye_aujourd_hui,
          hors_fenetre: r.dernier_versement === null && r.jours_manques >= FENETRE_JOURS,
          volets: r.volets,
        };
      })
      .filter((l): l is NonNullable<typeof l> => l !== null)
      .sort((a, b) => b.jours_manques - a.jours_manques || a.numero.localeCompare(b.numero));

    return NextResponse.json({
      success: true,
      aujourdhui,
      seuil,
      fenetre_jours: FENETRE_JOURS,
      agents: (agents ?? []).map((a) => ({ id: a.id, nom: a.nom, identifiant: a.identifiant })),
      membres: lignes,
    });
  } catch (err: unknown) {
    console.error("[Admin Retards GET] Erreur :", err);
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : "Erreur serveur" },
      { status: 500 }
    );
  }
}
