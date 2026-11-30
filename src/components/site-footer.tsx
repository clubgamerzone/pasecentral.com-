import Link from "next/link";
import { Brand } from "./brand";
import { COMPANY } from "@/lib/brand";

export function SiteFooter() {
  return (
    <footer
      className="site-footer no-print"
      aria-label="Información de Pase Central"
    >
      <div className="site-footer-inner">
        <div className="site-footer-intro">
          <Link href="/events" aria-label="Pase Central · inicio">
            <Brand />
          </Link>
          <p>
            Tiquetes físicos y digitales para conectar personas, eventos y
            experiencias.
          </p>
          <p className="site-footer-company">
            Un producto de{" "}
            <a href={COMPANY.website} target="_blank" rel="noreferrer">
              {COMPANY.name}
            </a>
            .
          </p>
        </div>
        <nav aria-label="Conoce la plataforma">
          <h2>Conócenos</h2>
          <Link href="/quienes-somos">Quiénes somos</Link>
          <Link href="/quienes-somos#preguntas">Ayuda para compradores</Link>
          <Link href="/quienes-somos#organizadores">
            Soluciones para organizadores
          </Link>
          <Link href="/events">Agenda de eventos</Link>
        </nav>
        <nav aria-label="Contacto y condiciones">
          <h2>Hablemos con claridad</h2>
          <a href={`mailto:${COMPANY.email}`}>{COMPANY.email}</a>
          <Link href="/terms">Condiciones de uso y compra</Link>
          <Link href="/privacy">Privacidad y datos</Link>
        </nav>
      </div>
      <div className="site-footer-bottom">
        <span>
          ©{" "}
          {new Intl.DateTimeFormat("es-CO", {
            year: "numeric",
            timeZone: "America/Bogota",
          }).format(new Date())}{" "}
          {COMPANY.name}. Pase Central.
        </span>
        <span>
          La información y las condiciones de cada evento forman parte de tu
          compra.
        </span>
      </div>
    </footer>
  );
}
