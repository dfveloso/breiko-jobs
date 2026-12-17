// Tarjeta de un conductor en el carrusel de resultados de la portada (17/12/2026): de un vistazo, quién es (foto
// borrosa y nombre oculto), cuánto encaja y por dónde se mueve. La foto llega ya emborronada del servidor
// (jobs_vitrina.php?foto=…): el navegador nunca recibe la original. El nombre es un texto fijo que se pinta borroso.
import { Check, LockKeyhole, MapPin, UserRound } from "lucide-react";
import { useState } from "react";
import { MapaZonas } from "@/components/breiko/MapaZonas";
import { enlaceContacto } from "@/lib/vitrina";
import type { ResultadosAsistente } from "@/lib/asistente";

export type ConductorResultado = ResultadosAsistente["conductores"][number];

function Dato({ etiqueta, valor }: { etiqueta: string; valor: string }) {
  return (
    <div className="rt-dato">
      <dt>{etiqueta}</dt>
      <dd>{valor}</dd>
    </div>
  );
}

export function ResultadoTarjeta({
  conductor: c,
  contactar,
}: {
  conductor: ConductorResultado;
  contactar?: string | undefined;
}) {
  const [fotoFallida, setFotoFallida] = useState(false);
  const href = enlaceContacto(contactar, c.ref);
  const anios = `${c.anios_experiencia} ${c.anios_experiencia === 1 ? "año" : "años"}`;
  const donde = c.provincia
    ? c.provincia + (c.tambien_en.length ? ` · también ${c.tambien_en.slice(0, 2).join(", ")}` : "")
    : c.tambien_en.join(", ");
  const h = `rt-${c.ref}`;
  // Lo que encaja, sin repetir lo que ya dice la tarjeta (los años van en sus datos).
  const encaja = c.encaja.filter((t) => !/experiencia/i.test(t)).slice(0, 2);
  const noEncaja = c.no_encaja.slice(0, 2);
  return (
    <article className="rt" aria-labelledby={h}>
      <header className="rt-quien">
        <div className="rt-foto">
          {c.foto && !fotoFallida ? (
            <img
              src={c.foto}
              alt=""
              width={56}
              height={56}
              loading="lazy"
              decoding="async"
              referrerPolicy="no-referrer"
              onError={() => setFotoFallida(true)}
            />
          ) : (
            <UserRound aria-hidden="true" />
          )}
        </div>
        <div className="min-w-0">
          <p className="rt-nombre">
            <span aria-hidden="true" className="rt-borroso">
              {c.nombre}
            </span>
            <LockKeyhole className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="sr-only">Nombre oculto hasta que contactes</span>
          </p>
          <h3 id={h} className="rt-titulo">
            Conductor con {c.carnes.join(", ")}
          </h3>
          {donde && (
            <p className="rt-donde">
              <MapPin aria-hidden="true" />
              <span className="sr-only">{c.provincia ? "Vive en " : "Trabajaría en "}</span>
              {donde}
            </p>
          )}
        </div>
        {c.nuevo && <span className="rt-nuevo">Nuevo</span>}
      </header>

      <div className="rt-afinidad">
        <p>
          <strong className="tabular-nums">{c.afinidad}</strong>
          <span> %</span> <span className="rt-afinidad-et">de afinidad</span>
        </p>
        <div className="rt-barra" aria-hidden="true">
          <span style={{ transform: `scaleX(${Math.max(0.04, c.afinidad / 100)})` }} />
        </div>
      </div>

      {(encaja.length > 0 || noEncaja.length > 0) && (
        <ul className="rt-encaja" aria-label="Lo que encaja con tu búsqueda">
          {encaja.map((t, i) => (
            <li key={i}>
              <Check aria-hidden="true" />
              {t}
            </li>
          ))}
          {noEncaja.map((t, i) => (
            <li key={`n${i}`} className="rt-no">
              <span aria-hidden="true" />
              {t}
            </li>
          ))}
        </ul>
      )}

      <MapaZonas zonas={c.zonas} alto={118} />

      <dl className="rt-datos">
        <Dato etiqueta="Experiencia" valor={anios} />
        <Dato etiqueta="Puede empezar" valor={c.incorporacion || "No indicado"} />
        {c.actividad.viajes > 0 && (
          <Dato
            etiqueta={`Con Breiko, ${c.actividad.dias} días`}
            valor={`${c.actividad.viajes} viajes · ${c.actividad.km.toLocaleString("es-ES")} km`}
          />
        )}
      </dl>

      <div className="rt-accion">
        {href ? (
          <a className="pill pill-primary w-full" href={href}>
            Ver candidato
          </a>
        ) : (
          <span className="pill pill-primary w-full opacity-50">Ver candidato</span>
        )}
      </div>
    </article>
  );
}
