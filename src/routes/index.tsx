import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { SiteHeader, SiteFooter, CookieNotice } from "@/components/breiko/Chrome";
import { ComoFunciona } from "@/components/breiko/ComoFunciona";
import { BuscadorConductores } from "@/components/breiko/BuscadorConductores";
import { leerBusquedaEnlace } from "@/lib/asistente";
import fFlota from "@/assets/jobs-fondo-flota.webp.asset.json";

const TITLE = "Breiko Jobs · Encuentra conductores profesionales";
const DESC =
  "¿Buscas conductores? Descríbenos qué necesitas y te enseñamos los conductores de camión y autobús que encajan. Los 3 primeros contactos son gratis.";

export const Route = createFileRoute("/")({
  // ?busqueda=<json>: el enlace del correo «Ya hay conductores para tu búsqueda» (lib/empleo_aviso_busqueda.php).
  validateSearch: (search: Record<string, unknown>): { busqueda?: unknown } =>
    search["busqueda"] === undefined ? {} : { busqueda: search["busqueda"] },
  head: () => ({
    meta: [
      { title: TITLE },
      { name: "description", content: DESC },
      { property: "og:title", content: TITLE },
      { property: "og:description", content: DESC },
      { property: "og:type", content: "website" },
      { property: "og:url", content: "https://jobs.breikobreiko.com/" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
    links: [{ rel: "canonical", href: "https://jobs.breikobreiko.com/" }],
  }),
  component: Index,
});

function Index() {
  const { busqueda } = Route.useSearch();
  const inicial = leerBusquedaEnlace(busqueda);
  const [vista, setVista] = useState(inicial ? "buscando" : "inicio");
  const portada = vista === "inicio";
  return (
    <div className="min-h-screen bg-noche">
      <SiteHeader />
      {portada && (
        <>
          <div className="fondos" aria-hidden="true">
            <img src={fFlota.url} alt="" style={{ objectPosition: "60% 55%" }} decoding="async" />
          </div>
          <div className="velo velo-izq" aria-hidden="true" />
        </>
      )}
      <main id="contenido" className={portada ? "portada" : "relative z-[2]"}>
        <div
          className={
            vista === "resultados"
              ? "mx-auto max-w-[1440px] px-[clamp(16px,4vw,56px)] pt-[120px] pb-[calc(96px+var(--cookie-reserve))]"
              : "asistente asistente-una portada-entrada !pb-[calc(96px+var(--cookie-reserve))]"
          }
        >
          <BuscadorConductores busquedaInicial={inicial} onVista={setVista} />
        </div>
        {portada && <ComoFunciona />}
      </main>
      <SiteFooter />
      <CookieNotice />
    </div>
  );
}
