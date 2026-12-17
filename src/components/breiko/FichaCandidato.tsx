// Ficha completa de un conductor de la portada (17/12/2026): todo lo que se sabe de él salvo la foto y el nombre.
// «Contactar» explica que hace falta una cuenta de Breiko Fleet (gratis) y abre aquí mismo el alta, con los mismos
// campos que el alta del portal. Al terminar, el portal se abre ya dentro, con esta búsqueda detrás y este conductor
// delante (lib/registro.ts y lib/jobs_alta.php en el WS).
import * as Dialog from "@radix-ui/react-dialog";
import { ArrowLeft, Check, LockKeyhole, MailCheck, MapPin, UserRound, X } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { MapaZonas } from "@/components/breiko/MapaZonas";
import type { ConductorResultado } from "@/components/breiko/ResultadoTarjeta";
import { LINKS } from "@/lib/provincias";
import { registrarEmpresa, ROLES } from "@/lib/registro";
import { enlaceContacto } from "@/lib/vitrina";

type Paso = "ficha" | "gratis" | "registro" | "entrando" | "correo";
type Campos = Record<string, string>;

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function Fila({ etiqueta, valor }: { etiqueta: string; valor: string | null | undefined }) {
  if (!valor) return null;
  return (
    <div className="fc-fila">
      <dt>{etiqueta}</dt>
      <dd>{valor}</dd>
    </div>
  );
}

function Campo({
  id,
  etiqueta,
  error,
  nota,
  opcional,
  ...input
}: {
  id: string;
  etiqueta: string;
  error?: string | undefined;
  nota?: string;
  opcional?: boolean;
} & React.InputHTMLAttributes<HTMLInputElement>) {
  const desc =
    [error ? `${id}-error` : "", nota ? `${id}-nota` : ""].filter(Boolean).join(" ") || undefined;
  return (
    <div className="campo-bloque">
      <label htmlFor={id} className="campo-etiqueta">
        {etiqueta}
        {opcional && <span className="fc-opcional"> (opcional)</span>}
      </label>
      <input id={id} className="campo" aria-invalid={!!error} aria-describedby={desc} {...input} />
      {nota && (
        <p id={`${id}-nota`} className="fc-nota">
          {nota}
        </p>
      )}
      {error && (
        <p id={`${id}-error`} className="campo-error">
          {error}
        </p>
      )}
    </div>
  );
}

export function FichaCandidato({
  conductor: c,
  contactar,
  onClose,
}: {
  conductor: ConductorResultado | null;
  contactar?: string | undefined;
  onClose: () => void;
}) {
  const [paso, setPaso] = useState<Paso>("ficha");
  const [parte, setParte] = useState(0); // del alta: 0 uso, 1 empresa, 2 acceso
  const [errores, setErrores] = useState<Campos>({});
  const [aviso, setAviso] = useState<{ texto: string; yaTiene: boolean } | null>(null);
  const [correo, setCorreo] = useState("");
  const form = useRef<HTMLFormElement>(null);
  const cuerpo = useRef<HTMLDivElement>(null);
  const titulo = useRef<HTMLHeadingElement>(null);

  // Cada conductor empieza en su ficha.
  useEffect(() => {
    if (c) {
      setPaso("ficha");
      setParte(0);
      setErrores({});
      setAviso(null);
    }
  }, [c]);
  // Al cambiar de paso, arriba y el foco en el título (lector de pantalla).
  useEffect(() => {
    cuerpo.current?.scrollTo({ top: 0 });
    titulo.current?.focus({ preventScroll: true });
  }, [paso, parte]);

  if (!c) return null;
  const destino = enlaceContacto(contactar, c.ref);
  const anios = `${c.anios_experiencia} ${c.anios_experiencia === 1 ? "año" : "años"}`;
  const donde = [
    c.provincia ? `Vive en ${c.provincia}` : "",
    c.tambien_en.length ? `también trabajaría en ${c.tambien_en.join(", ")}` : "",
  ]
    .filter(Boolean)
    .join(" · ");

  // Comprueba solo los campos de la parte visible del alta; el resto se queda para su parte.
  const validar = (cuales: string[]): boolean => {
    const fd = new FormData(form.current!);
    const v = (k: string) => String(fd.get(k) ?? "").trim();
    const e: Campos = {};
    for (const k of cuales) {
      if (k === "rol_deca" && !v(k)) e[k] = "Elige una opción.";
      if (k === "nombre" && v(k).length < 2) e[k] = "Escribe la razón social de la empresa.";
      if (k === "cif" && !/^[A-Za-z0-9-]{8,12}$/.test(v(k).replace(/\s/g, "")))
        e[k] = "Escribe el CIF o NIF, por ejemplo B12345678.";
      if (k === "email" && !EMAIL.test(v(k)))
        e[k] = "Escribe un correo válido, por ejemplo gestor@empresa.com.";
      if (k === "password" && v(k).length < 8) e[k] = "Mínimo 8 caracteres.";
      if (k === "password2" && v(k) !== v("password")) e[k] = "Las contraseñas no coinciden.";
    }
    setErrores(e);
    const primero = cuales.find((k) => e[k]);
    if (primero) form.current?.querySelector<HTMLElement>(`[name="${primero}"]`)?.focus();
    return !primero;
  };

  const siguiente = (ev: FormEvent) => {
    ev.preventDefault();
    setAviso(null);
    if (parte === 0 && validar(["rol_deca"])) return setParte(1);
    if (parte === 1 && validar(["nombre", "cif"])) return setParte(2);
    if (parte === 2 && validar(["email", "password", "password2"]) && destino) void crear();
  };

  const crear = async () => {
    const fd = new FormData(form.current!);
    if (String(fd.get("web") ?? "")) return; // relleno por un robot
    fd.delete("web");
    fd.set(
      "cif",
      String(fd.get("cif") ?? "")
        .replace(/\s/g, "")
        .toUpperCase(),
    );
    setPaso("entrando");
    const r = await registrarEmpresa(fd, destino!);
    if (r.tipo === "dentro") {
      window.location.assign(r.url);
      return;
    }
    if (r.tipo === "correo") {
      setCorreo(r.email);
      setPaso("correo");
      return;
    }
    setPaso("registro");
    setAviso({ texto: r.mensaje, yaTiene: r.yaTiene });
  };

  const atras = () => {
    setErrores({});
    setAviso(null);
    if (paso === "registro" && parte > 0) return setParte(parte - 1);
    setPaso(paso === "registro" ? "gratis" : "ficha");
  };

  const cabecera = (
    <header className="fc-cab">
      {paso !== "ficha" && paso !== "entrando" && paso !== "correo" ? (
        <button type="button" className="fc-icono" onClick={atras} aria-label="Atrás">
          <ArrowLeft aria-hidden="true" />
        </button>
      ) : (
        <span />
      )}
      {paso === "registro" && (
        <p className="fc-progreso" aria-live="polite">
          Paso {parte + 1} de 3
        </p>
      )}
      <Dialog.Close className="fc-icono" aria-label="Cerrar">
        <X aria-hidden="true" />
      </Dialog.Close>
    </header>
  );

  let contenido: React.ReactNode;
  let pie: React.ReactNode = null;
  let nombreDialogo = "Ficha del conductor";

  if (paso === "ficha") {
    contenido = (
      <>
        <div className="fc-quien">
          <div className="fc-avatar" aria-hidden="true">
            <UserRound />
          </div>
          <div className="min-w-0">
            <p className="fc-oculto">
              <LockKeyhole aria-hidden="true" /> Foto y nombre ocultos hasta que contactes
            </p>
            <Dialog.Title asChild>
              <h2 ref={titulo} tabIndex={-1} className="fc-h2">
                Conductor con {c.carnes.join(", ")}
              </h2>
            </Dialog.Title>
            {donde && (
              <p className="fc-donde">
                <MapPin aria-hidden="true" /> {donde}
              </p>
            )}
          </div>
          <p className="fc-afinidad">
            <strong className="tabular-nums">{c.afinidad}</strong> %<span>de afinidad</span>
          </p>
        </div>
        <Dialog.Description className="fc-resumen">{c.resumen}</Dialog.Description>

        {(c.encaja.length > 0 || c.no_encaja.length > 0) && (
          <section className="fc-seccion" aria-labelledby="fc-encaja">
            <h3 id="fc-encaja">Con tu búsqueda</h3>
            <ul className="rt-encaja fc-encaja">
              {c.encaja.map((t, i) => (
                <li key={i}>
                  <Check aria-hidden="true" />
                  {t}
                </li>
              ))}
              {c.no_encaja.map((t, i) => (
                <li key={`n${i}`} className="rt-no">
                  <span aria-hidden="true" />
                  {t}
                </li>
              ))}
            </ul>
          </section>
        )}

        <section className="fc-seccion" aria-labelledby="fc-perfil">
          <h3 id="fc-perfil">Su perfil</h3>
          <dl className="fc-datos">
            <Fila etiqueta="Carnés" valor={c.carnes.join(", ")} />
            <Fila etiqueta="Experiencia" valor={anios} />
            <Fila etiqueta="Ha trabajado en" valor={c.experiencia.join(", ")} />
            <Fila etiqueta="Certificados" valor={c.certificados.join(", ")} />
            <Fila etiqueta="Rutas" valor={c.rutas.join(", ")} />
            <Fila etiqueta="Noches fuera" valor={c.noches_fuera} />
            <Fila etiqueta="Especialidades" valor={c.especialidades.join(", ")} />
            <Fila etiqueta="Puede empezar" valor={c.incorporacion || "No indicado"} />
          </dl>
        </section>

        {(c.zonas.length > 0 || c.actividad.viajes > 0) && (
          <section className="fc-seccion" aria-labelledby="fc-mueve">
            <h3 id="fc-mueve">Por dónde se mueve</h3>
            {c.actividad.viajes > 0 && (
              <p className="fc-actividad">
                {c.actividad.viajes} viajes y {c.actividad.km.toLocaleString("es-ES")} km con Breiko
                en los últimos {c.actividad.dias} días
                {c.actividad.pct_larga !== null
                  ? `, el ${c.actividad.pct_larga} % de larga distancia`
                  : ""}
                .
              </p>
            )}
            <MapaZonas zonas={c.zonas} ancho={560} alto={200} />
          </section>
        )}
      </>
    );
    pie = (
      <button
        type="button"
        className="pill pill-primary w-full"
        disabled={!destino}
        onClick={() => setPaso("gratis")}
      >
        Contactar con el candidato
      </button>
    );
  } else if (paso === "gratis") {
    nombreDialogo = "Crea tu cuenta gratis";
    contenido = (
      <div className="fc-gratis">
        <Dialog.Title asChild>
          <h2 ref={titulo} tabIndex={-1} className="fc-h2 fc-grande">
            Para contactar, crea tu cuenta gratis
          </h2>
        </Dialog.Title>
        <Dialog.Description className="fc-resumen">
          Los conductores se contactan desde Breiko Fleet, el portal de empresas de Breiko.
          Registrarse es totalmente gratuito.
        </Dialog.Description>
        <ul className="fc-ventajas">
          <li>
            <Check aria-hidden="true" /> Sin tarjeta y sin compromiso.
          </li>
          <li>
            <Check aria-hidden="true" /> Entras al momento, con este conductor abierto.
          </li>
          <li>
            <Check aria-hidden="true" /> Tu búsqueda sigue ahí para ver al resto de candidatos.
          </li>
          <li>
            <Check aria-hidden="true" /> Le haces una oferta y, si acepta en 72 horas, ves sus
            datos. Los 3 primeros contactos son gratis.
          </li>
        </ul>
      </div>
    );
    pie = (
      <div className="fc-pie-doble">
        <button
          type="button"
          className="pill pill-primary w-full"
          onClick={() => setPaso("registro")}
        >
          Registrarme gratis
        </button>
        {destino && (
          <a className="fc-enlace" href={destino}>
            Ya tengo cuenta: entrar
          </a>
        )}
      </div>
    );
  } else if (paso === "registro" || paso === "entrando") {
    nombreDialogo = "Alta en Breiko Fleet";
    const enviando = paso === "entrando";
    const titulos = ["¿Cómo vas a usar Breiko Fleet?", "Tu empresa", "Tu acceso"];
    contenido = (
      <form
        ref={form}
        id="fc-alta"
        onSubmit={siguiente}
        noValidate
        className="fc-form"
        aria-busy={enviando}
      >
        <Dialog.Title asChild>
          <h2 ref={titulo} tabIndex={-1} className="fc-h2 fc-grande">
            {titulos[parte]}
          </h2>
        </Dialog.Title>
        <Dialog.Description className="sr-only">
          Alta gratuita de tu empresa en Breiko Fleet.
        </Dialog.Description>

        <fieldset
          hidden={parte !== 0}
          className="fc-roles"
          aria-describedby={errores["rol_deca"] ? "rol-error" : undefined}
        >
          <legend className="sr-only">Cómo vas a usar Breiko Fleet</legend>
          {ROLES.map((r) => (
            <label key={r.valor} className="opcion fc-rol">
              <input
                type="radio"
                name="rol_deca"
                value={r.valor}
                className="sr-only"
                onChange={() => setErrores({})}
              />
              <span className="opcion-t">{r.titulo}</span>
              <span className="opcion-d">{r.texto}</span>
            </label>
          ))}
          {errores["rol_deca"] && (
            <p id="rol-error" className="campo-error">
              {errores["rol_deca"]}
            </p>
          )}
        </fieldset>

        <div hidden={parte !== 1} className="fc-campos">
          <Campo
            id="fc-nombre"
            name="nombre"
            etiqueta="Razón social"
            autoComplete="organization"
            maxLength={150}
            placeholder="Ej.: Transportes Ejemplo S.L."
            error={errores["nombre"]}
          />
          <div className="fc-dos">
            <Campo
              id="fc-cif"
              name="cif"
              etiqueta="CIF"
              autoCapitalize="characters"
              autoComplete="off"
              spellCheck={false}
              maxLength={14}
              placeholder="Ej.: B12345678"
              error={errores["cif"]}
            />
            <Campo
              id="fc-telefono"
              name="telefono"
              etiqueta="Teléfono"
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              maxLength={20}
              placeholder="Ej.: 600 000 000"
              opcional
            />
          </div>
        </div>

        <div hidden={parte !== 2} className="fc-campos">
          <Campo
            id="fc-email"
            name="email"
            etiqueta="Correo de acceso"
            type="email"
            inputMode="email"
            autoComplete="email"
            autoCapitalize="none"
            spellCheck={false}
            maxLength={190}
            placeholder="Ej.: gestor@empresa.com"
            error={errores["email"]}
            nota="Si este correo ya tiene una cuenta personal en Breiko, pasará a ser la de la empresa. Usa otro si quieres seguir conduciendo con tu cuenta personal."
          />
          <div className="fc-dos">
            <Campo
              id="fc-password"
              name="password"
              etiqueta="Contraseña"
              type="password"
              autoComplete="new-password"
              minLength={8}
              maxLength={100}
              error={errores["password"]}
              nota="Mínimo 8 caracteres."
            />
            <Campo
              id="fc-password2"
              name="password2"
              etiqueta="Repite la contraseña"
              type="password"
              autoComplete="new-password"
              maxLength={100}
              error={errores["password2"]}
            />
          </div>
          <details className="fc-mas">
            <summary>Dirección, contacto, logo y código promocional (opcional)</summary>
            <div className="fc-campos">
              <Campo
                id="fc-direccion"
                name="direccion"
                etiqueta="Dirección"
                autoComplete="street-address"
                maxLength={200}
                placeholder="Calle, número, nave…"
              />
              <div className="fc-dos">
                <Campo
                  id="fc-localidad"
                  name="localidad"
                  etiqueta="Localidad"
                  autoComplete="address-level2"
                  maxLength={100}
                />
                <Campo
                  id="fc-provincia"
                  name="provincia"
                  etiqueta="Provincia"
                  autoComplete="address-level1"
                  maxLength={100}
                />
              </div>
              <div className="fc-dos">
                <Campo
                  id="fc-contacto"
                  name="contacto_nombre"
                  etiqueta="Persona de contacto"
                  autoComplete="name"
                  maxLength={120}
                />
                <Campo
                  id="fc-cargo"
                  name="contacto_cargo"
                  etiqueta="Cargo"
                  autoComplete="organization-title"
                  maxLength={80}
                  placeholder="Gestor de flota"
                />
              </div>
              <div className="fc-dos">
                <Campo
                  id="fc-logo"
                  name="logo"
                  etiqueta="Logo de la empresa"
                  type="file"
                  accept="image/*"
                  className="campo fc-archivo"
                />
                <Campo
                  id="fc-promo"
                  name="codigo_promo"
                  etiqueta="Código promocional"
                  autoComplete="off"
                  maxLength={40}
                />
              </div>
            </div>
          </details>
          <p className="fc-legal">
            Al crear la cuenta aceptas la{" "}
            <a href={LINKS.privacidad} target="_blank" rel="noopener noreferrer">
              política de privacidad
            </a>{" "}
            de Breiko. Te mandaremos un correo para confirmarlo.
          </p>
        </div>

        <div aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
          <label>
            No rellenar
            <input name="web" tabIndex={-1} autoComplete="off" />
          </label>
        </div>

        {aviso && (
          <div className="fc-aviso" role="alert">
            <p>{aviso.texto}</p>
            {aviso.yaTiene && destino && (
              <a className="fc-enlace" href={destino}>
                Entrar con mi cuenta
              </a>
            )}
          </div>
        )}
      </form>
    );
    pie = (
      <button type="submit" form="fc-alta" className="pill pill-primary w-full" disabled={enviando}>
        {enviando ? "Creando tu cuenta…" : parte < 2 ? "Seguir" : "Crear cuenta y contactar"}
      </button>
    );
  } else {
    nombreDialogo = "Revisa tu correo";
    contenido = (
      <div className="fc-gratis">
        <MailCheck className="fc-sobre" aria-hidden="true" />
        <Dialog.Title asChild>
          <h2 ref={titulo} tabIndex={-1} className="fc-h2 fc-grande">
            Confirma tu correo para entrar
          </h2>
        </Dialog.Title>
        <Dialog.Description className="fc-resumen">
          Esta empresa ya estaba dada de alta en Breiko Fleet. Te hemos enviado un enlace a{" "}
          {correo || "tu correo"}: al abrirlo entrarás con este conductor abierto.
        </Dialog.Description>
      </div>
    );
    pie = (
      <Dialog.Close className="pill pill-secondary w-full">Volver a los candidatos</Dialog.Close>
    );
  }

  return (
    <Dialog.Root open onOpenChange={(abierto) => !abierto && paso !== "entrando" && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fc-fondo" />
        <Dialog.Content
          className="fc"
          aria-label={nombreDialogo}
          onOpenAutoFocus={(e) => {
            e.preventDefault();
            titulo.current?.focus();
          }}
        >
          {cabecera}
          <div ref={cuerpo} className="fc-cuerpo">
            {contenido}
          </div>
          {pie && <footer className="fc-pie">{pie}</footer>}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
