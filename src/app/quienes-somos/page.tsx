import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowUpRight,
  CalendarDays,
  CarFront,
  Check,
  CreditCard,
  Mail,
  MapPin,
  ScanLine,
  Ticket,
  Users,
} from "lucide-react";
import { PublicShell } from "@/components/public-shell";
import { BrandMark } from "@/components/brand";
import { COMPANY } from "@/lib/brand";
import { appUrl } from "@/lib/config";
import { publicSearchRobots } from "@/lib/search-indexing";

const description =
  "Pase Central es un producto de ClubGamerZone para la venta física y digital de tiquetes y la gestión de accesos. Conoce quiénes somos, cómo funciona y cómo recibir ayuda.";
export const metadata: Metadata = {
  robots: publicSearchRobots(),
  title: "Quiénes somos | Pase Central · ClubGamerZone",
  description,
  alternates: { canonical: new URL("/quienes-somos", appUrl()).href },
  openGraph: {
    title: "Pase Central, un producto de ClubGamerZone",
    description,
    type: "website",
    locale: "es_CO",
    images: [
      {
        url: new URL("/brand/pase-central-social.png", appUrl()).href,
        width: 1200,
        height: 630,
        alt: "Pase Central · Un producto de ClubGamerZone",
      },
    ],
  },
};

const uses = [
  {
    icon: CalendarDays,
    title: "Fiestas, conciertos y festivales",
    body: "Preventa digital, atención en taquilla y validación de entradas para acompañar la operación desde que se anuncia el evento hasta que llegan sus asistentes.",
  },
  {
    icon: Users,
    title: "Ferias, encuentros y experiencias",
    body: "Tiquetes para actividades culturales, deportivas, recreativas y empresariales que necesitan organizar sus ventas, cupos y accesos.",
  },
  {
    icon: CarFront,
    title: "Parqueaderos y accesos vehiculares",
    body: "Pases de acceso para jornadas, espacios y operaciones que requieren tiquetes. Las reglas de ingreso, permanencia y cobro se revisan previamente para acordar el alcance adecuado.",
  },
];

const questions = [
  {
    question: "¿Quién está detrás de Pase Central?",
    answer:
      "Pase Central es un producto de ClubGamerZone. ClubGamerZone desarrolla la plataforma tecnológica. Los organizadores que utilizan el servicio gestionan sus propias actividades; la presencia de un evento en la plataforma no significa que todos los eventos sean producidos por ClubGamerZone.",
  },
  {
    question: "¿Qué debo revisar antes de comprar?",
    answer:
      "Confirma el evento, la fecha, el lugar, la localidad, el precio total y las condiciones de ingreso y compra. Revisa también la edad mínima y las restricciones indicadas por el organizador. Si algo no está claro, pregunta antes de pagar: una descripción o un mensaje en redes no sustituye las condiciones de tu compra.",
  },
  {
    question: "¿Una reserva o un débito en mi banco ya me da una entrada?",
    answer:
      "La reserva separa cupo durante el tiempo indicado, pero todavía no es una entrada confirmada. Un movimiento bancario tampoco sustituye la verificación del pago. Consulta el estado real de tu orden en la plataforma. Si el pago sigue pendiente o requiere revisión, espera la confirmación y solicita ayuda antes de intentar pagar otra vez.",
  },
  {
    question: "¿Cómo recibo y encuentro mis entradas digitales?",
    answer:
      "Cuando la compra se confirma, puedes consultar las entradas vinculadas a tu cuenta en Mis entradas y descargar el documento disponible. La entrega por correo utiliza la información de la compra; revisa también la carpeta de spam. Entra con el mismo correo verificado que utilizaste, y conserva la referencia de la orden para cualquier consulta.",
  },
  {
    question: "¿Puedo comprar un tiquete físico en taquilla?",
    answer:
      "Sí, cuando el organizador habilita venta presencial. Antes de salir de la taquilla, confirma el tipo de entrada, el valor y la forma de entrega. Si solicitas entrega digital, proporciona el contacto correcto. Una venta física no se vincula automáticamente a una cuenta por el solo hecho de escribir un correo; la asociación requiere verificar la identidad correspondiente.",
  },
  {
    question: "¿El papel y el PDF permiten dos ingresos diferentes?",
    answer:
      "Si representan la misma entrada, comparten su validez: imprimir, descargar o conservar varias copias no crea entradas adicionales. Cada entrada individual tiene su propio QR. Cuando se registra su uso, mostrar otra copia de esa misma entrada no habilita un ingreso nuevo. Las reglas concretas del acceso corresponden a la actividad adquirida.",
  },
  {
    question: "¿Qué debo hacer con mi QR?",
    answer:
      "Trátalo como tu pase de acceso. Preséntalo legible en el teléfono o en el documento impreso y sigue las indicaciones del personal autorizado. Evita publicarlo en redes o reenviarlo a personas que no deban utilizarlo. El número visible ayuda a identificar la boleta, pero no reemplaza la credencial de acceso.",
  },
  {
    question: "¿Puedo regalar o transferir una entrada?",
    answer:
      "La plataforma cuenta con funciones de regalo y transferencia para entradas que cumplen sus condiciones. El destinatario debe aceptar desde una cuenta con correo verificado. Mientras la entrega está pendiente, la entrada no autoriza ingreso. Al aceptar se renueva la credencial: el destinatario debe consultar su entrada actualizada y no utilizar una captura anterior.",
  },
  {
    question:
      "¿Quién atiende un cambio de fecha, una cancelación o una devolución?",
    answer:
      "Consulta las condiciones de la compra y comunícate con el organizador de la actividad para revisar el caso. ClubGamerZone puede orientarte sobre el funcionamiento de Pase Central y la identificación de tu orden. Una consulta de soporte o una devolución registrada no debe interpretarse por sí sola como una transferencia bancaria ya completada.",
  },
  {
    question: "¿Qué hago si pagué y no encuentro mi entrada?",
    answer:
      "Revisa el estado de la orden, la cuenta y el correo utilizados, y los mensajes de la plataforma. Si necesitas ayuda, envía por el canal de contacto el nombre del evento, la referencia de compra y una descripción del problema. No envíes contraseñas, códigos de verificación ni datos completos de tarjeta. Antes de volver a comprar, pide que se revise el estado del pago existente.",
  },
  {
    question: "¿Cómo se manejan mis pagos y mis datos?",
    answer:
      "Los pagos digitales se procesan mediante los medios habilitados en el checkout. Pase Central no almacena los datos de tu tarjeta. El acceso a compras, entradas y herramientas de operación se restringe según la cuenta y sus permisos. Los detalles del uso de información personal se explican en el aviso de privacidad; las condiciones de compra se consultan por separado.",
  },
  {
    question: "¿Pase Central sirve para algo más que fiestas?",
    answer:
      "Sí. Nuestra propuesta abarca actividades y operaciones que necesitan vender o emitir tiquetes físicos o digitales y gestionar sus accesos: eventos, experiencias y pases para espacios como parqueaderos. Cada caso requiere definir antes sus reglas y necesidades; escríbenos para revisar el modelo de operación y lo que debe quedar configurado.",
  },
];

export default function About() {
  return (
    <PublicShell>
      <main className="about-page" id="contenido">
        <section className="about-hero" aria-labelledby="about-title">
          <div className="about-hero-copy">
            <p className="about-eyebrow">Quiénes somos</p>
            <h1 id="about-title">Tu acceso a grandes experiencias.</h1>
            <p className="about-hero-lead">
              Somos <strong>Pase Central</strong>, un producto de{" "}
              <strong>ClubGamerZone</strong>. Conectamos la venta física y
              digital de tiquetes con una operación de acceso organizada, para
              que compradores y organizadores sepan cuál es el siguiente paso.
            </p>
            <div className="about-hero-tags">
              <span>
                <Ticket size={16} /> Venta física
              </span>
              <span>
                <CreditCard size={16} /> Venta digital
              </span>
              <span>
                <ScanLine size={16} /> Control de acceso
              </span>
            </div>
            <a className="about-text-link" href="#preguntas">
              Resuelve tus dudas antes de comprar <ArrowUpRight size={18} />
            </a>
          </div>
          <div className="about-hero-art" aria-hidden="true">
            <BrandMark />
            <span>VIVE EL MOMENTO</span>
          </div>
        </section>

        <div className="about-body">
          <section
            className="about-company about-section"
            aria-labelledby="company-title"
          >
            <div>
              <p className="about-eyebrow">
                La empresa detrás de la plataforma
              </p>
              <h2 id="company-title">Tecnología con nombre propio.</h2>
            </div>
            <div className="about-prose">
              <p>
                <strong>{COMPANY.name}</strong> es un estudio de desarrollo de
                software y productos digitales fundado en {COMPANY.founded} en
                Barranquilla, Colombia. Su trabajo reúne software, aplicaciones,
                automatización y experiencias interactivas. Pase Central forma
                parte de esa visión: construir herramientas útiles alrededor de
                necesidades reales.
              </p>
              <p>
                Con Pase Central llevamos esa experiencia al recorrido del
                tiquete: preparar la venta, confirmar una compra, entregar la
                entrada y consultar su validez en el acceso. Nuestra identidad
                une a la empresa que desarrolla la tecnología con el producto
                que utilizan compradores, organizadores y equipos de operación.
              </p>
              <a
                className="about-text-link"
                href={COMPANY.website}
                target="_blank"
                rel="noreferrer"
              >
                Conoce ClubGamerZone <ArrowUpRight size={17} />
              </a>
            </div>
          </section>

          <section className="about-section" aria-labelledby="scope-title">
            <div className="about-section-heading">
              <p className="about-eyebrow">
                Cada operación tiene su propio ritmo
              </p>
              <h2 id="scope-title">
                Donde hay un tiquete, hay una experiencia que organizar.
              </h2>
              <p>
                La venta de entradas va más allá de una fiesta. Trabajamos para
                conectar canales presenciales y digitales con las reglas de cada
                actividad, manteniendo identificables sus tiquetes, ventas y
                accesos.
              </p>
            </div>
            <div className="about-use-grid">
              {uses.map(({ icon: Icon, title, body }) => (
                <article key={title}>
                  <Icon size={25} />
                  <h3>{title}</h3>
                  <p>{body}</p>
                </article>
              ))}
            </div>
          </section>

          <section
            className="about-section about-journey"
            aria-labelledby="journey-title"
          >
            <div className="about-section-heading">
              <p className="about-eyebrow">Un recorrido que puedas entender</p>
              <h2 id="journey-title">
                Desde la primera consulta hasta el ingreso.
              </h2>
            </div>
            <ol>
              <li>
                <span>01</span>
                <div>
                  <h3>Conoce lo que vas a adquirir</h3>
                  <p>
                    Consulta la actividad, la fecha, el lugar, el tipo de
                    entrada y las condiciones. Elige una opción acorde con tu
                    plan y revisa el total antes de continuar.
                  </p>
                </div>
              </li>
              <li>
                <span>02</span>
                <div>
                  <h3>Compra y consulta la confirmación</h3>
                  <p>
                    Usa el canal disponible: venta online o taquilla autorizada.
                    Conserva la referencia y comprueba el estado de tu orden;
                    una reserva pendiente todavía no es una entrada confirmada.
                  </p>
                </div>
              </li>
              <li>
                <span>03</span>
                <div>
                  <h3>Conserva tu entrada</h3>
                  <p>
                    Revisa el documento que recibes y ten a mano tu acceso
                    digital o físico. Una orden puede incluir varias entradas,
                    cada una con su identificación y QR individual.
                  </p>
                </div>
              </li>
              <li>
                <span>04</span>
                <div>
                  <h3>Presenta tu acceso</h3>
                  <p>
                    El personal autorizado valida la entrada según la actividad
                    y su estado. Una consulta, una reimpresión o una captura
                    adicional no crea un nuevo derecho de ingreso.
                  </p>
                </div>
              </li>
            </ol>
          </section>

          <section
            className="about-section"
            id="organizadores"
            aria-labelledby="organizers-title"
          >
            <div className="about-section-heading">
              <p className="about-eyebrow">
                Para quienes hacen posible cada experiencia
              </p>
              <h2 id="organizers-title">
                Una operación conectada, con responsabilidades claras.
              </h2>
              <p>
                Si organizas una actividad o administras un acceso, conversemos
                sobre tus canales de venta, cupos, tipos de tiquete, personal y
                forma de validación. El servicio se prepara a partir de esa
                operación; los requisitos especiales se revisan antes de
                ofrecerlos al público.
              </p>
            </div>
            <div className="about-role-grid">
              <article>
                <h3>El organizador</h3>
                <p>
                  Define la actividad, su información comercial, precios,
                  localidades y condiciones; coordina la atención del evento y
                  sus equipos. Los cambios operativos y las solicitudes sobre la
                  actividad deben revisarse con su responsable.
                </p>
              </article>
              <article>
                <h3>Pase Central</h3>
                <p>
                  Facilita herramientas para configurar la venta, registrar
                  cobros, emitir entradas y validar accesos. Los permisos
                  diferencian tareas de administración, taquilla, acceso y
                  consulta del comprador.
                </p>
              </article>
              <article>
                <h3>ClubGamerZone</h3>
                <p>
                  Es la empresa detrás del producto y el contacto para conocer
                  la plataforma, revisar necesidades de implementación y
                  orientar consultas técnicas. El alcance de cada servicio se
                  acuerda con el cliente.
                </p>
              </article>
            </div>
            <div className="about-commitments">
              <span>
                <Check size={17} /> Información clara
              </span>
              <span>
                <Check size={17} /> Entradas identificables
              </span>
              <span>
                <Check size={17} /> Roles definidos
              </span>
              <span>
                <Check size={17} /> Canales de atención visibles
              </span>
            </div>
          </section>

          <section
            className="about-section about-faq"
            id="preguntas"
            aria-labelledby="faq-title"
          >
            <div className="about-section-heading">
              <p className="about-eyebrow">
                Para comprar y operar con claridad
              </p>
              <h2 id="faq-title">Preguntas que merecen una respuesta.</h2>
              <p>
                Estas respuestas explican el funcionamiento general. Para tu
                compra concreta, revisa también la información del evento, las{" "}
                <Link href="/terms">condiciones de compra</Link> y el{" "}
                <Link href="/privacy">aviso de privacidad</Link>.
              </p>
            </div>
            <div className="about-faq-list">
              {questions.map(({ question, answer }) => (
                <details key={question}>
                  <summary>
                    {question}
                    <span aria-hidden="true">+</span>
                  </summary>
                  <p>{answer}</p>
                </details>
              ))}
            </div>
          </section>

          <section
            className="about-contact about-section"
            id="contacto"
            aria-labelledby="contact-title"
          >
            <div>
              <p className="about-eyebrow">
                Hablemos de tu próxima experiencia
              </p>
              <h2 id="contact-title">Un canal claro para empezar.</h2>
              <p>
                ¿Necesitas tiquetes para un evento, un acceso o un parqueadero?
                ¿Tienes una duda sobre el uso de la plataforma? Escríbenos a
                ClubGamerZone y cuéntanos tu caso.
              </p>
              <p>
                Si consultas una compra existente, incluye el evento y la
                referencia de la orden. Si buscas una solución para tu
                operación, describe qué vendes, cómo atiendes y qué necesitas
                controlar.
              </p>
            </div>
            <div className="about-contact-links">
              <a href={`mailto:${COMPANY.email}`}>
                <Mail size={21} />
                <span>
                  <small>Correo corporativo</small>
                  {COMPANY.email}
                </span>
                <ArrowUpRight size={20} />
              </a>
              <a href={COMPANY.phoneHref}>
                <span className="about-contact-label">
                  Teléfono de ClubGamerZone
                </span>
                <strong>{COMPANY.phone}</strong>
              </a>
              <span className="about-contact-location">
                <MapPin size={16} />
                {COMPANY.location}
              </span>
              <Link className="btn" href="/events">
                Explorar la agenda de eventos
              </Link>
            </div>
          </section>
        </div>
      </main>
    </PublicShell>
  );
}
