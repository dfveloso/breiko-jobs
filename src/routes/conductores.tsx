import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
import { validarBusquedaVitrina } from "@/lib/vitrina";

export const Route = createFileRoute("/conductores")({
  validateSearch: validarBusquedaVitrina,
  // «Conductores disponibles» se quita (17/12/2026): las empresas buscan con el asistente de la portada.
  beforeLoad: () => {
    throw redirect({ to: "/", replace: true });
  },
  component: Outlet,
});
