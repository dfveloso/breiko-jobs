// Portada de Breiko Jobs (17/12/2026): una conversación con el asistente, como un chat.
// La empresa describe qué conductor necesita; con la provincia ya se busca y, si falta, se pregunta solo lo mínimo
// (provincia y qué va a conducir). Sin conductores se proponen cambios que sí tienen (otra provincia, otro carné) y,
// si nada vale, se deja un aviso: correo automático cuando entre alguien que encaje y aviso al equipo (accion=avisarme).
// Lo que se escribe después se suma a lo que ya había y se vuelve a buscar, como en una conversación.
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ArrowUp } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { ConductorTarjeta } from "@/components/breiko/ConductorTarjeta";
import { ComoContactar } from "@/components/breiko/ComoContactar";
import {
  asistenteQueryOptions,
  buscarConductores,
  construirBusqueda,
  ErrorAsistente,
  interpretarTexto,
  MAX_TEXTO,
  MODELO_CONTACTOS,
  pedirAviso,
  type AlternativaAsistente,
  type PreguntaAsistente,
  type RespuestasAsistente,
  type ResultadosAsistente,
} from "@/lib/asistente";
import { obtenerProvincias } from "@/lib/vitrina";
import { LINKS, nombreProvincia, PROVINCIAS_INE } from "@/lib/provincias";

export type Vista =
  "inicio" | "provincia" | "puesto" | "resultados" | "afinar" | "aviso" | "avisado" | "error";
type Mensaje = { id: number; de: "tu" | "bot"; texto: ReactNode };

const SESSION = "bb-jobs-portada";
const PUESTOS = [
  { valor: "camion", texto: "Camión" },
  { valor: "autobus", texto: "Autobús o autocar" },
];
// Ejemplos para empezar sin pensar (también enseñan qué se puede pedir).
const SUGERENCIAS = [
  "Tráiler frigorífico en Vigo, fuera entre semana",
  "Conductor C+E para nacional en Madrid",
  "Autobús escolar en Sevilla, media jornada",
];

/** «conductor de camión con C+E en A Coruña»: la búsqueda en una línea. */
function resumen(k: RespuestasAsistente, preguntas?: PreguntaAsistente[]) {
  const nombreCarnet = (v: string) =>
    preguntas
      ?.find((p) => p.clave === "carnet")
      ?.opciones_por?.[String(k["puesto"])]?.find((o) => o.valor === v)?.texto ?? v;
  const puesto =
    k["puesto"] === "autobus" ? "de autobús" : k["puesto"] === "camion" ? "de camión" : "";
  const carnet =
    typeof k["carnet"] === "string" && k["carnet"] ? ` con ${nombreCarnet(k["carnet"])}` : "";
  const prov = nombreProvincia(k["provincia"]);
  return `conductor ${puesto}${carnet}${prov ? ` en ${prov}` : ""}`.replace(/\s+/g, " ").trim();
}

/** «duerme en casa, con CAP»: lo que cambia entre dos búsquedas, con los textos de las preguntas. */
function cambios(
  antes: RespuestasAsistente,
  despues: RespuestasAsistente,
  preguntas?: PreguntaAsistente[],
) {
  const partes: string[] = [];
  for (const [c, v] of Object.entries(despues)) {
    if (JSON.stringify(antes[c]) === JSON.stringify(v) || v === null || v === undefined) continue;
    const p = preguntas?.find((x) => x.clave === c);
    const ops = p
      ? ((p.depende ? p.opciones_por?.[String(despues[p.depende])] : p.opciones) ?? [])
      : [];
    const txt = (x: unknown) => ops.find((o) => o.valor === String(x))?.texto ?? String(x);
    if (c === "provincia") partes.push(`en ${nombreProvincia(v) ?? v}`);
    else if (c === "sueldo") partes.push(`${v} € de sueldo`);
    else if (Array.isArray(v)) partes.push(v.map(txt).join(", "));
    else partes.push(txt(v).toLowerCase());
  }
  return partes.join("; ");
}
const espera = (ms: number) => new Promise((r) => setTimeout(r, ms));

function Marca() {
  return (
    <span className="chat-marca" aria-hidden="true">
      B
    </span>
  );
}

export function BuscadorConductores({
  busquedaInicial,
  onVista,
}: {
  busquedaInicial?: RespuestasAsistente | undefined;
  onVista?: (v: Vista) => void;
}) {
  // Las preguntas solo sirven para limpiar lo que entiende la IA: la portada no espera por ellas.
  const preguntas = useQuery(asistenteQueryOptions);
  const provincias = useQuery({
    queryKey: ["vitrina-provincias"],
    queryFn: ({ signal }) => obtenerProvincias(signal),
    staleTime: 60000,
    retry: false,
  });
  const [vista, setVista] = useState<Vista>("inicio");
  const [hilo, setHilo] = useState<Mensaje[]>([]);
  const [texto, setTexto] = useState("");
  const [criterios, setCriterios] = useState<RespuestasAsistente>({});
  const [ocupado, setOcupado] = useState<"" | "leyendo" | "buscando" | "enviando">("");
  const [resultado, setResultado] = useState<ResultadosAsistente>();
  const [alternativas, setAlternativas] = useState<AlternativaAsistente[]>([]);
  const [campos, setCampos] = useState<Record<string, string>>({});
  const [errorAviso, setErrorAviso] = useState("");
  const idRef = useRef(0);
  const finRef = useRef<HTMLDivElement>(null);
  const yaMostrados = useRef(false); // la segunda vez, una respuesta corta
  const cuadro = useRef<HTMLTextAreaElement>(null);
  const acuse = useRef(""); // «Anotado: …», delante de la siguiente respuesta
  const ultimoSin = useRef("");
  const seguirEscribiendo = useRef(false);
  const empezada = hilo.length > 0 || ocupado !== "";
  const listaPreguntas = preguntas.data?.preguntas;

  const decir = (de: Mensaje["de"], t: ReactNode) =>
    setHilo((h) => [...h, { id: ++idRef.current, de, texto: t }]);

  useEffect(() => {
    try {
      const t = JSON.parse(sessionStorage.getItem(SESSION) ?? "null")?.texto;
      if (typeof t === "string" && !busquedaInicial) setTexto(t.slice(0, MAX_TEXTO));
    } catch {
      /* sin almacenamiento */
    }
    if (busquedaInicial) {
      decir(
        "bot",
        <p>
          Hola de nuevo. Miro si ya hay conductores para tu búsqueda de {resumen(busquedaInicial)}.
        </p>,
      );
      void buscar(busquedaInicial);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    try {
      sessionStorage.setItem(SESSION, JSON.stringify({ texto }));
    } catch {
      /* sin almacenamiento */
    }
  }, [texto]);
  useEffect(() => onVista?.(empezada ? vista : "inicio"), [vista, empezada, onVista]);
  // Cada mensaje nuevo se ve entero, como en un chat.
  useEffect(() => {
    if (!empezada) return;
    const suave = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    finRef.current?.scrollIntoView({ block: "end", behavior: suave ? "smooth" : "auto" });
  }, [hilo.length, ocupado, vista, empezada]);

  // Quien escribía sigue con el cursor en el cuadro (el de la portada se cambia por el de abajo al empezar).
  useEffect(() => {
    if (empezada && seguirEscribiendo.current && window.matchMedia("(pointer: fine)").matches)
      cuadro.current?.focus({ preventScroll: true });
  }, [empezada]);

  /** Lo que falta para buscar (provincia y qué va a conducir), o buscar ya. */
  function seguir(k: RespuestasAsistente) {
    setCriterios(k);
    if (!(Number(k["provincia"]) > 0)) {
      decir("bot", <p>¿En qué provincia está el puesto?</p>);
      setVista("provincia");
    } else if (!k["puesto"]) {
      decir("bot", <p>¿Qué va a conducir?</p>);
      setVista("puesto");
    } else void buscar(k);
  }
  async function enviar(t: string) {
    const nuevo = t.trim();
    if (!nuevo || ocupado) return;
    decir("tu", nuevo);
    setTexto("");
    seguirEscribiendo.current = document.activeElement === cuadro.current;
    setOcupado("leyendo");
    try {
      // Se lee solo lo nuevo y se suma a lo que ya había: «y con CAP» no cambia la provincia elegida.
      const [{ respuestas }] = await Promise.all([interpretarTexto(nuevo), espera(500)]);
      // La provincia se respeta aunque esté cerrada: así se llega a las alternativas y al aviso.
      const k = listaPreguntas
        ? construirBusqueda(listaPreguntas, respuestas)
        : Object.fromEntries(Object.entries(respuestas).filter(([, v]) => v !== null));
      if (Number(respuestas["provincia"]) > 0) k["provincia"] = Number(respuestas["provincia"]);
      for (const [c, v] of Object.entries(k))
        if (v === null || (Array.isArray(v) && !v.length) || v === 0) delete k[c];
      setOcupado("");
      // Lo que ya se había elegido con botones y ahora no se menciona, se mantiene.
      const nuevos = { ...criterios, ...k };
      if (hilo.length) {
        const c = cambios(criterios, nuevos, listaPreguntas);
        acuse.current = c
          ? `Anotado: ${c}.`
          : "No he sacado nada nuevo de eso, así que sigo con lo que tenía.";
      }
      seguir(nuevos);
    } catch (err) {
      setOcupado("");
      decir(
        "bot",
        <p>
          {err instanceof Error ? err.message : "No he podido leerlo."} Te hago un par de preguntas
          y lo buscamos igual.
        </p>,
      );
      seguir(criterios);
    }
  }
  function elegir(t: string, k: RespuestasAsistente) {
    decir("tu", t);
    seguir(k);
  }
  async function buscar(k: RespuestasAsistente) {
    setCriterios(k);
    setOcupado("buscando");
    try {
      const [r] = await Promise.all([buscarConductores(k), espera(700)]); // que se vea que está buscando
      const ack = acuse.current;
      acuse.current = "";
      setResultado(r);
      if (r.total > 0 && yaMostrados.current) {
        decir(
          "bot",
          <p>
            {ack} Con eso,{" "}
            <strong>
              {r.total} {r.total === 1 ? "conductor" : "conductores"}
            </strong>{" "}
            en {r.provincia}. Arriba, los que mejor encajan con lo que me has dicho.
          </p>,
        );
        setVista("resultados");
      } else if (r.total > 0) {
        yaMostrados.current = true;
        decir(
          "bot",
          <>
            <p>
              He encontrado{" "}
              <strong>
                {r.total} {r.total === 1 ? "conductor" : "conductores"}
              </strong>{" "}
              para tu puesto en {r.provincia}, del que más encaja al que menos.
            </p>
            <p>
              Pulsa «Ver candidato» para ver su perfil y contactar. Si no tienes cuenta, la creas
              gratis y tienes {MODELO_CONTACTOS.gratis} contactos gratis. ¿Quieres afinar? Escríbeme
              abajo lo que falte: noches fuera, especialidad, sueldo…
            </p>
          </>,
        );
        setVista("resultados");
      } else sinConductores(k, undefined, r.alternativas, ack);
    } catch (err) {
      if (err instanceof ErrorAsistente && err.pocos)
        sinConductores(
          k,
          err.provincia ?? nombreProvincia(k["provincia"]),
          err.alternativas,
          acuse.current,
        );
      else {
        decir(
          "bot",
          <p>{err instanceof Error ? err.message : "No he podido buscar los conductores."}</p>,
        );
        setVista("error");
      }
    } finally {
      acuse.current = "";
      setOcupado("");
    }
  }
  function sinConductores(
    k: RespuestasAsistente,
    pocosEn: string | undefined,
    alt: AlternativaAsistente[],
    ack = "",
  ) {
    setAlternativas(alt);
    const otraVez = ultimoSin.current === (pocosEn ?? resumen(k, listaPreguntas));
    ultimoSin.current = pocosEn ?? resumen(k, listaPreguntas);
    const que = otraVez
      ? `${ack} Con eso sigue sin haber conductores suficientes.`.trim()
      : pocosEn
        ? `Todavía hay pocos conductores en ${pocosEn}.`
        : `Todavía no hay ningún ${resumen(k, listaPreguntas)} que encaje.`;
    if (alt.length) {
      decir(
        "bot",
        <p>
          {otraVez ? que : `${ack} ${que}`.trim()}{" "}
          {otraVez ? "Lo que sí funcionaría:" : "Con uno de estos cambios sí los hay:"}
        </p>,
      );
      setVista("afinar");
    } else pedirDatos(que);
  }
  function pedirDatos(antes = "") {
    setCampos({});
    setErrorAviso("");
    decir(
      "bot",
      <p>
        {antes} Déjame tus datos y te escribo en cuanto entre un conductor que encaje. Si lo
        prefieres, te llamamos.
      </p>,
    );
    setVista("aviso");
  }
  async function avisar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (ocupado) return;
    const fd = new FormData(e.currentTarget);
    const datos = {
      empresa: String(fd.get("empresa") ?? "").trim(),
      email: String(fd.get("email") ?? "").trim(),
      telefono: String(fd.get("telefono") ?? "").trim(),
      acepta: fd.get("acepta") === "on",
      web: String(fd.get("web") ?? ""),
      criterios,
    };
    setCampos({});
    setErrorAviso("");
    setOcupado("enviando");
    try {
      await pedirAviso(datos);
      decir(
        "bot",
        <p>
          Listo. Te he escrito a <strong>{datos.email}</strong> con tu búsqueda. Cuando entre un{" "}
          {resumen(criterios, listaPreguntas)}, te lo cuento por correo y, si hace falta, te
          llamamos. Puedes darte de baja desde el propio correo.
        </p>,
      );
      setVista("avisado");
    } catch (err) {
      if (err instanceof ErrorAsistente && err.campos) {
        const primero = Object.keys(err.campos)[0];
        setCampos(err.campos);
        setTimeout(() => document.getElementById(`aviso-${primero}`)?.focus(), 0);
      } else setErrorAviso(err instanceof Error ? err.message : "No he podido guardar tu aviso.");
    } finally {
      setOcupado("");
    }
  }

  // El cuadro de escribir, como el de un chat: Intro envía y Mayúsculas+Intro hace otra línea.
  const compositorUI = (
    <form
      className="chat-compositor"
      onSubmit={(e) => {
        e.preventDefault();
        void enviar(texto);
      }}
    >
      <label htmlFor="necesidad" className="sr-only">
        {empezada ? "Añade o cambia algo de tu búsqueda" : "Qué conductor necesitas"}
      </label>
      <textarea
        ref={cuadro}
        id="necesidad"
        name="necesidad"
        rows={1}
        maxLength={MAX_TEXTO}
        value={texto}
        enterKeyHint="send"
        onChange={(e) => setTexto(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            void enviar(texto);
          }
        }}
        placeholder={
          empezada
            ? "Añade o cambia algo: con CAP, fuera entre semana…"
            : "Ej.: Conductor de tráiler para frigorífico en Vigo, con CAP…"
        }
        aria-describedby="necesidad-nota"
      />
      <button
        type="submit"
        className="chat-enviar"
        disabled={!texto.trim() || ocupado !== ""}
        aria-label="Buscar conductores"
      >
        <ArrowUp className="h-5 w-5" aria-hidden="true" strokeWidth={2.5} />
      </button>
    </form>
  );
  const nota = (
    <p id="necesidad-nota" className="chat-pie">
      Lo lee una IA solo para entender tu búsqueda. No escribas datos personales.
    </p>
  );

  if (!empezada)
    return (
      <section className="chat chat-inicio" aria-labelledby="chat-h1">
        <div className="chat-columna">
          <h1 id="chat-h1" className="chat-h1">
            ¿Buscas conductores?
          </h1>
          <p className="chat-sub">
            Descríbenos qué necesitas y lo buscamos por ti. Los {MODELO_CONTACTOS.gratis} primeros
            contactos son gratis.
          </p>
          {compositorUI}
          {nota}
          <div className="chat-chips" role="group" aria-label="Ejemplos de búsqueda">
            {SUGERENCIAS.map((s) => (
              <button key={s} type="button" className="chat-chip" onClick={() => void enviar(s)}>
                {s}
              </button>
            ))}
          </div>
          <p className="chat-otras">
            ¿Prefieres que te escriban ellos? <Link to="/publicar">Publica una oferta gratis</Link>{" "}
            o{" "}
            <Link to="/conductores" search={{ provincia: undefined, pagina: undefined }}>
              mira todos los conductores
            </Link>
            .
          </p>
        </div>
      </section>
    );

  // Lo que se puede hacer en este momento de la conversación, bajo el último mensaje del asistente.
  const abiertas = (provincias.data?.ok ? provincias.data.datos.provincias : []).filter(
    (p) => p.abierta,
  );
  const err = (k: string) =>
    campos[k] && (
      <p id={`aviso-${k}-error`} className="campo-error">
        {campos[k]}
      </p>
    );
  const desc = (k: string) => (campos[k] ? `aviso-${k}-error` : undefined);
  let accion: ReactNode = null;
  if (!ocupado && vista === "provincia")
    accion = (
      <>
        {abiertas.length > 0 && (
          <div className="chat-chips">
            {abiertas.map((p) => (
              <button
                key={p.codigo}
                type="button"
                className="chat-chip"
                onClick={() => elegir(p.provincia, { ...criterios, provincia: p.codigo })}
              >
                {p.provincia} <small>{p.conductores} conductores</small>
              </button>
            ))}
          </div>
        )}
        <div className="mt-4 max-w-sm">
          <label htmlFor="otra-provincia" className="sr-only">
            {abiertas.length ? "Otra provincia" : "Provincia"}
          </label>
          <select
            id="otra-provincia"
            className="campo"
            defaultValue=""
            onChange={(e) =>
              e.target.value &&
              elegir(nombreProvincia(e.target.value) ?? "", {
                ...criterios,
                provincia: Number(e.target.value),
              })
            }
          >
            <option value="" disabled>
              {abiertas.length ? "Otra provincia…" : "Elige la provincia…"}
            </option>
            {PROVINCIAS_INE.map(([c, n]) => (
              <option key={c} value={c}>
                {n}
              </option>
            ))}
          </select>
        </div>
      </>
    );
  if (!ocupado && vista === "puesto")
    accion = (
      <div className="chat-chips">
        {PUESTOS.map((p) => (
          <button
            key={p.valor}
            type="button"
            className="chat-chip"
            onClick={() => elegir(p.texto, { ...criterios, puesto: p.valor })}
          >
            {p.texto}
          </button>
        ))}
      </div>
    );
  if (!ocupado && vista === "afinar")
    accion = (
      <div className="chat-chips">
        {alternativas.map((a, i) => (
          <button
            key={i}
            type="button"
            className="chat-chip"
            onClick={() => {
              decir("tu", a.pregunta.replace(/^¿Te vale /, "Me vale ").replace(/\?$/, ""));
              void buscar({ ...criterios, ...a.cambios });
            }}
          >
            {a.pregunta} <small>{a.texto}</small>
          </button>
        ))}
        <button
          type="button"
          className="chat-chip chat-chip-fuerte"
          onClick={() => {
            decir("tu", "No me vale. Avisadme cuando haya");
            pedirDatos();
          }}
        >
          No me vale: avisadme cuando haya
        </button>
      </div>
    );
  if (vista === "aviso")
    accion = (
      <form className="chat-tarjeta" onSubmit={avisar} noValidate aria-label="Datos para avisarte">
        <div className="campo-bloque">
          <label htmlFor="aviso-empresa" className="campo-etiqueta">
            Nombre de la empresa
          </label>
          <input
            id="aviso-empresa"
            name="empresa"
            className="campo"
            autoComplete="organization"
            maxLength={120}
            required
            aria-invalid={!!campos["empresa"]}
            aria-describedby={desc("empresa")}
          />
          {err("empresa")}
        </div>
        <div className="grid gap-[18px] sm:grid-cols-2">
          <div className="campo-bloque">
            <label htmlFor="aviso-email" className="campo-etiqueta">
              Correo electrónico
            </label>
            <input
              id="aviso-email"
              name="email"
              type="email"
              inputMode="email"
              autoCapitalize="none"
              autoComplete="email"
              spellCheck={false}
              className="campo"
              maxLength={190}
              required
              aria-invalid={!!campos["email"]}
              aria-describedby={desc("email")}
            />
            {err("email")}
          </div>
          <div className="campo-bloque">
            <label htmlFor="aviso-telefono" className="campo-etiqueta">
              Teléfono
            </label>
            <input
              id="aviso-telefono"
              name="telefono"
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              className="campo"
              maxLength={20}
              required
              aria-invalid={!!campos["telefono"]}
              aria-describedby={desc("telefono")}
            />
            {err("telefono")}
          </div>
        </div>
        <div aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
          <label>
            No rellenar
            <input name="web" tabIndex={-1} autoComplete="off" />
          </label>
        </div>
        <div className="grid gap-2">
          <label htmlFor="aviso-acepta" className="flex items-start gap-3 text-base text-blanco">
            <input
              id="aviso-acepta"
              type="checkbox"
              name="acepta"
              required
              className="mt-1 h-5 w-5 shrink-0"
              aria-invalid={!!campos["acepta"]}
              aria-describedby={desc("acepta")}
            />
            <span>
              He leído la{" "}
              <a
                href={LINKS.privacidad}
                target="_blank"
                rel="noopener noreferrer"
                className="underline underline-offset-4"
              >
                política de privacidad
              </a>
              . Usaremos estos datos solo para avisarte de esta búsqueda durante 90 días.
            </span>
          </label>
          {err("acepta")}
        </div>
        {errorAviso && (
          <p className="campo-error" role="alert">
            {errorAviso}
          </p>
        )}
        <div>
          <button type="submit" className="pill pill-primary" disabled={ocupado === "enviando"}>
            {ocupado === "enviando" ? "Guardando…" : "Avisadme"}
          </button>
        </div>
      </form>
    );
  if (!ocupado && (vista === "avisado" || vista === "error"))
    accion = (
      <div className="chat-chips">
        <Link to="/publicar" className="chat-chip">
          Publicar una oferta
        </Link>
        <Link
          to="/conductores"
          search={{ provincia: undefined, pagina: undefined }}
          className="chat-chip"
        >
          Ver todos los conductores
        </Link>
      </div>
    );

  return (
    <section className="chat" aria-labelledby="chat-h1">
      <h1 id="chat-h1" className="sr-only">
        Buscador de conductores
      </h1>
      <div className="chat-columna chat-hilo" aria-live="polite">
        {hilo.map((m, i) =>
          m.de === "tu" ? (
            <div key={m.id} className="chat-tu chat-entra">
              <span className="sr-only">Tú: </span>
              {m.texto}
            </div>
          ) : (
            <div key={m.id} className="chat-bot chat-entra">
              <Marca />
              <div className="min-w-0">
                <span className="sr-only">Breiko Jobs: </span>
                {m.texto}
                {i === hilo.length - 1 && accion}
              </div>
            </div>
          ),
        )}
        {ocupado && ocupado !== "enviando" && (
          <div className="chat-bot chat-entra" role="status">
            <Marca />
            <div>
              <span className="sr-only">
                {ocupado === "leyendo" ? "Leyendo lo que buscas…" : "Buscando conductores…"}
              </span>
              <span className="chat-escribe" aria-hidden="true">
                <span />
                <span />
                <span />
              </span>
            </div>
          </div>
        )}
      </div>
      <div ref={finRef} className="scroll-mb-40" />
      {vista === "resultados" && resultado && !ocupado && (
        <div className="chat-resultados chat-entra" aria-label="Conductores encontrados">
          <div className="grid items-stretch gap-6 md:grid-cols-2 xl:grid-cols-3">
            {resultado.conductores.map((c) => (
              <ConductorTarjeta
                key={c.ref}
                conductor={c}
                contactar={resultado.contactar}
                afinidad={c}
                accion="Ver candidato"
              />
            ))}
          </div>
          <ComoContactar />
        </div>
      )}
      <div className="chat-dock">
        <div className="chat-columna">
          {compositorUI}
          {nota}
        </div>
      </div>
    </section>
  );
}
