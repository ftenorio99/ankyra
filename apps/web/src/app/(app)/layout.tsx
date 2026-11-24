import type { ReactNode } from "react";
import { Header } from "../../components";
import { EXAMPLE_COMPETENCE } from "../../example-data";
import { formatCompetence } from "../../lib/format";
import { AppNavigation } from "./app-navigation";
import { ServiceWorkerRegistration } from "../../components/ServiceWorkerRegistration/ServiceWorkerRegistration";
import styles from "./layout.module.css";

/** Casca das telas autenticadas: cabeçalho, conteúdo e navegação principal. */
export default function AppLayout({ children }: { children: ReactNode }) {
  return (
    <div className={styles.shell}>
      <div className={styles.header}>
        <Header
          appName="Ankyra"
          href="/perfil"
          period={formatCompetence(EXAMPLE_COMPETENCE)}
        />
      </div>
      <main className={styles.content}>{children}</main>
      <div className={styles.navigation}>
        <AppNavigation />
      </div>
      <ServiceWorkerRegistration />
    </div>
  );
}
