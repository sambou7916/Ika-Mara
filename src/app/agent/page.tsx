"use client";

import Link from "next/link";
import { useLiveQuery } from "dexie-react-hooks";
import { db } from "@/lib/db/dexie";
import Icon from "@/components/ui/Icon";
import { formatMontant, libelleVolet } from "@/lib/utils/format";

const VOLETS = [
  { cle: "mara", nom: "Ika-Mara", detail: "Épargne", fond: "bg-mara", texte: "text-mara-dark" },
  { cle: "pari", nom: "Ika-Pari", detail: "Tontine", fond: "bg-pari", texte: "text-pari-dark" },
  { cle: "djourou", nom: "Ika-Djourou", detail: "Crédit", fond: "bg-djourou", texte: "text-djourou-dark" },
] as const;

export default function AgentHomePage() {
  // Récupération et calculs en temps réel depuis Dexie
  const data = useLiveQuery(async () => {
    // 1. Obtenir la date du jour (format YYYY-MM-DD local)
    const now = new Date();
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, "0");
    const day = String(now.getDate()).padStart(2, "0");
    const todayStr = `${year}-${month}-${day}`;

    // 2. Récupérer l'agent courant mémorisé
    const currentId =
      typeof window !== "undefined"
        ? localStorage.getItem("ika_current_agent")
        : null;

    let agent = null;
    if (currentId) {
      agent = await db.agentAuth.get(currentId.toUpperCase());
    }

    // 3. Récupérer toutes les opérations locales de l'agent pour aujourd'hui
    let ops = await db.operations.toArray();

    // Filtrer par date du jour
    ops = ops.filter((op) => op.date_operation === todayStr);

    // Filtrer par agent si identifié
    if (agent?.agentId) {
      ops = ops.filter(
        (op) => !op.agent_id || op.agent_id === agent.agentId
      );
    }

    // Retenir les dépôts valides (cotisations perçues)
    const depots = ops.filter(
      (op) =>
        (op.type === "depot" || op.type === "remboursement") &&
        op.statut !== "annulee"
    );

    // Somme totale collectée
    const totalCollecte = depots.reduce(
      (sum, op) => sum + (Number(op.montant) || 0),
      0
    );

    // Nombre de membres distincts servis aujourd'hui
    const membresDistincts = new Set(depots.map((op) => op.membre_id));
    const membresServis = membresDistincts.size;

    // Répartition par volet
    const totalMara = depots
      .filter((op) => op.volet === "mara")
      .reduce((sum, op) => sum + (Number(op.montant) || 0), 0);

    const totalPari = depots
      .filter((op) => op.volet === "pari")
      .reduce((sum, op) => sum + (Number(op.montant) || 0), 0);

    const totalDjourou = depots
      .filter((op) => op.volet === "djourou")
      .reduce((sum, op) => sum + (Number(op.montant) || 0), 0);

    // 4. Nombre d'opérations en attente dans l'outbox
    const pendingOutbox = await db.outbox.count();

    // 5. Total de membres dans le portefeuille local
    const totalMembres = await db.membres.count();

    // 6. Les 4 dernières opérations du jour pour l'historique direct
    const dernieresOps = [...ops]
      .sort((a, b) => b.cree_le.localeCompare(a.cree_le))
      .slice(0, 4);
    const membresOps = await db.membres.bulkGet(dernieresOps.map((op) => op.membre_id));

    return {
      agentNom: agent?.nom || "Agent de terrain",
      agentIdentifiant: agent?.identifiant || currentId || "AGT",
      totalCollecte,
      membresServis,
      totalMembres,
      pendingOutbox,
      totalOpsAujourdhui: depots.length,
      repartition: {
        mara: totalMara,
        pari: totalPari,
        djourou: totalDjourou,
      },
      dernieresOps: dernieresOps.map((op, i) => ({
        ...op,
        nomMembre: membresOps[i]
          ? `${membresOps[i]?.prenom} ${membresOps[i]?.nom}`
          : "Membre inconnu",
      })),
    };
  }, []);

  const todayFormatted = new Date().toLocaleDateString("fr-FR", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });

  const total = data?.totalCollecte ?? 0;
  const membresServis = data?.membresServis ?? 0;
  const pendingCount = data?.pendingOutbox ?? 0;
  const repartition = data?.repartition ?? { mara: 0, pari: 0, djourou: 0 };

  return (
    <div className="space-y-5">
      {/* 1. Salutation et date */}
      <div className="flex items-center justify-between gap-3 pt-1">
        <div className="min-w-0">
          <h1 className="truncate text-2xl font-bold text-gray-900">
            Bonjour, {data?.agentNom ? data.agentNom.split(" ")[0] : "Agent"}
          </h1>
          <p className="text-sm text-gray-600 first-letter:uppercase">{todayFormatted}</p>
        </div>
        <span className="shrink-0 rounded-full bg-primary-100 px-3 py-1 text-sm font-bold text-primary-800">
          {data?.agentIdentifiant || "AGT"}
        </span>
      </div>

      {/* 2. Total collecté aujourd'hui : l'information principale */}
      <section className="rounded-3xl bg-primary-900 p-5 text-white shadow-card-hover">
        <h2 className="text-sm font-medium text-primary-100">Total collecté aujourd&apos;hui</h2>
        <p className="mt-1 font-mono text-4xl font-bold leading-tight">{formatMontant(total)}</p>
        <dl className="mt-4 grid grid-cols-3 gap-3 border-t border-white/15 pt-3">
          <Chiffre libelle="Dépôts" valeur={data?.totalOpsAujourdhui ?? 0} />
          <Chiffre libelle="Servis" valeur={membresServis} />
          <Chiffre libelle="Mes membres" valeur={data?.totalMembres ?? 0} />
        </dl>
      </section>

      {/* 3. Actions rapides */}
      <div className="grid grid-cols-2 gap-3">
        <Link
          href="/agent/depot"
          className="flex min-h-[56px] items-center justify-center gap-2 rounded-2xl bg-accent-400 px-3 text-base font-bold text-primary-950 shadow-cta transition-transform active:scale-[0.98]"
        >
          <Icon name="plus" strokeWidth={2.5} />
          Dépôt
        </Link>
        <Link
          href="/agent/membres"
          className="flex min-h-[56px] items-center justify-center gap-2 rounded-2xl border border-gray-300 bg-white px-3 text-base font-bold text-gray-800 transition-transform active:scale-[0.98]"
        >
          <Icon name="search" />
          Chercher
        </Link>
      </div>

      {/* 4. État de synchronisation */}
      <Link
        href="/agent/synchro"
        className={`flex min-h-[56px] items-center gap-3 rounded-2xl border p-3.5 transition-transform active:scale-[0.99] ${
          pendingCount > 0
            ? "border-amber-300 bg-amber-50 text-amber-900"
            : "border-emerald-200 bg-emerald-50 text-emerald-900"
        }`}
      >
        <Icon name={pendingCount > 0 ? "clock" : "check"} className="h-6 w-6" strokeWidth={2} />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-bold">
            {pendingCount > 0
              ? `${pendingCount} dépôt${pendingCount > 1 ? "s" : ""} ou demande${pendingCount > 1 ? "s" : ""} à envoyer`
              : "Tout est envoyé au serveur"}
          </p>
          {pendingCount > 0 && <p className="text-xs">Toucher pour envoyer maintenant</p>}
        </div>
        <Icon name="chevronRight" />
      </Link>

      {/* 5. Répartition par volet : une ligne par volet, montant jamais coupé */}
      <section className="space-y-2">
        <h2 className="text-base font-bold text-gray-900">Par volet</h2>
        <ul className="divide-y divide-gray-100 rounded-2xl border border-gray-200 bg-white px-4">
          {VOLETS.map((v) => {
            const montant = repartition[v.cle];
            const part = total > 0 ? Math.round((montant / total) * 100) : 0;
            return (
              <li key={v.cle} className="py-3">
                <div className="flex items-baseline justify-between gap-3">
                  <p className="text-sm">
                    <span className={`font-bold ${v.texte}`}>{v.nom}</span>{" "}
                    <span className="text-gray-600">{v.detail}</span>
                  </p>
                  <p className="whitespace-nowrap font-mono text-base font-bold text-gray-900">
                    {formatMontant(montant)}
                  </p>
                </div>
                <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-gray-100" aria-hidden="true">
                  <div className={`h-full rounded-full ${v.fond}`} style={{ width: `${part}%` }} />
                </div>
              </li>
            );
          })}
        </ul>
      </section>

      {/* 6. Derniers mouvements, avec le nom du membre */}
      {data?.dernieresOps && data.dernieresOps.length > 0 && (
        <section>
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-gray-900">Derniers mouvements</h2>
            <Link
              href="/agent/journal"
              className="-mr-2 flex min-h-[44px] items-center px-2 text-sm font-semibold text-primary-700"
            >
              Voir tout
            </Link>
          </div>

          <ul className="divide-y divide-gray-100 overflow-hidden rounded-2xl border border-gray-200 bg-white">
            {data.dernieresOps.map((op) => (
              <li key={op.id}>
                <Link
                  href={`/agent/recu?id=${op.id}`}
                  className="flex min-h-[60px] items-center justify-between gap-3 px-4 py-2.5 active:bg-gray-50"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-gray-900">{op.nomMembre}</p>
                    <p className="text-xs text-gray-600">
                      {libelleVolet(op.volet)}
                      {op.jours_couverts > 1 ? ` · ${op.jours_couverts} jours` : ""}
                      {op.statut === "annulee" ? " · annulé" : ""}
                    </p>
                  </div>
                  <p className="whitespace-nowrap font-mono text-sm font-bold text-gray-900">
                    {op.type === "retrait" ? "−" : "+"}
                    {formatMontant(op.montant)}
                  </p>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function Chiffre({ libelle, valeur }: { libelle: string; valeur: number }) {
  return (
    <div className="flex flex-col-reverse">
      <dt className="text-xs text-primary-100">{libelle}</dt>
      <dd className="font-mono text-lg font-bold">{valeur}</dd>
    </div>
  );
}
