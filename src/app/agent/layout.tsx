"use client";

import { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import Link from "next/link";
import { initSync } from "@/lib/sync/engine";
import { getLocalAuth } from "@/lib/db/dexie";
import SyncBadge from "@/components/SyncBadge";
import Icon, { type IconName } from "@/components/ui/Icon";

/**
 * Layout agent — mobile-first.
 * 
 * - En-tête avec marque et composant SyncBadge
 * - Navigation du bas partagée : Accueil, Membres, Dépôt, Journal, Plus
 * - Moteur de synchronisation initialisé
 */
export default function AgentLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const isConnexionPage = pathname === "/agent/connexion";
  // Session agent locale vérifiée (portefeuille présent sur l'appareil)
  const [agentPret, setAgentPret] = useState(false);

  useEffect(() => {
    if (isConnexionPage) return;
    let actif = true;

    async function verifierSessionAgent() {
      let identifiant: string | null = null;
      try {
        identifiant = localStorage.getItem("ika_current_agent");
      } catch {
        identifiant = null;
      }
      const auth = identifiant ? await getLocalAuth(identifiant) : undefined;
      if (!actif) return;

      // Pas d'agent connecté sur cet appareil (ex. : aperçu depuis l'admin) :
      // sans portefeuille local, aucun membre ni dépôt n'est possible.
      if (!auth || auth.isBlocked) {
        router.replace("/agent/connexion");
        return;
      }
      setAgentPret(true);
      void initSync();
    }

    void verifierSessionAgent();
    return () => {
      actif = false;
    };
  }, [isConnexionPage, router]);

  if (isConnexionPage) {
    return <div className="min-h-screen bg-primary-950">{children}</div>;
  }

  if (!agentPret) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50">
        <p className="text-sm font-medium text-slate-500">Vérification de la session agent…</p>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-col bg-slate-50 text-gray-900">
      {/* En-tête mobile */}
      <header className="sticky top-0 z-30 bg-primary-900 safe-top">
        <div className="mx-auto flex h-14 max-w-lg items-center justify-between px-4">
          <Link href="/agent" className="flex min-h-[44px] items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-accent-400 text-xs font-extrabold text-primary-950 shadow-sm">
              IM
            </span>
            <span className="text-base font-bold tracking-tight text-white">
              IKA-MARA
            </span>
          </Link>

          <SyncBadge />
        </div>
      </header>

      {/* Contenu principal */}
      <main className="mx-auto w-full max-w-lg flex-1 px-4 pt-3 pb-[calc(6.5rem+env(safe-area-inset-bottom,0px))]">
        {children}
      </main>

      {/* Barre de navigation du bas partagée : Accueil, Membres, Dépôt, Journal, Plus */}
      <nav
        aria-label="Navigation principale"
        className="fixed bottom-0 left-0 right-0 z-40 border-t border-gray-200 bg-white safe-bottom"
      >
        <div className="mx-auto grid h-[68px] max-w-lg grid-cols-5 px-1">
          <NavTab href="/agent" label="Accueil" icon="home" isActive={pathname === "/agent"} />
          <NavTab
            href="/agent/membres"
            label="Membres"
            icon="users"
            isActive={pathname.startsWith("/agent/membres") || pathname.startsWith("/agent/fiche")}
          />
          <NavTab
            href="/agent/depot"
            label="Dépôt"
            icon="plus"
            isActive={pathname.startsWith("/agent/depot")}
            highlight
          />
          <NavTab
            href="/agent/journal"
            label="Journal"
            icon="journal"
            isActive={pathname.startsWith("/agent/journal")}
          />
          <NavTab
            href="/agent/plus"
            label="Plus"
            icon="menu"
            isActive={["/agent/plus", "/agent/compte", "/agent/aide", "/agent/synchro", "/agent/demandes"].some(
              (p) => pathname.startsWith(p)
            )}
          />
        </div>
      </nav>
    </div>
  );
}

function NavTab({
  href,
  label,
  icon,
  isActive,
  highlight = false,
}: {
  href: string;
  label: string;
  icon: IconName;
  isActive: boolean;
  highlight?: boolean;
}) {
  const pastille = highlight
    ? "bg-accent-400 text-primary-950"
    : isActive
      ? "bg-primary-100 text-primary-800"
      : "text-gray-600";

  return (
    <Link
      href={href}
      aria-current={isActive ? "page" : undefined}
      className={`flex flex-col items-center justify-center gap-0.5 text-xs active:opacity-70 ${
        isActive ? "font-bold text-primary-800" : "font-medium text-gray-600"
      }`}
    >
      <span className={`flex h-8 w-14 items-center justify-center rounded-full ${pastille}`}>
        <Icon name={icon} className="h-6 w-6" strokeWidth={highlight ? 2.5 : isActive ? 2 : 1.75} />
      </span>
      {label}
    </Link>
  );
}
