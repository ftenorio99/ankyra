import type { ReactNode } from "react";
import { Header } from "../../components";
import { formatCompetence } from "../../lib/format";
import { alvoOf } from "../../server/plan/simulation";
import { AppNavigation } from "./app-navigation";
import { ServiceWorkerRegistration } from "../../components/ServiceWorkerRegistration/ServiceWorkerRegistration";
import styles from "./layout.module.css";

/** Casca das telas autenticadas: cabeçalho, conteúdo e navegação principal. */
export default function AppLayout({ children }: { children: ReactNode }) {
  const period = formatCompetence(alvoOf(new Date()));
  return (
    <div className={styles.shell}>
      <div className={styles.header}>
        <Header appName="Ankyra" href="/perfil" period={period} />
      </div>
      <main className={styles.content}>{children}</main>
      <div className={styles.navigation}>
        <AppNavigation />
      </div>
      <ServiceWorkerRegistration />
    </div>
  );
}
