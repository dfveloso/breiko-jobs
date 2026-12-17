// La espera mientras se busca (17/12/2026): en vez de los tres puntos de un chat, un pulso y los pasos que se van
// cumpliendo (entender, buscar, ordenar). Solo transform y opacity; sin movimiento con prefers-reduced-motion.
import { Check } from "lucide-react";

export function EsperaBusqueda({ paso, donde }: { paso: 0 | 1 | 2; donde?: string | undefined }) {
  const pasos = [
    "Entendiendo lo que buscas",
    donde ? `Buscando conductores en ${donde}` : "Buscando conductores",
    "Ordenando por afinidad",
  ];
  return (
    <div className="espera" role="status" aria-live="polite">
      <div className="espera-pulso" aria-hidden="true">
        <span />
        <span />
        <span />
        <i />
      </div>
      <ol className="espera-pasos">
        {pasos.map((t, i) => (
          <li
            key={t}
            className={i < paso ? "hecho" : i === paso ? "ahora" : ""}
            aria-current={i === paso ? "step" : undefined}
          >
            <span className="espera-marca" aria-hidden="true">
              {i < paso ? <Check /> : null}
            </span>
            {t}
            {i === paso && <span className="sr-only">…</span>}
          </li>
        ))}
      </ol>
      <div className="espera-huesos" aria-hidden="true">
        <div />
        <div />
        <div />
      </div>
    </div>
  );
}
