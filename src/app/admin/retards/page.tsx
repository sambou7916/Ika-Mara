"use client";

import { Fragment, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { formatMontant, formatDate, libelleVolet } from "@/lib/utils/format";

interface VoletRetard {
  volet: string;
  montant_jour: number;
  dernier_versement: string | null;
  couvert_jusqu_au: string;
  jours_manques: number;
  montant_manque: number;
}

interface MembreRetard {
  membre_id: string;
  numero: string;
  prenom: string;
  nom: string;
  telephone: string | null;
  quartier: string | null;
  agent_id: string;
  agent_nom: string;
  agent_identifiant: string;
  cotisation_jour: number;
  jours_manques: number;
  montant_manque: number;
  dernier_versement: string | null;
  paye_aujourd_hui: boolean;
  hors_fenetre: boolean;
  volets: VoletRetard[];
}

interface AgentOption {
  id: string;
  nom: string;
  identifiant: string;
}

const SEUILS = [1, 2, 3, 5, 7];

/** Couleur selon la gravité (jours consécutifs sans versement). */
function styleJours(jours: number): string {
  if (jours >= 7) return "bg-rose-600 text-white";
  if (jours >= 4) return "bg-orange-500 text-white";
  if (jours >= 2) return "bg-amber-400 text-amber-950";
  if (jours === 1) return "bg-amber-100 text-amber-900";
  return "bg-emerald-100 text-emerald-800";
}

function ilYA(date: string | null, aujourdhui: string): string {
  if (!date) return "aucun versement";
  const jours = Math.round(
    (Date.parse(aujourdhui) - Date.parse(date.slice(0, 10))) / 86_400_000
  );
  if (jours <= 0) return "aujourd'hui";
  if (jours === 1) return "hier";
  return `il y a ${jours} jours`;
}

function normaliser(texte: string): string {
  return texte.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

export default function AdminRetardsPage() {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [membres, setMembres] = useState<MembreRetard[]>([]);
  const [agents, setAgents] = useState<AgentOption[]>([]);
  const [aujourdhui, setAujourdhui] = useState(new Date().toISOString().slice(0, 10));
  const [fenetre, setFenetre] = useState(120);

  const [seuil, setSeuil] = useState(2);
  const [agentFiltre, setAgentFiltre] = useState("");
  const [recherche, setRecherche] = useState("");
  const [ouvert, setOuvert] = useState<string | null>(null);

  const charger = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/retards", { cache: "no-store" });
      const json = await res.json();
      if (!json.success) throw new Error(json.error || "Erreur de chargement");
      setMembres(json.membres || []);
      setAgents(json.agents || []);
      setAujourdhui(json.aujourdhui);
      setFenetre(json.fenetre_jours || 120);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Erreur réseau");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void charger();
  }, []);

  // Membres de l'agent choisi (avant le seuil) : base des compteurs
  const membresAgent = useMemo(
    () => (agentFiltre ? membres.filter((m) => m.agent_id === agentFiltre) : membres),
    [membres, agentFiltre]
  );

  const enRetard = useMemo(() => {
    const q = normaliser(recherche.trim());
    return membresAgent.filter((m) => {
      if (m.jours_manques < seuil) return false;
      if (!q) return true;
      return normaliser(
        `${m.numero} ${m.prenom} ${m.nom} ${m.telephone ?? ""} ${m.quartier ?? ""}`
      ).includes(q);
    });
  }, [membresAgent, seuil, recherche]);

  const totaux = useMemo(() => {
    const concernes = membresAgent.filter((m) => m.jours_manques >= seuil);
    return {
      nombre: concernes.length,
      montant: concernes.reduce((s, m) => s + m.montant_manque, 0),
      payesAujourdhui: membresAgent.filter((m) => m.paye_aujourd_hui).length,
      total: membresAgent.length,
      graves: concernes.filter((m) => m.jours_manques >= 7).length,
    };
  }, [membresAgent, seuil]);

  // Synthèse par agent (au seuil choisi)
  const parAgent = useMemo(() => {
    return agents
      .map((a) => {
        const siens = membres.filter((m) => m.agent_id === a.id);
        const retard = siens.filter((m) => m.jours_manques >= seuil);
        return {
          ...a,
          membres: siens.length,
          enRetard: retard.length,
          montant: retard.reduce((s, m) => s + m.montant_manque, 0),
          joursMax: retard.reduce((mx, m) => Math.max(mx, m.jours_manques), 0),
          payesAujourdhui: siens.filter((m) => m.paye_aujourd_hui).length,
        };
      })
      .filter((a) => a.membres > 0)
      .sort((a, b) => b.enRetard - a.enRetard);
  }, [agents, membres, seuil]);

  const exporterCsv = () => {
    if (enRetard.length === 0) return;
    const entetes = [
      "Numéro",
      "Prénom",
      "Nom",
      "Téléphone",
      "Quartier",
      "Agent",
      "Cotisation/jour",
      "Dernier versement",
      "Jours sans versement",
      "Montant manqué",
    ];
    const lignes = enRetard.map((m) =>
      [
        m.numero,
        m.prenom,
        m.nom,
        m.telephone ?? "",
        m.quartier ?? "",
        `${m.agent_identifiant} ${m.agent_nom}`,
        m.cotisation_jour,
        m.dernier_versement ?? "aucun",
        m.jours_manques,
        m.montant_manque,
      ].map((v) => `"${String(v).replace(/"/g, '""')}"`)
    );
    const csv = "﻿" + [entetes.join(";"), ...lignes.map((l) => l.join(";"))].join("\r\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8;" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `IKA-MARA_Retards_${aujourdhui}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      {/* En-tête */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <span className="inline-flex items-center rounded-md bg-amber-100 px-2.5 py-0.5 text-xs font-bold text-amber-900">
            Suivi des passages
          </span>
          <h1 className="mt-1 text-2xl font-bold text-gray-950 sm:text-3xl">Retards de versement</h1>
          <p className="mt-1 text-xs text-gray-500 sm:text-sm">
            Membres qui n&apos;ont rien versé depuis plusieurs jours de suite : l&apos;agent n&apos;est
            peut-être pas passé les voir.
          </p>
        </div>
        <div className="flex gap-2">
          <button
            onClick={() => void charger()}
            disabled={loading}
            className="rounded-xl border border-gray-300 bg-white px-3 py-2 text-xs font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-50"
          >
            {loading ? "Chargement…" : "Actualiser"}
          </button>
          <button
            onClick={exporterCsv}
            disabled={enRetard.length === 0}
            className="rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-800 hover:bg-emerald-100 disabled:opacity-40"
          >
            Exporter Excel (.csv)
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">{error}</div>
      )}

      {/* Filtres */}
      <div className="rounded-2xl border border-gray-200 bg-white p-4 shadow-xs">
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          <div>
            <span className="block text-xs font-semibold text-gray-600">Sans versement depuis au moins</span>
            <div className="mt-1 flex flex-wrap gap-1.5">
              {SEUILS.map((s) => (
                <button
                  key={s}
                  onClick={() => setSeuil(s)}
                  className={`rounded-full px-3 py-1.5 text-xs font-bold transition-colors ${
                    seuil === s
                      ? "bg-primary-800 text-white"
                      : "border border-gray-300 bg-white text-gray-700 hover:bg-gray-50"
                  }`}
                >
                  {s} jour{s > 1 ? "s" : ""}
                </button>
              ))}
            </div>
          </div>
          <div>
            <label htmlFor="agent" className="block text-xs font-semibold text-gray-600">
              Agent collecteur
            </label>
            <select
              id="agent"
              value={agentFiltre}
              onChange={(e) => setAgentFiltre(e.target.value)}
              className="mt-1 w-full rounded-xl border border-gray-300 bg-white px-3 py-2 text-xs"
            >
              <option value="">Tous les agents</option>
              {agents.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.nom} ({a.identifiant})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="recherche" className="block text-xs font-semibold text-gray-600">
              Rechercher membre
            </label>
            <input
              id="recherche"
              type="text"
              value={recherche}
              onChange={(e) => setRecherche(e.target.value)}
              placeholder="N°, nom, téléphone, quartier…"
              className="mt-1 w-full rounded-xl border border-gray-300 px-3 py-2 text-xs"
            />
          </div>
        </div>
      </div>

      {/* Cartes de synthèse */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-2xl bg-[#e04e2a] p-4 text-white">
          <p className="text-xs font-semibold uppercase tracking-wide text-white/80">En retard</p>
          <p className="mt-1 font-mono text-3xl font-bold">{totaux.nombre}</p>
          <p className="text-xs text-white/80">
            membre{totaux.nombre > 1 ? "s" : ""} · {seuil} jour{seuil > 1 ? "s" : ""} ou plus
          </p>
        </div>
        <div className="rounded-2xl bg-[#f6b93b] p-4 text-gray-950">
          <p className="text-xs font-semibold uppercase tracking-wide text-gray-800">Montant manqué</p>
          <p className="mt-1 font-mono text-2xl font-bold sm:text-3xl">{formatMontant(totaux.montant)}</p>
          <p className="text-xs text-gray-800">cotisations non encaissées</p>
        </div>
        <div className="rounded-2xl bg-[#121212] p-4 text-white">
          <p className="text-xs font-semibold uppercase tracking-wide text-white/70">7 jours et plus</p>
          <p className="mt-1 font-mono text-3xl font-bold">{totaux.graves}</p>
          <p className="text-xs text-white/70">cas à vérifier en priorité</p>
        </div>
        <div className="rounded-2xl bg-[#1e7b6e] p-4 text-white">
          <p className="text-xs font-semibold uppercase tracking-wide text-white/80">Payé aujourd&apos;hui</p>
          <p className="mt-1 font-mono text-3xl font-bold">
            {totaux.payesAujourdhui}
            <span className="text-base font-semibold text-white/70"> / {totaux.total}</span>
          </p>
          <p className="text-xs text-white/80">membres déjà encaissés</p>
        </div>
      </div>

      {/* Par agent */}
      {parAgent.length > 0 && (
        <div className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-xs">
          <div className="border-b border-gray-100 px-5 py-3">
            <h2 className="text-sm font-bold text-gray-900">Par agent</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-gray-200 bg-gray-50/75 font-semibold text-gray-600">
                  <th className="px-4 py-2.5">Agent</th>
                  <th className="px-4 py-2.5 text-right">Membres</th>
                  <th className="px-4 py-2.5 text-right">Payé aujourd&apos;hui</th>
                  <th className="px-4 py-2.5 text-right">En retard</th>
                  <th className="px-4 py-2.5 text-right">Retard le plus long</th>
                  <th className="px-4 py-2.5 text-right">Montant manqué</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {parAgent.map((a) => (
                  <tr
                    key={a.id}
                    onClick={() => setAgentFiltre(agentFiltre === a.id ? "" : a.id)}
                    className={`cursor-pointer hover:bg-gray-50 ${agentFiltre === a.id ? "bg-primary-50" : ""}`}
                  >
                    <td className="px-4 py-2.5">
                      <span className="font-bold text-gray-900">{a.nom}</span>
                      <span className="ml-1 font-mono text-gray-500">{a.identifiant}</span>
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono">{a.membres}</td>
                    <td className="px-4 py-2.5 text-right font-mono text-emerald-700">{a.payesAujourdhui}</td>
                    <td className="px-4 py-2.5 text-right font-mono font-bold text-rose-700">{a.enRetard}</td>
                    <td className="px-4 py-2.5 text-right">
                      {a.joursMax > 0 ? (
                        <span className={`rounded-full px-2 py-0.5 font-bold ${styleJours(a.joursMax)}`}>
                          {a.joursMax} j
                        </span>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono font-bold">{formatMontant(a.montant)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Liste des membres en retard */}
      <div className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-xs">
        <div className="border-b border-gray-100 px-5 py-3">
          <h2 className="text-sm font-bold text-gray-900">
            Membres sans versement depuis {seuil} jour{seuil > 1 ? "s" : ""} ou plus ({enRetard.length})
          </h2>
          <p className="text-xs text-gray-500">
            Aujourd&apos;hui n&apos;est pas compté : l&apos;agent peut encore passer. Un versement de
            plusieurs jours d&apos;avance couvre ces jours-là.
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-gray-200 bg-gray-50/75 font-semibold text-gray-600">
                <th className="px-4 py-2.5">N°</th>
                <th className="px-4 py-2.5">Membre</th>
                <th className="px-4 py-2.5">Agent</th>
                <th className="px-4 py-2.5">Dernier versement</th>
                <th className="px-4 py-2.5 text-center">Jours sans versement</th>
                <th className="px-4 py-2.5 text-right">Montant manqué</th>
                <th className="px-4 py-2.5 text-center">Fiche</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {loading && membres.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-gray-500">
                    Chargement…
                  </td>
                </tr>
              ) : enRetard.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-gray-500">
                    Aucun membre sans versement depuis {seuil} jour{seuil > 1 ? "s" : ""} ou plus.
                  </td>
                </tr>
              ) : (
                enRetard.map((m) => (
                  <Fragment key={m.membre_id}>
                    <tr
                      onClick={() => setOuvert(ouvert === m.membre_id ? null : m.membre_id)}
                      className="cursor-pointer hover:bg-gray-50"
                    >
                      <td className="px-4 py-2.5 font-mono font-bold text-gray-900">{m.numero}</td>
                      <td className="px-4 py-2.5">
                        <span className="font-bold text-gray-900">
                          {m.prenom} {m.nom}
                        </span>
                        <span className="block text-gray-500">
                          {m.telephone ? (
                            <a
                              href={`tel:${m.telephone}`}
                              onClick={(e) => e.stopPropagation()}
                              className="text-primary-700 hover:underline"
                            >
                              {m.telephone}
                            </a>
                          ) : (
                            "—"
                          )}
                          {m.quartier ? ` · ${m.quartier}` : ""}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-gray-800">
                        {m.agent_nom}
                        <span className="block font-mono text-gray-500">{m.agent_identifiant}</span>
                      </td>
                      <td className="px-4 py-2.5 whitespace-nowrap">
                        <span className="font-semibold text-gray-900">
                          {m.dernier_versement ? formatDate(m.dernier_versement) : "—"}
                        </span>
                        <span className="block text-gray-500">
                          {m.hors_fenetre ? `plus de ${fenetre} jours` : ilYA(m.dernier_versement, aujourdhui)}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-center">
                        <span
                          className={`inline-block min-w-[3.5rem] rounded-full px-2.5 py-1 font-mono text-sm font-bold ${styleJours(
                            m.jours_manques
                          )}`}
                        >
                          {m.hors_fenetre ? `${fenetre}+` : m.jours_manques} j
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono font-bold text-gray-900 whitespace-nowrap">
                        {formatMontant(m.montant_manque)}
                        <span className="block text-xs font-normal text-gray-500">
                          {formatMontant(m.cotisation_jour)} / jour
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-center">
                        <Link
                          href={`/admin/membres/${m.membre_id}`}
                          onClick={(e) => e.stopPropagation()}
                          className="rounded-lg border border-gray-200 bg-white px-2.5 py-1 font-semibold text-gray-700 hover:bg-gray-50"
                        >
                          Voir →
                        </Link>
                      </td>
                    </tr>
                    {ouvert === m.membre_id && (
                      <tr className="bg-gray-50/70">
                        <td colSpan={7} className="px-4 py-3">
                          <div className="flex flex-wrap gap-2">
                            {m.volets.map((v) => (
                              <div
                                key={v.volet}
                                className="rounded-xl border border-gray-200 bg-white px-3 py-2"
                              >
                                <p className="font-bold text-gray-900">{libelleVolet(v.volet)}</p>
                                <p className="text-gray-600">
                                  {formatMontant(v.montant_jour)} / jour · couvert jusqu&apos;au{" "}
                                  <strong>{formatDate(v.couvert_jusqu_au)}</strong>
                                </p>
                                <p className="text-gray-600">
                                  {v.jours_manques} jour{v.jours_manques > 1 ? "s" : ""} manqué
                                  {v.jours_manques > 1 ? "s" : ""} ·{" "}
                                  <strong>{formatMontant(v.montant_manque)}</strong>
                                </p>
                              </div>
                            ))}
                          </div>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
