import Link from "next/link";
import styles from "./Navigation.module.css";

export type NavigationItem = { href: string; label: string };

export function Navigation({
  items,
  activeHref,
}: {
  items: NavigationItem[];
  activeHref?: string;
}) {
  return (
    <nav className={styles.nav} aria-label="Principal">
      <ul className={styles.list}>
        {items.map((item) => {
          const active = item.href === activeHref;
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                className={
                  active ? `${styles.link} ${styles.active}` : styles.link
                }
                aria-current={active ? "page" : undefined}
              >
                {item.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
