import Link from "next/link";
import { Brand } from "./brand";
import { SiteFooter } from "./site-footer";

export function PublicShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="public-page">
      <header className="public-header no-print">
        <div className="public-header-inner">
          <Link href="/events" aria-label="Pase Central · inicio">
            <Brand />
          </Link>
          <nav aria-label="Navegación pública">
            <Link href="/quienes-somos">Quiénes somos</Link>
            <Link className="btn primary" href="/events">
              Ver eventos
            </Link>
          </nav>
        </div>
      </header>
      {children}
      <SiteFooter />
    </div>
  );
}
