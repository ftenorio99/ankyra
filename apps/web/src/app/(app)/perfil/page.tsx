import { ActionLink, Section } from "../../../components";
import { loadSessionApiKeys } from "../../../server/api-keys/session-keys";
import { loadSessionPreferences } from "../../../server/preferences/session-preferences";
import { SignOutButton } from "../sign-out-button";
import screen from "../screen.module.css";
import { ApiKeysSection } from "./api-keys-section";
import { PlanPreferencesForm } from "./plan-preferences-form";
import { PERFIL_TEXT } from "./perfil-text";
import { ThemeSettings } from "./theme-settings";

export const metadata = { title: PERFIL_TEXT.title };

/** Perfil (`/perfil`): tema, plano, chaves de API, metodologia, Open Finance, avisos e saída. */
export default async function ProfilePage() {
  const prefs = await loadSessionPreferences();
  const apiKeys = await loadSessionApiKeys();
  return (
    <>
      <h1 className={screen.label}>{PERFIL_TEXT.heading}</h1>

      <Section label="Tema">
        <ThemeSettings
          initial={prefs.theme === "system" ? undefined : prefs.theme}
        />
      </Section>

      <Section label={PERFIL_TEXT.planLegend}>
        <PlanPreferencesForm
          initial={{
            defaultContributionCents: prefs.defaultContributionCents,
            reserveCents: prefs.reserveCents,
            minOrderCents: prefs.minOrderCents,
            roundLotCents: prefs.roundLotCents,
          }}
        />
      </Section>

      <Section label={PERFIL_TEXT.apiKeysLegend}>
        <ApiKeysSection initialKeys={apiKeys} />
      </Section>

      <Section label="Metodologia">
        <p
          className={screen.plain}
        >{`Metodologia ${prefs.methodologyVersion}`}</p>
      </Section>

      <Section label={PERFIL_TEXT.openFinanceLegend}>
        <ActionLink href="/perfil/eventos">
          {PERFIL_TEXT.webhookEvents}
        </ActionLink>
      </Section>

      <Section label="Avisos">
        <p className={screen.support}>{PERFIL_TEXT.notice}</p>
      </Section>

      <div className={screen.footer}>
        <SignOutButton />
      </div>
    </>
  );
}
