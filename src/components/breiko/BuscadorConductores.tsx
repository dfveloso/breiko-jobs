// Portada de Breiko Jobs (17/12/2026): la empresa describe qué conductor necesita y se lo buscamos.
// Con la provincia ya se busca; si falta, se pregunta solo lo mínimo (provincia y qué va a conducir).
// Sin conductores, se proponen cambios que sí tienen (otra provincia, otro carné) y, si nada vale,
// se deja un aviso: correo automático cuando entre alguien que encaje y aviso al equipo (accion=avisarme).
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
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

type Vista = "inicio" | "provincia" | "puesto" | "resultados" | "afinar" | "aviso" | "avisado";
const SESSION = "bb-jobs-portada";
const PUESTOS = [
  { valor: "camion", texto: "Camión" },
  { valor: "autobus", texto: "Autobús o autocar" },
];

/** «conductor de camión con C+E en A Coruña»: la búsqueda en una línea, para los títulos y el aviso. */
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

export function BuscadorConductores({
  busquedaInicial,
  onVista,
}: {
  busquedaInicial?: RespuestasAsistente | undefined;
  onVista?: (v: Vista) => void;
}) {
  // Las preguntas solo sirven para limpiar lo que entiende la IA: la portada no espera por ellas.
  const preguntas = useQuery({ ...asistenteQueryOptions, enabled: true });
  const provincias = useQuery({
    queryKey: ["vitrina-provincias"],
    queryFn: ({ signal }) => obtenerProvincias(signal),
    staleTime: 60000,
    retry: false,
  });
  const [vista, setVista] = useState<Vista>("inicio");
  const [texto, setTexto] = useState("");
  const [criterios, setCriterios] = useState<RespuestasAsistente>({});
  const [ocupado, setOcupado] = useState<"" | "leyendo" | "buscando" | "enviando">("");
  const [error, setError] = useState("");
  const [resultado, setResultado] = useState<ResultadosAsistente>();
  const [alternativas, setAlternativas] = useState<AlternativaAsistente[]>([]);
  const [pocosEn, setPocosEn] = useState<string>();
  const [campos, setCampos] = useState<Record<string, string>>({});
  const [avisadoA, setAvisadoA] = useState("");
  const titulo = useRef<HTMLHeadingElement>(null);
  const cambiada = useRef(false);

  useEffect(() => {
    try {
      const t = JSON.parse(sessionStorage.getItem(SESSION) ?? "null")?.texto;
      if (typeof t === "string") setTexto(t.slice(0, MAX_TEXTO));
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
  // Enviar el aviso no cambia de pantalla: el foco se queda en el formulario (o va al campo con error).
  const pantalla = ocupado === "enviando" ? "" : ocupado;
  useEffect(() => {
    onVista?.(vista);
    if (!cambiada.current) {
      cambiada.current = true;
      return;
    } // al cargar la portada no se roba el foco
    titulo.current?.focus({ preventScroll: true });
    window.scrollTo({ top: 0, behavior: "instant" });
  }, [vista, pantalla, onVista]);

  /** Lo que falta para buscar (provincia y qué va a conducir), o buscar ya. */
  function seguir(k: RespuestasAsistente) {
    setCriterios(k);
    setError("");
    if (!(Number(k["provincia"]) > 0)) setVista("provincia");
    else if (!k["puesto"]) setVista("puesto");
    else void buscar(k);
  }
  async function interpretar(e: FormEvent) {
    e.preventDefault();
    if (ocupado) return;
    if (!texto.trim()) {
      setError(
        "Escribe qué conductor necesitas: por ejemplo, dónde, qué va a conducir y con qué carné.",
      );
      return;
    }
    setError("");
    setOcupado("leyendo");
    try {
      const { respuestas } = await interpretarTexto(texto.trim());
      // Con las preguntas cargadas se descarta lo que no encaja; la provincia se respeta aunque esté cerrada
      // (así se llega a las alternativas y al aviso en vez de volver a preguntar).
      const k = preguntas.data
        ? construirBusqueda(preguntas.data.preguntas, respuestas)
        : Object.fromEntries(Object.entries(respuestas).filter(([, v]) => v !== null));
      if (Number(respuestas["provincia"]) > 0) k["provincia"] = Number(respuestas["provincia"]);
      seguir(k);
    } catch (err) {
      // Sin IA (cupo del día, caída): se pregunta lo mínimo y se busca igual.
      setError(
        err instanceof Error ? `${err.message} Te hacemos dos preguntas y lo buscamos igual.` : "",
      );
      seguir({});
    } finally {
      setOcupado("");
    }
  }
  async function buscar(k: RespuestasAsistente) {
    setCriterios(k);
    setError("");
    setOcupado("buscando");
    try {
      const r = await buscarConductores(k);
      setResultado(r);
      setPocosEn(undefined);
      if (r.total > 0) setVista("resultados");
      else {
        setAlternativas(r.alternativas);
        setVista(r.alternativas.length ? "afinar" : "aviso");
      }
    } catch (err) {
      if (err instanceof ErrorAsistente && err.pocos) {
        setPocosEn(err.provincia ?? nombreProvincia(k["provincia"]));
        setAlternativas(err.alternativas);
        setVista(err.alternativas.length ? "afinar" : "aviso");
      } else {
        setError(err instanceof Error ? err.message : "No hemos podido buscar los conductores.");
        setVista("inicio");
      }
    } finally {
      setOcupado("");
    }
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
    setError("");
    setOcupado("enviando");
    try {
      await pedirAviso(datos);
      setAvisadoA(datos.email);
      setVista("avisado");
    } catch (err) {
      if (err instanceof ErrorAsistente && err.campos) {
        const primero = Object.keys(err.campos)[0];
        setCampos(err.campos);
        setTimeout(() => document.getElementById(`aviso-${primero}`)?.focus(), 0);
      }
      setError(err instanceof Error ? err.message : "No hemos podido guardar tu aviso.");
    } finally {
      setOcupado("");
    }
  }
  function otraBusqueda() {
    setError("");
    setCampos({});
    setResultado(undefined);
    setVista("inicio");
  }

  const aviso = error && (
    <p className="campo-error mt-6" role="alert">
      {error}
    </p>
  );
  const h1 = (t: ReactNode, extra = "") => (
    <h1 ref={titulo} tabIndex={-1} className={`asistente-h1 ${extra}`}>
      {t}
    </h1>
  );

  if (ocupado === "leyendo" || ocupado === "buscando")
    return (
      <section className="asistente-pregunta" aria-busy="true">
        {h1(
          <span role="status">
            {ocupado === "leyendo" ? "Leyendo lo que buscas…" : "Buscando conductores…"}
          </span>,
        )}
        <div className="redactando mt-10" aria-hidden="true">
          <span />
          <span />
          <span />
        </div>
      </section>
    );

  if (vista === "provincia") {
    const abiertas = (provincias.data?.ok ? provincias.data.datos.provincias : []).filter(
      (p) => p.abierta,
    );
    return (
      <section className="asistente-pregunta">
        {h1("¿Dónde está el puesto?")}
        <p className="asistente-sub">Buscamos conductores que vivan o quieran trabajar allí.</p>
        {aviso}
        <fieldset className="grupo asistente-controles">
          <legend className="sr-only">Provincia del puesto</legend>
          {abiertas.length > 0 && (
            <div className="opciones opciones-compactas">
              {abiertas.map((p) => (
                <label className="opcion" key={p.codigo}>
                  <input
                    type="radio"
                    name="provincia"
                    value={p.codigo}
                    onChange={() => seguir({ ...criterios, provincia: p.codigo })}
                  />
                  <span className="opcion-t">{p.provincia}</span>
                  <span className="opcion-d">{p.conductores} conductores</span>
                </label>
              ))}
            </div>
          )}
          <div className="campo-bloque max-w-md">
            <label htmlFor="otra-provincia" className="campo-etiqueta">
              {abiertas.length ? "Otra provincia" : "Provincia"}
            </label>
            <select
              id="otra-provincia"
              className="campo"
              defaultValue=""
              onChange={(e) =>
                e.target.value && seguir({ ...criterios, provincia: Number(e.target.value) })
              }
            >
              <option value="" disabled>
                Elige la provincia
              </option>
              {PROVINCIAS_INE.map(([c, n]) => (
                <option key={c} value={c}>
                  {n}
                </option>
              ))}
            </select>
          </div>
        </fieldset>
        <div className="asistente-nav">
          <button type="button" className="pill pill-secondary" onClick={otraBusqueda}>
            Atrás
          </button>
        </div>
      </section>
    );
  }

  if (vista === "puesto")
    return (
      <section className="asistente-pregunta">
        {h1("¿Qué va a conducir?")}
        {aviso}
        <fieldset className="grupo asistente-controles">
          <legend className="sr-only">Qué va a conducir</legend>
          <div className="opciones opciones-grandes">
            {PUESTOS.map((p) => (
              <label className="opcion" key={p.valor}>
                <input
                  type="radio"
                  name="puesto"
                  value={p.valor}
                  onChange={() => seguir({ ...criterios, puesto: p.valor })}
                />
                <span className="opcion-t">{p.texto}</span>
              </label>
            ))}
          </div>
        </fieldset>
        <div className="asistente-nav">
          <button
            type="button"
            className="pill pill-secondary"
            onClick={() => setVista(criterios["provincia"] ? "inicio" : "provincia")}
          >
            Atrás
          </button>
        </div>
      </section>
    );

  if (vista === "resultados" && resultado)
    return (
      <section aria-label="Conductores encontrados">
        {h1(
          `${resultado.total} ${resultado.total === 1 ? "conductor" : "conductores"} para tu puesto en ${resultado.provincia}`,
          "max-w-4xl",
        )}
        <p className="asistente-sub">
          Pulsa «Ver candidato» para ver su perfil y contactar. Si no tienes cuenta, la creas gratis
          y tienes {MODELO_CONTACTOS.gratis} contactos gratis.
        </p>
        <div className="mt-5 flex flex-wrap gap-x-6 gap-y-2 text-base">
          <button type="button" className="min-h-11 underline underline-offset-4 hover:text-blanco" onClick={otraBusqueda}>
            Cambiar la búsqueda
          </button>
          <Link
            to="/conductores"
            search={{ provincia: Number(criterios["provincia"]), pagina: undefined }}
            className="inline-flex min-h-11 items-center underline underline-offset-4 hover:text-blanco"
          >
            Ver todos los de {resultado.provincia}
          </Link>
        </div>
        <div className="mt-10 grid items-stretch gap-6 md:grid-cols-2 xl:grid-cols-3">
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
      </section>
    );

  if (vista === "afinar")
    return (
      <section className="asistente-pregunta">
        {h1(
          pocosEn
            ? `Todavía hay pocos conductores en ${pocosEn}`
            : "Todavía no hay conductores que encajen",
        )}
        <p className="asistente-sub">
          Buscabas {resumen(criterios, preguntas.data?.preguntas)}. Con uno de estos cambios sí los
          hay:
        </p>
        <div className="asistente-controles">
          <div className="opciones">
            {alternativas.map((a, i) => (
              <button
                type="button"
                key={i}
                className="opcion text-left"
                onClick={() => void buscar({ ...criterios, ...a.cambios })}
              >
                <span className="opcion-t">{a.pregunta}</span>
                <span className="opcion-d">{a.texto}</span>
              </button>
            ))}
          </div>
        </div>
        <div className="asistente-nav">
          <button type="button" className="pill pill-secondary" onClick={otraBusqueda}>
            Cambiar la búsqueda
          </button>
          <button
            type="button"
            className="pill pill-primary whitespace-normal"
            onClick={() => {
              setError("");
              setVista("aviso");
            }}
          >
            No me vale: avisadme cuando haya
          </button>
        </div>
      </section>
    );

  if (vista === "aviso") {
    const err = (k: string) =>
      campos[k] && (
        <p id={`aviso-${k}-error`} className="campo-error">
          {campos[k]}
        </p>
      );
    const desc = (k: string) => (campos[k] ? `aviso-${k}-error` : undefined);
    return (
      <section className="asistente-pregunta">
        {h1("Te avisamos en cuanto haya")}
        <p className="asistente-sub">
          Ahora no hay{" "}
          {resumen(criterios, preguntas.data?.preguntas).replace(/^conductor/, "conductores")} que
          encajen. Déjanos tus datos: te escribimos en cuanto entre uno y, si lo prefieres, te
          llamamos.
        </p>
        <form className="asistente-controles" onSubmit={avisar} noValidate>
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
          <div aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
            <label>
              No rellenar
              <input name="web" tabIndex={-1} autoComplete="off" />
            </label>
          </div>
          <div className="grid gap-2">
            <label className="flex items-start gap-3 text-base">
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
          {!Object.keys(campos).length && aviso}
          <div className="asistente-nav !mt-0">
            <button
              type="button"
              className="pill pill-secondary"
              onClick={() => setVista(alternativas.length ? "afinar" : "inicio")}
            >
              Atrás
            </button>
            <button type="submit" className="pill pill-primary" disabled={ocupado === "enviando"}>
              {ocupado === "enviando" ? "Guardando…" : "Avisadme"}
            </button>
          </div>
        </form>
      </section>
    );
  }

  if (vista === "avisado")
    return (
      <section className="asistente-pregunta">
        {h1("Listo, te avisaremos")}
        <p className="asistente-sub" role="status">
          Te hemos escrito a {avisadoA} con tu búsqueda. Cuando entre un{" "}
          {resumen(criterios, preguntas.data?.preguntas)}, te lo contamos por correo; si hace falta,
          te llamamos. Puedes darte de baja desde el propio correo.
        </p>
        <div className="mt-8 flex flex-wrap gap-3">
          <button type="button" className="pill pill-primary" onClick={otraBusqueda}>
            Hacer otra búsqueda
          </button>
          <Link to="/publicar" className="pill pill-secondary">
            Publicar una oferta
          </Link>
        </div>
      </section>
    );

  return (
    <section className="asistente-pregunta portada-buscador">
      {h1("¿Buscas conductores?")}
      <p className="asistente-sub">
        Descríbenos qué necesitas y lo buscamos por ti. Los {MODELO_CONTACTOS.gratis} primeros
        contactos son gratis.
      </p>
      <form className="asistente-controles" onSubmit={interpretar}>
        <div className="campo-bloque">
          <label htmlFor="necesidad" className="campo-etiqueta">
            Qué conductor necesitas
          </label>
          <textarea
            id="necesidad"
            name="necesidad"
            className="campo campo-area"
            maxLength={MAX_TEXTO}
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            placeholder="Ej.: Conductor de tráiler para frigorífico en Vigo, fuera entre semana, con CAP…"
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.metaKey || e.ctrlKey))
                e.currentTarget.form?.requestSubmit();
            }}
            aria-describedby="necesidad-nota"
          />
          <p id="necesidad-nota" className="asistente-nota !mt-1">
            Lo lee una IA solo para entender tu búsqueda. No escribas datos personales.
          </p>
        </div>
        {aviso}
        <div className="flex flex-wrap items-center gap-x-6 gap-y-4">
          <button type="submit" className="pill pill-primary">
            Buscar conductores
          </button>
          <Link to="/conductores/asistente" className="text-base underline underline-offset-4">
            Prefiero contestar preguntas
          </Link>
        </div>
      </form>
      <p className="mt-10 text-base text-secundario">
        ¿Prefieres que te escriban ellos?{" "}
        <Link to="/publicar" className="text-blanco underline underline-offset-4">
          Publica una oferta gratis
        </Link>{" "}
        o{" "}
        <Link
          to="/conductores"
          search={{ provincia: undefined, pagina: undefined }}
          className="text-blanco underline underline-offset-4"
        >
          mira todos los conductores
        </Link>
        .
      </p>
    </section>
  );
}
