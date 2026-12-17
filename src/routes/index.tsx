import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { SiteHeader, SiteFooter, CookieNotice } from "@/components/breiko/Chrome";
import { ComoFunciona } from "@/components/breiko/ComoFunciona";
import { BuscadorConductores, type Vista } from "@/components/breiko/BuscadorConductores";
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
  const [vista, setVista] = useState<Vista>("inicio");
  // La portada es la conversación con el asistente; «Cómo funciona» queda debajo hasta que se empieza a hablar.
  const enConversacion = vista !== "inicio" || !!inicial;
  return (
    <div className="min-h-screen bg-noche">
      <SiteHeader sinFranja />
      {!enConversacion && (
        <>
          <div className="fondos" aria-hidden="true">
            <img src={fFlota.url} alt="" style={{ objectPosition: "60% 55%" }} decoding="async" />
          </div>
          <div className="velo velo-centro" aria-hidden="true" />
        </>
      )}
      <main id="contenido" className="relative">
        <BuscadorConductores busquedaInicial={inicial} onVista={setVista} />
        {!enConversacion && <ComoFunciona />}
      </main>
      {!enConversacion && <SiteFooter />}
      <CookieNotice />
    </div>
  );
}
