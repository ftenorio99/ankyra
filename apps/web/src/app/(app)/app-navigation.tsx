"use client";

import { usePathname } from "next/navigation";
import { Navigation, type NavigationItem } from "../../components";

export const NAVIGATION_ITEMS: NavigationItem[] = [
  { href: "/", label: "Hoje" },
  { href: "/carteira", label: "Carteira" },
  { href: "/plano", label: "Plano" },
  { href: "/sinais", label: "Sinais" },
  { href: "/aprender", label: "Aprender" },
];

/** Item ativo da rota atual: "/" só na própria Hoje; os demais valem também nas sub-rotas. */
export function activeHrefFor(pathname: string): string | undefined {
  return NAVIGATION_ITEMS.find(({ href }) =>
    href === "/"
      ? pathname === "/"
      : pathname === href || pathname.startsWith(`${href}/`),
  )?.href;
}

export function AppNavigation() {
  const pathname = usePathname();
  return (
    <Navigation items={NAVIGATION_ITEMS} activeHref={activeHrefFor(pathname)} />
  );
}
