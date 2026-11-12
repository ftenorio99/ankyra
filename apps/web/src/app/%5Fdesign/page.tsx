import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { parseTheme, THEME_COOKIE } from "../../lib/theme";
import { Showcase } from "./showcase";

export const dynamic = "force-dynamic";

/** `/_design`: vitrine dos componentes, só em desenvolvimento (404 em produção). */
export default async function DesignPage() {
  if (process.env.NODE_ENV === "production") {
    notFound();
  }
  const theme = parseTheme((await cookies()).get(THEME_COOKIE)?.value);
  return <Showcase theme={theme} />;
}
