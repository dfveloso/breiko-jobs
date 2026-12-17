// Alta de la empresa en Breiko Fleet desde la ficha de un conductor (17/12/2026). Los mismos campos que el alta
// del portal (portal_register); con origen=jobs una empresa nueva entra al portal al momento con un código de un
// solo uso, y hasta confirmar el correo solo puede usar Empleo (lib/jobs_alta.php en el WS).
import { WS } from "@/lib/empleo";

export const ENDPOINT_PORTAL = `${WS}/portal_api.php`;

export const ROLES = [
  {
    valor: "transportista",
    titulo: "Transporto mercancía o viajeros",
    texto: "Empresa de transporte o autónomo.",
  },
  {
    valor: "cargador",
    titulo: "Contrato o cargo mercancía",
    texto: "Fabricante, distribuidor, almacén…",
  },
  { valor: "ambos", titulo: "Las dos cosas", texto: "Transportas y también contratas portes." },
] as const;

export type ResultadoRegistro =
  | { tipo: "dentro"; url: string } // entra ya al portal, con el conductor abierto
  | { tipo: "correo"; email: string } // tiene que confirmar el correo antes (el CIF ya existía)
  | { tipo: "error"; mensaje: string; yaTiene: boolean };

/** Registra la empresa. `destino` es el enlace del portal a ese conductor con la búsqueda (#empleo?…&candidato=…). */
export async function registrarEmpresa(
  datos: FormData,
  destino: string,
): Promise<ResultadoRegistro> {
  const fd = new FormData();
  datos.forEach((v, k) => {
    if (k === "password2") return;
    if (v instanceof File && !v.size) return; // sin logo
    fd.append(k, typeof v === "string" ? v.trim() : v);
  });
  const portal = new URL(destino);
  fd.set("origen", "jobs");
  fd.set("destino", portal.hash);
  fd.set("utm_source", "breiko-jobs");
  fd.set("utm_medium", "web");
  fd.set("utm_campaign", "contactar-conductor");
  fd.set("landing_url", location.origin + location.pathname);
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 25000);
  try {
    const res = await fetch(`${ENDPOINT_PORTAL}?a=portal_register`, {
      method: "POST",
      body: fd,
      signal: ctrl.signal,
    });
    const j = (await res.json().catch(() => null)) as {
      resultado?: number;
      mensaje?: string;
      data?: { email?: string; entrada?: string };
    } | null;
    if (!j || (j.resultado ?? -1) < 0) {
      const mensaje = j?.mensaje || "No hemos podido crear la cuenta. Inténtalo de nuevo.";
      return {
        tipo: "error",
        mensaje,
        yaTiene: /ya tiene cuenta|ya existe una cuenta/i.test(mensaje),
      };
    }
    const entrada = j.data?.entrada;
    if (entrada && /^[a-f0-9]{48}$/.test(entrada)) {
      portal.hash = `${portal.hash.replace(/^#/, "")}&entrada=${entrada}`;
      return { tipo: "dentro", url: portal.toString() };
    }
    return { tipo: "correo", email: j.data?.email || String(datos.get("email") ?? "") };
  } catch (e) {
    return {
      tipo: "error",
      mensaje:
        e instanceof DOMException && e.name === "AbortError"
          ? "El servidor no ha respondido a tiempo. Inténtalo de nuevo."
          : "No hay conexión. Revisa tu internet e inténtalo de nuevo.",
      yaTiene: false,
    };
  } finally {
    clearTimeout(t);
  }
}
