import "./clipboard.ts";
import { useDiscreet } from "./discret.ts";
import { useShellWindowTheme } from "./shellTheme.ts";
import { useTheme } from "./theme.ts";
import { useShellWheelZoom } from "./shellWheel.ts";
import { Fragment, StrictMode, Suspense, useEffect, useState } from "react";
import { TooltipLayer } from "./components/Tooltip.tsx";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Navigate, Route, Routes, useLocation } from "react-router";
import { Toaster } from "sonner";
import { AskHost } from "./components/Ask.tsx";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { adoptRegion, region } from "./region.ts";
import { ErrorBoundary } from "./components/ErrorBoundary.tsx";
import { api, identityFromServer, useMe } from "./api.ts";
import { adoptBrands, useBrands } from "./api-brands.ts";
import { adoptData, appLang, applyLang, hasData } from "./i18n.ts";
import { claimOfflineCache, clearOfflineCache, OfflineBanner, OfflineProvider } from "./offline.tsx";
import { Layout } from "./components/Layout.tsx";
import { UpdateWatch } from "./components/UpdateNotice.tsx";
import { OpsSection } from "./components/OpsSection.tsx";
import { Spinner } from "./components/ui.tsx";
import { Enroll, Login } from "./pages/Auth.tsx";
import { Authorize } from "./pages/Authorize.tsx";
import { OpenApp } from "./pages/OpenApp.tsx";
import { Privacy, Terms } from "./pages/Legal.tsx";
import { Home } from "./pages/Home.tsx";
import {
  Agenda,
  Assistant,
  Budget,
  Compare,
  Crypto,
  Documents,
  Goals,
  Import,
  Income,
  LoanDetail,
  Manual,
  Month,
  Onboarding,
  preloadScreens,
  Projections,
  Properties,
  PropertyDetail,
  Retirement,
  Settings,
  Taxes,
  Triage,
  Wealth, Balances } from "./screens.tsx";

/** `bare` : écran hors de la coquille de l'appli (la présentation de bienvenue) — rien ne s'affiche en attendant. */
function RequireAuth({ children, bare = false }: { children: React.ReactNode; bare?: boolean }) {
  const me = useMe();
  const location = useLocation();
  // isPending (et non isLoading) : pendant la restauration des données gardées sur l'appareil, la requête
  // attend sans charger ; conclure « pas connecté » à ce moment renvoyait à tort vers la connexion.
  // L'identité vient-elle du serveur (lue depuis l'ouverture de cette page), ou d'une copie gardée sur l'appareil ?
  // (`dataUpdatedAt` est lu pour que l'écran soit rendu de nouveau quand une lecture arrive, même identique à la copie.)
  const fresh = me.dataUpdatedAt > 0 && identityFromServer();
  // Langue choisie par le membre (sur cet appareil ou un autre) : adoptée ici dès qu'elle vient du serveur, pas d'une copie gardée sur l'appareil.
  const language = fresh ? me.data?.user?.language : null;
  // Données gardées sur l'appareil : elles appartiennent au membre connecté ; un autre membre les fait effacer.
  const qc = useQueryClient();
  const memberId = fresh ? (me.data?.user?.id ?? null) : null;
  useEffect(() => {
    if (
      claimOfflineCache(memberId, () => {
        clearOfflineCache();
        qc.removeQueries({ predicate: (q) => q.queryKey[0] !== "me" });
      })
    )
      void qc.invalidateQueries();
  }, [memberId, qc]);
  useEffect(() => {
    if (language && language !== appLang()) applyLang(language);
  }, [language]);
  // Noms de catégories et de postes dans la langue de l'appli : rafraîchis à chaque ouverture ; s'ils changent,
  // les écrans sont remontés une fois (clé). Sans copie sur l'appareil, on attend le premier envoi plutôt que
  // d'afficher les noms en français puis de les remplacer.
  const signedIn = !!me.data?.user;
  const names = useQuery({ queryKey: ["i18n-data"], queryFn: () => api<{ names: Record<string, string> }>("/i18n/data"), staleTime: 10 * 60_000, enabled: signedIn });
  const [version, setVersion] = useState(0);
  useEffect(() => {
    if (names.data && adoptData(names.data.names)) setVersion((v) => v + 1);
  }, [names.data]);
  // Enseignes du foyer : confiées au référentiel des marques dès qu'elles arrivent ; les logos déjà affichés se
  // redessinent d'eux-mêmes (pas besoin de remonter les écrans).
  const brands = useBrands(signedIn);
  useEffect(() => {
    if (brands.data) adoptBrands(brands.data.brands);
  }, [brands.data]);
  if (me.isPending) return bare ? null : <Spinner />;
  if (!me.data?.user) return <Navigate to="/connexion" replace state={{ from: location.pathname }} />;
  // Première connexion d'un membre : la présentation de bienvenue d'abord. Décidé sur une identité qui vient du
  // serveur, jamais sur la copie gardée par l'appareil (il a pu finir la présentation sur un autre).
  if (!bare && fresh && me.data.user.welcome) return <Navigate to="/bienvenue" replace />;
  if (appLang() !== "fr" && !hasData() && names.isPending) return bare ? null : <Spinner />;
  // Pays, devise et fuseau du foyer : adoptés avant d'afficher un montant ; les écrans sont remontés s'ils changent (clé).
  adoptRegion(me.data.user.region);
  const { currency, timeZone, country } = region();
  return <Fragment key={`${version}:${country}:${currency}:${timeZone}`}>{children}</Fragment>;
}

function App() {
  // Mode discret : les montants sont formatés partout par `money()` — rendre l'appli de nouveau les réécrit tous.
  const discreet = useDiscreet();
  // Le thème choisi, et celui du système en mode « auto », suivi en direct — ici, pour tout écran : celui de la
  // connexion le suit comme les autres (posé dans la coquille seule, il y restait tel qu'à son chargement).
  useTheme();
  // Dans l'appli pour Windows, la fenêtre prend le clair ou le sombre de Pécule : dit ici, pour tout écran.
  useShellWindowTheme();
  useShellWheelZoom();
  return (
    <Routes key={discreet ? "discret" : "lisible"}>
      <Route path="/connexion" element={<Login />} />
      <Route path="/inscription" element={<Enroll />} />
      <Route path="/autoriser" element={<Authorize />} />
      {/* L'accord qui fait entrer la fenêtre de l'appli de bureau, donné dans le navigateur (`WINDOW_LOGIN_PATH`). */}
      <Route path="/ouvrir-appli" element={<OpenApp />} />
      {/* Pages publiques : lisibles sans connexion. */}
      <Route path="/confidentialite" element={<Privacy />} />
      <Route path="/conditions" element={<Terms />} />
      {/* Présentation de bienvenue : plein écran, hors de la coquille de l'appli. */}
      <Route
        path="/bienvenue"
        element={
          <RequireAuth bare>
            <Suspense fallback={null}>
              <Onboarding />
            </Suspense>
          </RequireAuth>
        }
      />
      <Route
        element={
          <RequireAuth>
            <Layout />
            {/* Une version plus récente, dite une fois à qui n'est pas sur l'accueil (components/UpdateNotice.tsx). */}
            <UpdateWatch />
          </RequireAuth>
        }
      >
        <Route index element={<Home />} />
        {/* Opérations | Factures : le même élément aux deux adresses, pour que rien ne soit démonté de l'une à l'autre. */}
        <Route path="operations" element={<OpsSection />} />
        <Route path="tri" element={<Triage />} />
        <Route path="comparer" element={<Compare />} />
        <Route path="objectifs" element={<Goals />} />
        <Route path="factures" element={<OpsSection />} />
        <Route path="mois" element={<Month />} />
        <Route path="patrimoine" element={<Wealth />} />
        <Route path="patrimoine/crypto" element={<Crypto />} />
        <Route path="credits" element={<Navigate to="/patrimoine" replace />} />
        <Route path="credits/:id" element={<LoanDetail />} />
        <Route path="budget" element={<Budget />} />
        <Route path="soldes" element={<Balances />} />
        <Route path="immobilier" element={<Properties />} />
        <Route path="immobilier/:id" element={<PropertyDetail />} />
        <Route path="impots" element={<Taxes />} />
        <Route path="retraite" element={<Retirement />} />
        <Route path="revenus" element={<Income />} />
        <Route path="projections" element={<Projections />} />
        <Route path="documents" element={<Documents />} />
        <Route path="echeancier" element={<Agenda />} />
        <Route path="importer" element={<Import />} />
        <Route path="reglages" element={<Settings />} />
        <Route path="reglages/:groupe" element={<Settings />} />
        <Route path="manuel" element={<Manual />} />
        <Route path="manuel/:id" element={<Manual />} />
        <Route path="assistant" element={<Assistant />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <OfflineProvider>
      <BrowserRouter>
        <ErrorBoundary>
          <App />
        </ErrorBoundary>
      </BrowserRouter>
      <OfflineBanner />
      <Toaster position="top-center" richColors />
      <AskHost />
      <TooltipLayer />
    </OfflineProvider>
  </StrictMode>,
);

// Écrans préchargés quand l'appareil est au repos : le premier passage sur un écran reste instantané.
preloadScreens();

if ("serviceWorker" in navigator && import.meta.env.PROD) {
  navigator.serviceWorker.register("/sw.js").catch(() => {});
}
