import { PublicShell } from "@/components/public-shell";
import { COMPANY } from "@/lib/brand";
export const dynamic = "force-dynamic";
export default function Privacy() {
  return (
    <PublicShell>
      <main className="content legal-content">
        <a href="/events" className="link">
          Volver a eventos
        </a>
        <section className="panel" style={{ marginTop: 30 }}>
          <h1>Aviso de privacidad</h1>
          <p>
            El género de cuenta puede indicarse como “Prefiero no responder”; el
            rango de edad es opcional. Para una entrada propia se guarda una
            copia estadística de esos datos al comprar. No se copian a todos los
            acompañantes. El destinatario de un regalo o transferencia acepta
            con su identidad verificada; si recibe varias entradas, sus datos
            describen solo la primera.
          </p>
          <p>
            Los datos declarados son información personal protegida. No pedimos
            documentos ni fechas de nacimiento para los análisis. El perfil se
            elimina al cerrar la cuenta y las entradas propias sin usar quedan
            anuladas. Se conserva historial de ventas, pagos y auditoría; no se
            promete borrar todos los registros financieros. Los reportes de
            audiencia muestran agregados a gestores autorizados.
          </p>
          <p style={{ whiteSpace: "pre-wrap" }}>
            {process.env.PRIVACY_TEXT ??
              "Pase Central es un producto de ClubGamerZone. La plataforma utiliza información de cuenta y contacto para administrar el acceso a la cuenta, gestionar compras, entregar entradas y apoyar el control de ingreso. Los QR y enlaces de entrega permiten consultar o utilizar entradas y deben conservarse de forma privada. La información que un organizador utilice para su propia actividad debe consultarse también con ese organizador."}
          </p>
          <h2>Consultas sobre tus datos</h2>
          <p>
            Para consultas o solicitudes de acceso, actualización, rectificación
            o supresión de información de tu cuenta, o sobre una autorización de
            tratamiento, escribe a {COMPANY.name} en{" "}
            <a className="link" href={`mailto:${COMPANY.email}`}>
              {COMPANY.email}
            </a>
            . Indica el correo de tu cuenta y describe la solicitud. Podemos
            necesitar verificar tu identidad para proteger la información. La
            atención de una solicitud debe considerar los registros que deban
            conservarse; eliminar la cuenta no borra automáticamente todo el
            historial de operaciones.
          </p>
          <p style={{ marginTop: 20 }}>
            Si eliges facilitar datos opcionales de asistentes, se guardan
            género y rango de edad por entrada para elaborar estadísticas
            agregadas del evento. No pedimos fecha de nacimiento ni nombre del
            asistente para estos análisis. Omitir estos datos no afecta la
            compra ni concede permisos; los reportes están restringidos a
            administradores y organizadores autorizados.
          </p>
        </section>
      </main>
    </PublicShell>
  );
}
