import { PublicShell } from "@/components/public-shell";
import { COMPANY } from "@/lib/brand";
export const dynamic = "force-dynamic";
export default function Terms() {
  return (
    <PublicShell>
      <main className="content legal-content">
        <a href="/events" className="link">
          Volver a eventos
        </a>
        <section className="panel" style={{ marginTop: 30 }}>
          <h1>Condiciones de compra</h1>
          <h2>Cuenta y uso de entradas</h2>
          <p>
            Al crear una cuenta aceptas el uso de tu información declarada para
            operar la plataforma y elaborar estadísticas del público. Puedes
            elegir no informar género y omitir la edad. La edad mínima se indica
            en cada evento; la declaración de perfil no sustituye la
            verificación en el ingreso.
          </p>
          <p>
            Los regalos y transferencias deben aceptarse con una cuenta de
            correo confirmado en un plazo de 7 días desde su creación; mientras
            esperan aceptación no autorizan ingreso. Si se rechazan, cancelan o
            vencen, las entradas vigentes vuelven al remitente. Aceptar cambia
            el titular y renueva el QR; los códigos anteriores dejan de servir.
          </p>
          <p>
            Eliminar tu cuenta es irreversible: se anulan tus entradas propias
            sin usar, no se realiza una devolución automática y se conserva el
            historial de ventas y auditoría. Las entradas transferidas y ya
            aceptadas por otra persona siguen siendo de ella. El último
            administrador debe asignar otro antes de eliminarse; se deben cerrar
            cajas y resolver archivos de eventos bajo su propiedad.
          </p>
          <p style={{ whiteSpace: "pre-wrap" }}>
            {process.env.PURCHASE_TERMS ??
              "Cada entrada es un pase de acceso para la actividad, localidad y condiciones adquiridas. Consulta la ficha del evento, sus restricciones y el valor total antes de pagar. Una reserva no equivale a una entrada confirmada: los pagos online requieren verificación del proveedor. Reimprimir o descargar otra copia no genera un ingreso adicional. Para cambios, cancelaciones o devoluciones, consulta las condiciones aplicables a tu compra y comunica el caso al organizador; una solicitud de soporte no confirma por sí sola una devolución bancaria."}
          </p>
          <h2>La plataforma y la atención de tu consulta</h2>
          <p>
            Pase Central es un producto de {COMPANY.name}. El organizador es
            quien define y gestiona la actividad ofrecida; la plataforma
            facilita las herramientas de venta, emisión y validación. Para
            orientación sobre el uso de Pase Central, escribe a{" "}
            <a className="link" href={`mailto:${COMPANY.email}`}>
              {COMPANY.email}
            </a>
            . Si tu consulta corresponde a una compra, incluye el evento y la
            referencia de la orden para ayudar a identificarla. No incluyas
            contraseñas, códigos de verificación ni datos completos de tarjeta.
          </p>
        </section>
      </main>
    </PublicShell>
  );
}
