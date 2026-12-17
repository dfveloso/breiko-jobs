// Portada de Breiko Jobs: la empresa describe qué conductor necesita y lo buscamos.
// 17/12/2026 (Fran): fuera el aspecto de chat. Tras escribir, una espera con los pasos que se cumplen; si falta
// algo para buscar (provincia, qué va a conducir), se pregunta en tarjetas, como al crear una oferta; los
// resultados, en un carrusel de tarjetas de más a menos afinidad, con foto borrosa, nombre oculto y mapa de zonas.
// Sin conductores se proponen cambios que sí tienen (otra provincia, otro carné) y, si nada vale, se deja un aviso:
// correo automático cuando entre alguien que encaje y aviso al equipo (accion=avisarme).
// Lo que se escribe después en el cuadro de abajo se suma a lo que ya había y se vuelve a buscar.
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import useEmblaCarousel from "embla-carousel-react";
import { ArrowLeft, ArrowRight, ArrowUp, RotateCcw } from "lucide-react";
import React, {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import { FichaCandidato } from "@/components/breiko/FichaCandidato";
import { EsperaBusqueda } from "@/components/breiko/EsperaBusqueda";
import { ResultadoTarjeta, type ConductorResultado } from "@/components/breiko/ResultadoTarjeta";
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
  | "inicio"
  | "leyendo"
  | "pregunta"
  | "buscando"
  | "resultados"
  | "sin"
  | "aviso"
  | "avisado"
  | "error";
type Pregunta = "provincia" | "puesto";

const SESSION = "bb-jobs-portada";
const PUESTOS = [
  { valor: "camion", texto: "Camión", detalle: "Rígido, tráiler, cisterna, frigorífico…" },
  {
    valor: "autobus",
    texto: "Autobús o autocar",
    detalle: "Urbano, escolar, discrecional, línea…",
  },
];
// Ejemplos para empezar sin pensar (también enseñan qué se puede pedir).
const SUGERENCIAS = [
  "Tráiler frigorífico en Vigo, fuera entre semana",
  "Conductor C+E para nacional en Madrid",
  "Autobús escolar en Sevilla, media jornada",
];

/** Lo que se busca, en piezas cortas para la barra de arriba: «Madrid», «Camión», «C+E», «Con CAP»… */
function piezas(k: RespuestasAsistente, preguntas?: PreguntaAsistente[]) {
  const out: string[] = [];
  const prov = nombreProvincia(k["provincia"]);
  if (prov) out.push(prov);
  if (k["puesto"]) out.push(k["puesto"] === "autobus" ? "Autobús" : "Camión");
  for (const p of preguntas ?? []) {
    if (["provincia", "puesto"].includes(p.clave)) continue;
    const v = k[p.clave];
    if (v === undefined || v === null || v === "" || (Array.isArray(v) && !v.length)) continue;
    const ops = (p.depende ? p.opciones_por?.[String(k[p.depende])] : p.opciones) ?? [];
    const txt = (x: unknown) => ops.find((o) => o.valor === String(x))?.texto ?? String(x);
    if (p.clave === "sueldo") out.push(`${v} €/mes`);
    else if (p.clave === "experiencia" && !Number(v)) continue;
    else if (Array.isArray(v)) out.push(...v.map((x) => `Con ${txt(x)}`));
    else out.push(txt(v));
  }
  return out;
}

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

const espera = (ms: number) => new Promise((r) => setTimeout(r, ms));
const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;

/** El carrusel de resultados: deslizar, flechas, teclado y «2 de 6». */
function Carrusel({
  conductores,
  onVer,
}: {
  conductores: ConductorResultado[];
  onVer: (c: ConductorResultado) => void;
}) {
  const [ref, api] = useEmblaCarousel({
    align: "start",
    containScroll: "trimSnaps",
    inViewThreshold: 0.9,
    duration: 24,
  });
  const [actual, setActual] = useState(0);
  const [puede, setPuede] = useState({ antes: false, despues: false });
  const [visibles, setVisibles] = useState(1);
  const sync = useCallback(() => {
    if (!api) return;
    setActual(api.selectedScrollSnap());
    setPuede({ antes: api.canScrollPrev(), despues: api.canScrollNext() });
    setVisibles(Math.max(1, api.slidesInView().length));
  }, [api]);
  useEffect(() => {
    if (!api) return;
    sync();
    api.on("select", sync).on("reInit", sync).on("slidesInView", sync);
    return () => void api.off("select", sync).off("reInit", sync).off("slidesInView", sync);
  }, [api, sync]);
  const total = conductores.length;
  const desde = Math.min(actual + 1, total);
  const hasta = Math.min(actual + visibles, total);
  return (
    <div
      className="carrusel"
      role="region"
      aria-roledescription="carrusel"
      aria-label="Conductores encontrados"
      onKeyDown={(e) => {
        if (e.key === "ArrowLeft") {
          e.preventDefault();
          api?.scrollPrev();
        }
        if (e.key === "ArrowRight") {
          e.preventDefault();
          api?.scrollNext();
        }
      }}
    >
      {total > 1 && (
        <div className="carrusel-mandos">
          <button
            type="button"
            className="carrusel-flecha"
            onClick={() => api?.scrollPrev()}
            disabled={!puede.antes}
            aria-label="Conductores anteriores"
          >
            <ArrowLeft aria-hidden="true" />
          </button>
          <p className="carrusel-cuenta tabular-nums" aria-live="polite">
            {desde === hasta ? desde : `${desde}–${hasta}`} de {total}
          </p>
          <button
            type="button"
            className="carrusel-flecha"
            onClick={() => api?.scrollNext()}
            disabled={!puede.despues}
            aria-label="Conductores siguientes"
          >
            <ArrowRight aria-hidden="true" />
          </button>
        </div>
      )}
      <div className="carrusel-ventana" ref={ref}>
        <div className="carrusel-pista">
          {conductores.map((c, i) => (
            <div
              className="carrusel-item"
              key={c.ref}
              role="group"
              aria-roledescription="diapositiva"
              aria-label={`${i + 1} de ${total}`}
              style={{ animationDelay: `${Math.min(i, 4) * 70}ms` }}
            >
              <ResultadoTarjeta conductor={c} onVer={onVer} />
            </div>
          ))}
        </div>
      </div>
    </div>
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
  const [texto, setTexto] = useState("");
  const [criterios, setCriterios] = useState<RespuestasAsistente>({});
  const [paso, setPaso] = useState<0 | 1 | 2>(0);
  const [pregunta, setPregunta] = useState<Pregunta>("provincia");
  const [hechas, setHechas] = useState<Pregunta[]>([]); // las que se han preguntado en esta búsqueda, para «Atrás»
  const [resultado, setResultado] = useState<ResultadosAsistente>();
  const [ficha, setFicha] = useState<ConductorResultado | null>(null);
  const [alternativas, setAlternativas] = useState<AlternativaAsistente[]>([]);
  const [mensaje, setMensaje] = useState<ReactNode>(null); // lo que se dice arriba de lo que toca hacer
  const [acuse, setAcuse] = useState(""); // «Anotado: con CAP.» tras afinar
  const [campos, setCampos] = useState<Record<string, string>>({});
  const [errorAviso, setErrorAviso] = useState("");
  const [enviando, setEnviando] = useState(false);
  const cuadro = useRef<HTMLTextAreaElement>(null);
  const escena = useRef<HTMLDivElement>(null);
  const titulo = useRef<HTMLHeadingElement>(null);
  const seguirEscribiendo = useRef(false);
  const listaPreguntas = preguntas.data?.preguntas;
  const ocupado = vista === "leyendo" || vista === "buscando";

  useEffect(() => {
    try {
      const t = JSON.parse(sessionStorage.getItem(SESSION) ?? "null")?.texto;
      if (typeof t === "string" && !busquedaInicial) setTexto(t.slice(0, MAX_TEXTO));
    } catch {
      /* sin almacenamiento */
    }
    if (busquedaInicial) void buscar(busquedaInicial);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    try {
      sessionStorage.setItem(SESSION, JSON.stringify({ texto }));
    } catch {
      /* sin almacenamiento */
    }
  }, [texto]);
  useEffect(() => onVista?.(vista), [vista, onVista]);
  // Cada cambio de pantalla empieza arriba y con el foco en su título (sin moverlo de quien está escribiendo).
  useEffect(() => {
    if (vista === "inicio") return;
    const suave = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (window.scrollY > 0) window.scrollTo({ top: 0, behavior: suave ? "smooth" : "auto" });
    if (!ocupado && !seguirEscribiendo.current) titulo.current?.focus({ preventScroll: true });
  }, [vista, pregunta, ocupado]);
  useEffect(() => {
    if (
      vista !== "inicio" &&
      seguirEscribiendo.current &&
      window.matchMedia("(pointer: fine)").matches
    )
      cuadro.current?.focus({ preventScroll: true });
  }, [vista]);

  /** Lo que falta para buscar (provincia y qué va a conducir), o buscar ya. */
  function seguir(k: RespuestasAsistente) {
    setCriterios(k);
    const falta: Pregunta | null = !(Number(k["provincia"]) > 0)
      ? "provincia"
      : !k["puesto"]
        ? "puesto"
        : null;
    if (falta) {
      setPregunta(falta);
      setHechas((h) => (h.includes(falta) ? h : [...h, falta]));
      setVista("pregunta");
    } else void buscar(k);
  }
  async function enviar(t: string) {
    const nuevo = t.trim();
    if (!nuevo || ocupado) return;
    setTexto("");
    seguirEscribiendo.current = document.activeElement === cuadro.current && vista !== "inicio";
    setHechas([]);
    setMensaje(null);
    setPaso(0);
    setVista("leyendo");
    try {
      // Se lee solo lo nuevo y se suma a lo que ya había: «y con CAP» no cambia la provincia elegida.
      const [{ respuestas }] = await Promise.all([interpretarTexto(nuevo), espera(650)]);
      const k = listaPreguntas
        ? construirBusqueda(listaPreguntas, respuestas)
        : Object.fromEntries(Object.entries(respuestas).filter(([, v]) => v !== null));
      if (Number(respuestas["provincia"]) > 0) k["provincia"] = Number(respuestas["provincia"]);
      for (const [c, v] of Object.entries(k))
        if (v === null || (Array.isArray(v) && !v.length) || v === 0) delete k[c];
      // Lo que ya se había elegido y ahora no se menciona, se mantiene.
      const nuevos = { ...criterios, ...k };
      const antes = piezas(criterios, listaPreguntas);
      const nuevas = piezas(nuevos, listaPreguntas).filter((x) => !antes.includes(x));
      setAcuse(
        Object.keys(criterios).length
          ? nuevas.length
            ? `Anotado: ${nuevas.join(", ")}.`
            : "No he sacado nada nuevo de eso; sigo con lo que tenía."
          : "",
      );
      seguir(nuevos);
    } catch {
      setMensaje(null); // sin aviso de fallo: se pregunta lo que falta y ya
      seguir(criterios);
    }
  }
  function responder(k: RespuestasAsistente) {
    seguirEscribiendo.current = false;
    setMensaje(null);
    seguir(k);
  }
  async function buscar(k: RespuestasAsistente) {
    setCriterios(k);
    setPaso(1);
    setVista("buscando");
    const t = setTimeout(() => setPaso(2), 650);
    try {
      const [r] = await Promise.all([buscarConductores(k), espera(1300)]); // que se vea que está buscando
      setResultado({
        ...r,
        conductores: [...r.conductores].sort((a, b) => b.afinidad - a.afinidad),
      });
      setMensaje(null);
      if (r.total > 0) setVista("resultados");
      else sinConductores(k, undefined, r.alternativas);
    } catch (err) {
      if (err instanceof ErrorAsistente && err.pocos)
        sinConductores(k, err.provincia ?? nombreProvincia(k["provincia"]), err.alternativas);
      else {
        setMensaje(
          <p>{err instanceof Error ? err.message : "No he podido buscar los conductores."}</p>,
        );
        setVista("error");
      }
    } finally {
      clearTimeout(t);
    }
  }
  function sinConductores(
    k: RespuestasAsistente,
    pocosEn: string | undefined,
    alt: AlternativaAsistente[],
  ) {
    setAlternativas(alt);
    setMensaje(
      <p>
        {pocosEn
          ? `Todavía no hay conductores en ${pocosEn}.`
          : `Todavía no hay ningún ${resumen(k, listaPreguntas)} que encaje.`}{" "}
        {alt.length
          ? "Con uno de estos cambios sí los hay:"
          : "Déjanos tus datos y te escribimos en cuanto entre uno."}
      </p>,
    );
    if (alt.length) setVista("sin");
    else pedirDatos();
  }
  function pedirDatos() {
    setCampos({});
    setErrorAviso("");
    setVista("aviso");
  }
  function nuevaBusqueda() {
    setCriterios({});
    setResultado(undefined);
    setAcuse("");
    setMensaje(null);
    setHechas([]);
    seguirEscribiendo.current = false;
    setVista("inicio");
  }
  async function avisar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (enviando) return;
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
    setEnviando(true);
    try {
      await pedirAviso(datos);
      setMensaje(
        <p>
          Te hemos escrito a <strong>{datos.email}</strong> con tu búsqueda. Cuando entre un{" "}
          {resumen(criterios, listaPreguntas)}, te lo contamos por correo y, si hace falta, te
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
      setEnviando(false);
    }
  }

  // El cuadro de escribir: Intro envía y Mayúsculas+Intro hace otra línea.
  const empezada = vista !== "inicio";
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
            ? "Afina tu búsqueda: con CAP, fuera entre semana…"
            : "Ej.: Conductor de tráiler para frigorífico en Vigo, con CAP…"
        }
      />
      <button
        type="submit"
        className="chat-enviar"
        disabled={!texto.trim() || ocupado}
        aria-label="Buscar conductores"
      >
        <ArrowUp className="h-5 w-5" aria-hidden="true" strokeWidth={2.5} />
      </button>
    </form>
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
          <div className="chat-chips" role="group" aria-label="Ejemplos de búsqueda">
            {SUGERENCIAS.map((s) => (
              <button key={s} type="button" className="chat-chip" onClick={() => void enviar(s)}>
                {s}
              </button>
            ))}
          </div>
          <p className="chat-otras">
            ¿Prefieres que te escriban ellos? <Link to="/publicar">Publica una oferta gratis</Link>.
          </p>
        </div>
      </section>
    );

  const abiertas = (provincias.data?.ok ? provincias.data.datos.provincias : [])
    .filter((p) => p.abierta)
    .slice(0, 6); // las que más conductores tienen; el resto, en el desplegable
  const err = (k: string) =>
    campos[k] && (
      <p id={`aviso-${k}-error`} className="campo-error">
        {campos[k]}
      </p>
    );
  const desc = (k: string) => (campos[k] ? `aviso-${k}-error` : undefined);
  const lo = piezas(criterios, listaPreguntas);

  let cuerpo: ReactNode = null;
  if (vista === "leyendo" || vista === "buscando")
    cuerpo = (
      <EsperaBusqueda
        paso={vista === "leyendo" ? 0 : paso}
        donde={nombreProvincia(criterios["provincia"])}
      />
    );

  if (vista === "pregunta") {
    const n = hechas.indexOf(pregunta) + 1;
    const faltan: Pregunta[] = [];
    if (!(Number(criterios["provincia"]) > 0)) faltan.push("provincia");
    if (!criterios["puesto"]) faltan.push("puesto");
    const total = new Set([...hechas, ...faltan]).size;
    cuerpo = (
      <div className="bq-pregunta" key={pregunta}>
        {mensaje && <div className="bq-mensaje">{mensaje}</div>}
        <div className="asistente-progreso">
          <span className="tabular-nums">
            Pregunta {n} de {total}
          </span>
          <span className="barra" aria-hidden="true">
            <span style={{ width: `${(n / total) * 100}%` }} />
          </span>
        </div>
        {pregunta === "provincia" ? (
          <>
            <h2 ref={titulo} tabIndex={-1} className="bq-h2">
              ¿En qué provincia está el puesto?
            </h2>
            <p className="bq-sub">Te enseñamos a los conductores que trabajan allí.</p>
            {abiertas.length > 0 && (
              <div className="opciones bq-opciones">
                {abiertas.map((p) => (
                  <button
                    key={p.codigo}
                    type="button"
                    className="opcion"
                    onClick={() => responder({ ...criterios, provincia: p.codigo })}
                  >
                    <span className="opcion-t">{p.provincia}</span>
                    <span className="opcion-d">
                      {plural(p.conductores, "conductor", "conductores")}
                    </span>
                  </button>
                ))}
              </div>
            )}
            <div className="bq-otra">
              <label htmlFor="otra-provincia" className="campo-etiqueta">
                {abiertas.length ? "¿Otra provincia?" : "Provincia"}
              </label>
              <select
                id="otra-provincia"
                className="campo"
                defaultValue=""
                onChange={(e) =>
                  e.target.value && responder({ ...criterios, provincia: Number(e.target.value) })
                }
              >
                <option value="" disabled>
                  Elige la provincia…
                </option>
                {PROVINCIAS_INE.map(([c, nombre]) => (
                  <option key={c} value={c}>
                    {nombre}
                  </option>
                ))}
              </select>
            </div>
          </>
        ) : (
          <>
            <h2 ref={titulo} tabIndex={-1} className="bq-h2">
              ¿Qué va a conducir?
            </h2>
            <p className="bq-sub">Así buscamos el carné y la experiencia que hacen falta.</p>
            <div className="opciones opciones-grandes bq-opciones">
              {PUESTOS.map((p) => (
                <button
                  key={p.valor}
                  type="button"
                  className="opcion"
                  onClick={() => responder({ ...criterios, puesto: p.valor })}
                >
                  <span className="opcion-t">{p.texto}</span>
                  <span className="opcion-d">{p.detalle}</span>
                </button>
              ))}
            </div>
          </>
        )}
        {n > 1 && (
          <div className="asistente-nav">
            <button
              type="button"
              className="pill pill-secondary"
              onClick={() => {
                const anterior = hechas[n - 2]!;
                const k = { ...criterios };
                delete k[anterior];
                setCriterios(k);
                setPregunta(anterior);
              }}
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Atrás
            </button>
          </div>
        )}
      </div>
    );
  }

  if (vista === "resultados" && resultado)
    cuerpo = (
      <div
        className={`bq-resultados${resultado.total <= 2 ? " bq-uno" : ""}`}
        style={{ "--n": resultado.total } as React.CSSProperties}
      >
        <div className="bq-res-cab">
          <h2 ref={titulo} tabIndex={-1} className="bq-h2">
            {plural(resultado.total, "conductor", "conductores")} para tu puesto en{" "}
            {resultado.provincia}
          </h2>
          <p className="bq-sub">
            {acuse && <span className="bq-acuse">{acuse} </span>}
            Del que más encaja al que menos. Abre su perfil completo y contacta: la cuenta es gratis
            y los {MODELO_CONTACTOS.gratis} primeros contactos, también.
          </p>
        </div>
        <Carrusel conductores={resultado.conductores} onVer={setFicha} />
        <FichaCandidato
          conductor={ficha}
          contactar={resultado.contactar}
          onClose={() => setFicha(null)}
        />
      </div>
    );

  if (vista === "sin")
    cuerpo = (
      <div className="bq-pregunta">
        <h2 ref={titulo} tabIndex={-1} className="bq-h2">
          No hay nadie con todo lo que pides
        </h2>
        <div className="bq-sub">{mensaje}</div>
        <div className="opciones bq-opciones">
          {alternativas.map((a, i) => (
            <button
              key={i}
              type="button"
              className="opcion"
              onClick={() => {
                setAcuse("");
                void buscar({ ...criterios, ...a.cambios });
              }}
            >
              <span className="opcion-t">{a.pregunta}</span>
              <span className="opcion-d">{a.texto}</span>
            </button>
          ))}
        </div>
        <div className="asistente-nav">
          <button type="button" className="pill pill-secondary" onClick={pedirDatos}>
            No me vale: avisadme cuando haya
          </button>
        </div>
      </div>
    );

  if (vista === "aviso")
    cuerpo = (
      <div className="bq-pregunta">
        <h2 ref={titulo} tabIndex={-1} className="bq-h2">
          Te avisamos cuando haya
        </h2>
        <div className="bq-sub">
          {mensaje ?? (
            <p>
              Déjanos tus datos y te escribimos en cuanto entre un{" "}
              {resumen(criterios, listaPreguntas)}. Si lo prefieres, te llamamos.
            </p>
          )}
        </div>
        <form
          className="chat-tarjeta"
          onSubmit={avisar}
          noValidate
          aria-label="Datos para avisarte"
        >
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
            <button type="submit" className="pill pill-primary" disabled={enviando}>
              {enviando ? "Guardando…" : "Avisadme"}
            </button>
          </div>
        </form>
      </div>
    );

  if (vista === "avisado" || vista === "error")
    cuerpo = (
      <div className="bq-pregunta">
        <h2 ref={titulo} tabIndex={-1} className="bq-h2">
          {vista === "avisado" ? "Listo, te avisaremos" : "No hemos podido buscar"}
        </h2>
        <div className="bq-sub">{mensaje}</div>
        <div className="asistente-nav">
          {vista === "error" && (
            <button
              type="button"
              className="pill pill-primary"
              onClick={() => void buscar(criterios)}
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" /> Reintentar
            </button>
          )}
          <Link to="/publicar" className="pill pill-secondary">
            Publicar una oferta
          </Link>
        </div>
      </div>
    );

  return (
    <section className="chat bq" aria-labelledby="chat-h1">
      <h1 id="chat-h1" className="sr-only">
        Buscador de conductores
      </h1>
      <div className="bq-barra">
        <div className="bq-lo" aria-label="Lo que buscas">
          {lo.length ? (
            lo.map((x) => (
              <span key={x} className="bq-pieza">
                {x}
              </span>
            ))
          ) : (
            <span className="bq-pieza bq-pieza-vacia">Tu búsqueda</span>
          )}
        </div>
        <button type="button" className="bq-nueva" onClick={nuevaBusqueda}>
          Nueva búsqueda
        </button>
      </div>
      <div ref={escena} className="bq-escena" aria-busy={ocupado}>
        {cuerpo}
      </div>
      {(vista === "resultados" || vista === "sin" || vista === "avisado" || vista === "error") && (
        <div className="chat-dock">
          <div className="chat-columna">{compositorUI}</div>
        </div>
      )}
    </section>
  );
}
