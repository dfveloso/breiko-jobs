// Mapa estático de las zonas por las que se mueve un conductor (17/12/2026), sin librerías: teselas de OpenStreetMap
// (las mismas que el mapa del portal de Fleet), oscurecidas con un filtro para que casen con la web, colocadas a mano,
// y las zonas encima en SVG. CARTO pide clave desde 2026. No se mueve ni hace zoom: solo se mira.
// Las zonas llegan sin la de su casa (lib/empleo_empresa.php, empleo_emp_zonas).
import { useEffect, useRef, useState } from "react";

const TESELA = 256;
const ZOOM_MAX = 9;
const ZOOM_MIN = 4;

/** Proyección de Mercator a píxeles del mundo en un zoom dado. */
function px(lat: number, lng: number, z: number) {
  const n = TESELA * 2 ** z;
  const s = Math.sin((Math.max(-85, Math.min(85, lat)) * Math.PI) / 180);
  return { x: ((lng + 180) / 360) * n, y: (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * n };
}

export function MapaZonas({
  zonas,
  ancho = 360,
  alto = 168,
}: {
  zonas: [number, number, number][];
  ancho?: number;
  alto?: number;
}) {
  const caja = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  // Las teselas se piden solo cuando la tarjeta va a verse (en el carrusel, las de fuera esperan).
  useEffect(() => {
    const el = caja.current;
    if (!el || visible) return;
    if (!("IntersectionObserver" in window)) return setVisible(true);
    const obs = new IntersectionObserver(
      (e) => e.some((x) => x.isIntersecting) && setVisible(true),
      { rootMargin: "200px" },
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, [visible]);

  if (!zonas.length) return null;
  const lats = zonas.map((z) => z[0]);
  const lngs = zonas.map((z) => z[1]);
  const [n, s, e, o] = [Math.max(...lats), Math.min(...lats), Math.max(...lngs), Math.min(...lngs)];
  // El zoom más cercano en el que caben todas las zonas con margen.
  let z = ZOOM_MAX;
  for (; z > ZOOM_MIN; z--) {
    const a = px(n, o, z),
      b = px(s, e, z);
    if (b.x - a.x < ancho * 0.8 && b.y - a.y < alto * 0.75) break;
  }
  const centro = px((n + s) / 2, (e + o) / 2, z);
  const x0 = centro.x - ancho / 2,
    y0 = centro.y - alto / 2;
  const teselas: { x: number; y: number; url: string }[] = [];
  const max = 2 ** z;
  for (let tx = Math.floor(x0 / TESELA); tx <= Math.floor((x0 + ancho) / TESELA); tx++)
    for (let ty = Math.floor(y0 / TESELA); ty <= Math.floor((y0 + alto) / TESELA); ty++) {
      if (ty < 0 || ty >= max) continue;
      const wx = ((tx % max) + max) % max;
      teselas.push({
        x: tx * TESELA - x0,
        y: ty * TESELA - y0,
        url: `https://tile.openstreetmap.org/${z}/${wx}/${ty}.png`,
      });
    }
  const radio = Math.max(5, Math.min(14, 2 ** (z - 6) * 4));

  return (
    <figure className="mapa-zonas">
      <div
        ref={caja}
        className="mapa-zonas-lienzo"
        style={{ aspectRatio: `${ancho} / ${alto}` }}
        role="img"
        aria-label={`Mapa con ${zonas.length} ${zonas.length === 1 ? "zona" : "zonas"} por las que se mueve`}
      >
        {visible &&
          teselas.map((t) => (
            <img
              key={t.url + t.x}
              src={t.url}
              alt=""
              className="mapa-tesela"
              decoding="async"
              draggable={false}
              style={{
                left: `${(t.x / ancho) * 100}%`,
                top: `${(t.y / alto) * 100}%`,
                width: `${(TESELA / ancho) * 100}%`,
                height: `${(TESELA / alto) * 100}%`,
              }}
            />
          ))}
        <svg viewBox={`0 0 ${ancho} ${alto}`} aria-hidden="true">
          {zonas.map(([la, ln, p], i) => {
            const q = px(la, ln, z);
            return (
              <circle
                key={i}
                cx={q.x - x0}
                cy={q.y - y0}
                r={radio * (0.7 + p * 0.12)}
                className="mapa-zona"
                style={{ opacity: 0.25 + p * 0.13 }}
              />
            );
          })}
        </svg>
      </div>
      <figcaption>
        <span title="Sin la zona de su casa">Por dónde se mueve</span>
        <span className="mapa-zonas-credito">© OpenStreetMap</span>
      </figcaption>
    </figure>
  );
}
