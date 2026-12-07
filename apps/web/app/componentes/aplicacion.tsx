"use client";

import { type FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { accion, ADMIN, CAMPO, type Accion, texto } from "../lib/acciones";
import { consultar, enlaceArchivo, ErrorSolicitud, solicitar, type Cuerpo } from "../lib/api";
import { conBloqueoDeEnvio, enviado, guardarInstantanea, leerInstantanea, pendiente, pendientes, type ComandoLocal } from "../lib/local";
import { roles, type Catalogos, type Contrato, type Periodo, type Sesion } from "../lib/modelo";
import { Conformidades, Evaluaciones, Evidencias, Inspecciones, Programas, type Flujo } from "./flujo-prioritario";
import { Expedientes, Observaciones, Penalidades } from "./flujo-complementario";
import { Resumen } from "./resumen";
import { Historial } from "./historial";
import { Aviso, ErrorVisible, Formulario, Panel, Vacio } from "./ui";

const sesionClave = "sictram.sesion";
const contratoClave = "sictram.contrato";
const periodoClave = "sictram.periodo";
const perfiles = [
  { etiqueta: "Administración del contrato", correo: "administracion@sictram.example" },
  { etiqueta: "Supervisor de campo", correo: "supervision@sictram.example" },
  { etiqueta: "Área usuaria", correo: "area.usuaria@sictram.example" },
  { etiqueta: "Contratista", correo: "contratista@sictram.example" },
];
const navegacion = [
  { id: "resumen", etiqueta: "Resumen", icono: "▦", grupo: "" },
  { id: "programas", etiqueta: "Programas", icono: "▤", grupo: "Supervisión" },
  { id: "inspecciones", etiqueta: "Inspecciones", icono: "⌖", grupo: "Supervisión" },
  { id: "evidencias", etiqueta: "Evidencias", icono: "▧", grupo: "Supervisión" },
  { id: "evaluaciones", etiqueta: "Evaluaciones", icono: "≋", grupo: "Evaluación y cierre" },
  { id: "observaciones", etiqueta: "Observaciones", icono: "◇", grupo: "Evaluación y cierre" },
  { id: "conformidad", etiqueta: "Conformidades", icono: "✓", grupo: "Evaluación y cierre" },
  { id: "expedientes", etiqueta: "Expedientes", icono: "▣", grupo: "Evaluación y cierre" },
  { id: "penalidades", etiqueta: "Penalidades", icono: "∑", grupo: "Evaluación y cierre" },
  { id: "historial", etiqueta: "Historial", icono: "◷", grupo: "Seguimiento" },
];
const disponiblesCampo = new Set(["resumen", "programas", "inspecciones", "evidencias", "observaciones", "historial"]);
const mesActual = () => new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", timeZone: "America/Lima" })
  .formatToParts(new Date()).filter((parte) => parte.type === "year" || parte.type === "month")
  .sort((a, b) => a.type === b.type ? 0 : a.type === "year" ? -1 : 1).map(({ value }) => value).join("-");

function Marca({ secundaria = false }: { secundaria?: boolean }) {
  return <div className={`marca ${secundaria ? "marca-secundaria" : ""}`}>
    <div className="marca-icono" aria-hidden="true"><span /><span /><span /></div>
    <div><strong>SICTRAM</strong><small>Supervisión contractual</small></div>
  </div>;
}

function Acceso({ entrar }: { entrar: (sesion: Sesion) => void }) {
  const [correo, setCorreo] = useState("");
  const [clave, setClave] = useState("");
  const [espera, setEspera] = useState(false);
  const [arranque, setArranque] = useState(false);
  const [error, setError] = useState<unknown>(null);

  async function autenticar(evento: FormEvent) {
    evento.preventDefault();
    setEspera(true);
    setArranque(false);
    setError(null);
    const timer = setTimeout(() => setArranque(true), 2800);
    try {
      const cuerpo = { correo, clave };
      let sesion: Sesion;
      try {
        sesion = await solicitar<Sesion>("/auth/login", { cuerpo, signal: AbortSignal.timeout(75_000) });
      } catch (error) {
        if (!navigator.onLine || error instanceof ErrorSolicitud && error.estado < 500) throw error;
        sesion = await solicitar<Sesion>("/auth/login", { cuerpo, signal: AbortSignal.timeout(55_000) });
      }
      entrar(sesion);
    } catch (error) {
      setError(error instanceof ErrorSolicitud ? error : new Error("No se pudo conectar con SICTRAM. Verifique la conexión y vuelva a intentar."));
    } finally {
      clearTimeout(timer);
      setEspera(false);
    }
  }

  return <main className="acceso">
    <section className="acceso-lateral">
      <Marca />
      <div className="acceso-intro">
        <p className="sobrelinea">Supervisión y conformidad</p>
        <h1>Seguimiento del servicio de mantenimiento</h1>
        <p>Programa inspecciones, registra la verificación en campo y consulta la conformidad del periodo.</p>
      </div>
      <div className="acceso-dibujo" aria-hidden="true"><div /><div /><div /><div /><div /></div>
      <small className="acceso-pie">SEDAPAL · Proyecto académico SI604V</small>
    </section>
    <section className="acceso-forma" aria-label="Acceso a SICTRAM">
      <form className="login" onSubmit={autenticar}>
        <p className="sobrelinea">Acceso al sistema</p>
        <h2>Iniciar sesión</h2>
        <p className="texto-secundario">Ingrese con la cuenta asignada a su rol.</p>
        {error !== null && <ErrorVisible error={error} />}
        {espera && arranque && <Aviso>El servidor está iniciando. La primera conexión puede tardar alrededor de un minuto.</Aviso>}
        <label className="campo"><span>Correo</span><input name="correo" type="email" autoComplete="username" value={correo}
          onChange={(evento) => setCorreo(evento.target.value)} placeholder="nombre@institucion.pe" required /></label>
        <label className="campo"><span>Contraseña</span><input name="clave" type="password" autoComplete="current-password" value={clave}
          onChange={(evento) => setClave(evento.target.value)} required /></label>
        <button className="boton boton-primario login-boton" disabled={espera} type="submit">{espera ? "Conectando…" : "Ingresar"}</button>
        <details className="perfiles">
          <summary>Perfiles de demostración</summary>
          <div>{perfiles.map((perfil) => <button className="perfil-opcion" type="button" key={perfil.correo}
            onClick={() => setCorreo(perfil.correo)}><strong>{perfil.etiqueta}</strong><span>{perfil.correo}</span></button>)}</div>
        </details>
      </form>
    </section>
  </main>;
}

function simularCaptura(datos: Periodo, cola: ComandoLocal[]): Periodo {
  if (!cola.length) return datos;
  return { ...datos, inspecciones: datos.inspecciones.map((inspeccion) =>
    cola.filter((c) => c.inspeccionId === inspeccion.id).reduce((vista, c) => {
      const captura = c.ruta.endsWith("/terminarCaptura");
      return {
        ...vista, estado: c.estadoLocal ?? vista.estado,
        ...(captura ? { fechaHoraReal: String(c.cuerpo.fechaHoraReal), coordenadaGPS: `${c.cuerpo.latitud},${c.cuerpo.longitud}`, flagOffline: c.cuerpo.sinConexion === true } : {}),
      };
    }, inspeccion),
  ) };
}

export default function Aplicacion() {
  const [lista, setLista] = useState<Contrato[]>([]);
  const [usuario, setUsuario] = useState<Sesion | null>(null);
  const [inicializado, setInicializado] = useState(false);
  const [contratoId, setContratoId] = useState("");
  const [periodo, setPeriodo] = useState("");
  const [seccion, setSeccion] = useState("resumen");
  const [menu, setMenu] = useState(false);
  const [catalogos, setCatalogos] = useState<Catalogos>();
  const [datos, setDatos] = useState<Periodo>();
  const [revision, setRevision] = useState(0);
  const [conectado, setConectado] = useState(true);
  const [cargando, setCargando] = useState(false);
  const [cargandoContratos, setCargandoContratos] = useState(false);
  const [arranque, setArranque] = useState(false);
  const [fallo, setFallo] = useState<unknown>(null);
  const [resultado, setResultado] = useState("");
  const [descarga, setDescarga] = useState("");
  const [modal, setModal] = useState<Accion>();
  const [cola, setCola] = useState<ComandoLocal[]>([]);
  const [falloCola, setFalloCola] = useState<unknown>(null);
  const [sincronizando, setSincronizando] = useState(false);
  const [capacidad, setCapacidad] = useState<{ relojDemostracion: boolean; perfil: string }>();
  const enEnvio = useRef(false);
  const sesionActual = useRef<Sesion | null>(null);
  const actualizar = useCallback(() => setRevision((anterior) => anterior + 1), []);

  function entrar(sesion: Sesion) {
    sessionStorage.setItem(sesionClave, JSON.stringify(sesion));
    sesionActual.current = sesion;
    setUsuario(sesion);
    setSeccion("resumen");
  }

  const salir = useCallback(() => {
    sessionStorage.removeItem(sesionClave);
    sessionStorage.removeItem(contratoClave);
    sesionActual.current = null;
    setUsuario(null);
    setLista([]);
    setContratoId("");
    setCatalogos(undefined);
    setDatos(undefined);
    setModal(undefined);
    setDescarga("");
    setFallo(null);
    setFalloCola(null);
    setResultado("");
    setCapacidad(undefined);
    setCola([]);
  }, []);

  useEffect(() => {
    const almacenada = sessionStorage.getItem(sesionClave);
    if (almacenada) {
      try {
        const sesion = JSON.parse(almacenada) as Sesion;
        if (sesion.usuario?.id && sesion.token) entrar(sesion);
      } catch { sessionStorage.removeItem(sesionClave); }
    }
    setContratoId(sessionStorage.getItem(contratoClave) || "");
    setPeriodo(sessionStorage.getItem(periodoClave) || mesActual());
    setInicializado(true);
    setConectado(navigator.onLine);
    const red = () => setConectado(navigator.onLine);
    window.addEventListener("online", red);
    window.addEventListener("offline", red);
    return () => { window.removeEventListener("online", red); window.removeEventListener("offline", red); };
  }, []);

  useEffect(() => {
    if (usuario?.usuario.rol === CAMPO && "serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sictram-sw.js").catch(() => {});
    }
  }, [usuario]);

  useEffect(() => {
    if (!cargando && !cargandoContratos) return;
    const timer = setTimeout(() => setArranque(true), 2800);
    return () => { clearTimeout(timer); setArranque(false); };
  }, [cargando, cargandoContratos]);

  useEffect(() => {
    if (!usuario) return;
    const abortar = new AbortController();
    const signal = abortar.signal;
    const claveLocal = `${usuario.usuario.id}:contratos`;
    setCargandoContratos(true);
    async function cargarContratos() {
      if (usuario!.usuario.rol === CAMPO) {
        const guardada = await leerInstantanea<Contrato[]>(claveLocal).catch(() => undefined);
        if (!signal.aborted && guardada) {
          setLista(guardada);
          setContratoId((actual) => guardada.some((c) => c.id === actual) ? actual : guardada[0]?.id ?? "");
        }
      }
      if (!conectado || signal.aborted) return;
      const contratos = await consultar<Contrato[]>("/contratos", usuario!.token, signal);
      if (signal.aborted) return;
      setLista(contratos);
      setContratoId((actual) => contratos.some((c) => c.id === actual) ? actual : contratos[0]?.id ?? "");
      if (usuario!.usuario.rol === CAMPO) void guardarInstantanea(claveLocal, contratos).catch(() => {});
      consultar<typeof capacidad>("/capacidades", usuario!.token, signal)
        .then((dato) => { if (!signal.aborted) setCapacidad(dato); }).catch(() => {});
    }
    cargarContratos().catch((error) => {
      if (signal.aborted) return;
      if (error instanceof ErrorSolicitud && error.estado === 401) salir();
      else setFallo(error);
    }).finally(() => { if (!signal.aborted) setCargandoContratos(false); });
    return () => abortar.abort();
  }, [usuario, revision, conectado, salir]);

  useEffect(() => {
    if (!usuario || !contratoId || !periodo) return;
    const abortar = new AbortController();
    const signal = abortar.signal;
    const prefijo = `${usuario.usuario.id}:${contratoId}`;
    const claveLocal = prefijo + ":" + periodo;
    sessionStorage.setItem(contratoClave, contratoId);
    sessionStorage.setItem(periodoClave, periodo);
    setDatos((anterior) => anterior?.contrato.id === contratoId && anterior.periodo === periodo ? anterior : undefined);
    setCatalogos(undefined);
    setFallo(null);
    setCargando(true);
    async function cargarPeriodo() {
      const esCampo = usuario!.usuario.rol === CAMPO;
      if (esCampo) {
        const anterior = await leerInstantanea<Periodo>(claveLocal).catch(() => undefined);
        const listaAnterior = await leerInstantanea<Catalogos>(prefijo + ":catalogos").catch(() => undefined);
        if (!signal.aborted && anterior) setDatos(anterior);
        if (!signal.aborted && listaAnterior) setCatalogos(listaAnterior);
      }
      if (!conectado || signal.aborted) return;
      const token = usuario!.token;
      const base = `/contratos/${contratoId}`;
      const [vista, tablas] = await Promise.allSettled([
        consultar<Periodo>(`${base}/periodos/${periodo}`, token, signal),
        consultar<Catalogos>(`${base}/catalogos`, token, signal),
      ]);
      if (signal.aborted) return;
      if (vista.status === "fulfilled") {
        setDatos(vista.value);
        if (esCampo) void guardarInstantanea(claveLocal, vista.value).catch(() => {});
      } else if (vista.reason instanceof ErrorSolicitud && vista.reason.estado === 401) { salir(); return; }
      else setFallo(vista.reason);
      if (tablas.status === "fulfilled") {
        setCatalogos(tablas.value);
        if (esCampo) void guardarInstantanea(prefijo + ":catalogos", tablas.value).catch(() => {});
      }
    }
    cargarPeriodo().catch((error) => { if (!signal.aborted) setFallo(error); })
      .finally(() => { if (!signal.aborted) setCargando(false); });
    return () => abortar.abort();
  }, [usuario, contratoId, periodo, revision, conectado, salir]);

  const enviarCola = useCallback(async (sesion: Sesion) => {
    if (enEnvio.current || !navigator.onLine || sesion.usuario.rol !== CAMPO) return;
    enEnvio.current = true;
    setSincronizando(true);
    setFalloCola(null);
    let envios = 0;
    try {
      await conBloqueoDeEnvio(sesion.usuario.id, async () => {
        const agentes = await pendientes(sesion.usuario.id);
        for (const comando of agentes) {
          if (!navigator.onLine || sesionActual.current?.usuario.id !== sesion.usuario.id) break;
          await solicitar(comando.ruta, {
            token: sesion.token, cuerpo: comando.cuerpo, clave: comando.clave, signal: AbortSignal.timeout(80_000),
          });
          await enviado(comando.clave);
          envios++;
        }
      });
    } catch (error) {
      if (sesionActual.current?.usuario.id === sesion.usuario.id) {
        setFalloCola(error);
        if (error instanceof ErrorSolicitud && error.estado === 401) salir();
      }
    } finally {
      enEnvio.current = false;
      setSincronizando(false);
      if (sesionActual.current?.usuario.id === sesion.usuario.id) {
        setCola(await pendientes(sesion.usuario.id).catch(() => []));
        if (envios) { actualizar(); setResultado(envios === 1 ? "Registro sincronizado." : `${envios} registros sincronizados.`); }
      }
    }
  }, [actualizar, salir]);

  useEffect(() => {
    if (!usuario || usuario.usuario.rol !== CAMPO) return;
    pendientes(usuario.usuario.id).then((valor) => {
      if (sesionActual.current?.usuario.id === usuario.usuario.id) setCola(valor);
    }).catch(() => {});
    if (conectado) void enviarCola(usuario);
  }, [usuario, conectado, enviarCola]);

  async function ejecutar(operacion: Accion, cuerpo: Cuerpo) {
    if (!usuario || !operacion.ruta) return;
    if (operacion.offline) {
      const anteriores = await pendientes(usuario.usuario.id);
      const captura = operacion.ruta.endsWith("/terminarCaptura");
      const guardadoLocal = captura && (!navigator.onLine || anteriores.length > 0);
      const registro: ComandoLocal = {
        ...operacion.offline,
        clave: crypto.randomUUID(),
        usuarioId: usuario.usuario.id,
        ruta: operacion.ruta,
        titulo: operacion.titulo,
        creado: Math.max(Date.now(), (anteriores.at(-1)?.creado ?? 0) + 1),
        cuerpo: captura ? { ...cuerpo, sinConexion: guardadoLocal } : cuerpo,
      };
      if (captura && !guardadoLocal) registro.estadoLocal = "enValidacion";
      await pendiente(registro);
      if (guardadoLocal) await pendiente({
        clave: crypto.randomUUID(), usuarioId: registro.usuarioId, inspeccionId: registro.inspeccionId,
        ruta: operacion.ruta.replace("/terminarCaptura", "/sincronizar"),
        cuerpo: {}, titulo: "Sincronizar captura", creado: registro.creado + 1,
      });
      setCola(await pendientes(usuario.usuario.id));
      setResultado(navigator.onLine ? "Registro guardado para enviar." : "Registro guardado en este dispositivo.");
      if (navigator.onLine) void enviarCola(usuario);
      return;
    }
    setFallo(null);
    try {
      const respuesta = await solicitar<{ contrato?: Contrato }>(operacion.ruta, {
        token: usuario.token, cuerpo, signal: AbortSignal.timeout(90_000),
      });
      if (operacion.ruta === "/contratos/importarPladicop" && respuesta.contrato) {
        setContratoId(respuesta.contrato.id);
        setSeccion("resumen");
      }
      setResultado("Operación registrada.");
      actualizar();
    } catch (error) {
      if (error instanceof ErrorSolicitud && error.estado === 401) salir();
      else if (error instanceof ErrorSolicitud && error.datos) actualizar();
      throw error;
    }
  }

  function abrir(operacion: Accion) {
    setResultado("");
    setDescarga("");
    if (operacion.descarga && operacion.ruta && usuario) {
      setFallo(null);
      solicitar<{ url: string }>(operacion.ruta, { token: usuario.token, signal: AbortSignal.timeout(70_000) }).then(({ url }) => {
        const destino = enlaceArchivo(url);
        setDescarga(destino);
        const link = document.createElement("a");
        link.href = destino;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        document.body.append(link);
        link.click();
        link.remove();
      }).catch(setFallo);
    } else setModal(operacion);
  }

  function elegirSeccion(seccion: string) {
    setSeccion(seccion);
    setMenu(false);
    setResultado("");
    setDescarga("");
    if (typeof window !== "undefined") window.scrollTo({ top: 0, behavior: "instant" });
  }

  if (!inicializado) return <div className="arranque-inicial"><Marca secundaria /><p>Cargando SICTRAM…</p></div>;
  if (!usuario) return <Acceso entrar={entrar} />;
  const rol = usuario.usuario.rol;
  const modulos = rol === CAMPO ? navegacion.filter((item) => disponiblesCampo.has(item.id)) : navegacion;
  const vista = modulos.some((item) => item.id === seccion) ? seccion : "resumen";
  const seccionActual = modulos.find((item) => item.id === vista)!;
  const navegacionGrupos = [...new Set(modulos.map((item) => item.grupo))];
  const flujo: Flujo | undefined = datos && datos.contrato.id === contratoId && datos.periodo === periodo ? {
    periodo: rol === CAMPO ? simularCaptura(datos, cola) : datos, catalogos, rol, ejecutar: abrir,
    relojDemo: capacidad?.relojDemostracion === true, conectado, ir: elegirSeccion,
    contratos: lista, seleccionarContrato: setContratoId,
  } : undefined;
  const paginas: Record<string, (flujo: Flujo) => React.ReactNode> = {
    resumen: (f) => <Resumen flujo={f} />, programas: (f) => <Programas flujo={f} />,
    inspecciones: (f) => <Inspecciones flujo={f} />, evidencias: (f) => <Evidencias flujo={f} />,
    evaluaciones: (f) => <Evaluaciones flujo={f} />, observaciones: (f) => <Observaciones flujo={f} />,
    conformidad: (f) => <Conformidades flujo={f} />, expedientes: (f) => <Expedientes flujo={f} />,
    penalidades: (f) => <Penalidades flujo={f} />,
    historial: (f) => <Historial flujo={f} token={usuario.token} revision={revision} />,
  };

  return <div className="app">
    <aside id="menu-sictram" className={`lateral ${menu ? "lateral-abierto" : ""}`}>
      <Marca />
      <nav aria-label="Secciones de SICTRAM">
        {navegacionGrupos.map((grupo) => <div key={grupo} className="navegacion-grupo">
          {grupo && <p>{grupo}</p>}
          {modulos.filter((item) => item.grupo === grupo).map((item) => <button type="button" key={item.id}
            aria-current={vista === item.id ? "page" : undefined} className={vista === item.id ? "nav-activo" : ""}
            onClick={() => elegirSeccion(item.id)}><span className="nav-icono" aria-hidden="true">{item.icono}</span>{item.etiqueta}</button>)}
        </div>)}
      </nav>
      <div className="lateral-pie">
        <span className="avatar">{usuario.usuario.nombre.split(" ").map((parte) => parte[0]).slice(0, 2).join("")}</span>
        <div><strong>{usuario.usuario.nombre}</strong><small>{roles[rol]}</small></div>
        <button className="salir" aria-label="Cerrar sesión" title="Cerrar sesión" type="button" onClick={salir}>↗</button>
      </div>
    </aside>
    {menu && <button type="button" className="fondo-menu" aria-label="Cerrar menú" onClick={() => setMenu(false)} />}
    <div className="app-cuerpo">
      <header className="barra">
        <div className="miga"><button type="button" className="boton-icono menu-movil" aria-label="Abrir menú"
          aria-controls="menu-sictram" aria-expanded={menu} onClick={() => setMenu(!menu)}>☰</button>
          <span>Supervisión contractual</span><span aria-hidden="true">/</span><strong>{seccionActual.etiqueta}</strong>
        </div>
        <div className="barra-derecha">
          {capacidad?.perfil === "demo" && <span className="entorno">Demostración</span>}
          <span className={`conexion ${!conectado ? "conexion-sin-red" : ""}`}><i />{!conectado ? "Sin conexión" : arranque ? "Conectando" : "En línea"}</span>
        </div>
      </header>
      <main className="contenido">
        <div className="pagina-cabecera">
          <div>
            <h1>{vista === "resumen" ? "Supervisión del servicio" : seccionActual.etiqueta}</h1>
            <p>{vista === "resumen" ? "Seguimiento de la verificación y la conformidad del periodo." : roles[rol]}</p>
          </div>
          <div className="filtros">
            <label><span>Contrato</span><select aria-label="Contrato" value={contratoId}
              onChange={(e) => setContratoId(e.target.value)} disabled={!lista.length}>
              {!lista.length && <option value="">Sin contratos</option>}
              {lista.map((contrato) => <option key={contrato.id} value={contrato.id}>{contrato.numeroContrato}</option>)}
            </select></label>
            <label><span>Periodo</span><input aria-label="Periodo" type="month" value={periodo}
              onChange={(e) => { if (e.target.value) setPeriodo(e.target.value); }} /></label>
            <button type="button" className="boton boton-secundario boton-actualizar" aria-label="Actualizar periodo" title="Actualizar periodo"
              onClick={actualizar} disabled={!conectado}>↻</button>
          </div>
        </div>
        {arranque && <Aviso>El servidor puede tardar alrededor de un minuto si estaba suspendido. SICTRAM sigue intentando conectar.</Aviso>}
        {!conectado && <Aviso>{rol === CAMPO ?
          "Puede registrar trabajo de campo con los datos guardados en este dispositivo. La cola se enviará cuando vuelva la conexión." :
          "Reconecte para consultar los datos actualizados y realizar operaciones."}</Aviso>}
        {resultado && <Aviso tono="bien">{resultado}</Aviso>}
        {descarga && <Aviso tono="bien"><a href={descarga} rel="noopener noreferrer" target="_blank">Abrir archivo de evidencia</a></Aviso>}
        {fallo !== null && <ErrorVisible error={fallo} />}
        {rol === CAMPO && cola.length > 0 && <Panel titulo={`${cola.length} ${cola.length === 1 ? "registro pendiente" : "registros pendientes"}`}
          extra={<button className="boton boton-secundario" disabled={!conectado || sincronizando} onClick={() => void enviarCola(usuario)}>
            {sincronizando ? "Sincronizando…" : "Sincronizar ahora"}</button>}>
          <ul className="cola-lista">{cola.map((c) => <li key={c.clave}>{c.titulo}</li>)}</ul>
          {falloCola !== null && <ErrorVisible error={falloCola} />}
        </Panel>}
        {flujo ? paginas[vista](flujo) : cargando || cargandoContratos ? <div className="esqueleto" role="status"><span>Cargando periodo…</span><div /><div /><div /></div>
          : <Panel titulo={contratoId ? "Periodo" : "Contratos disponibles"}><Vacio
            titulo={contratoId ? "Sin datos disponibles para el periodo" : "Aún no hay contratos disponibles"}
            detalle={rol === CAMPO ? "Los contratos aparecen al asignar tramos al supervisor." : "Seleccione un contrato y el periodo que desea consultar."}
            accion={rol === ADMIN && conectado && !contratoId ? <button className="boton boton-primario"
              onClick={() => abrir(accion("Importar contrato", "/contratos/importarPladicop", [texto("numero", "Número de contrato")]))}>Importar desde Pladicop</button> : undefined} /></Panel>}
        <footer className="pie">SICTRAM <span>Supervisión y conformidad del servicio</span></footer>
      </main>
    </div>
    {modal && <Formulario operacion={modal} cerrar={() => setModal(undefined)} ejecutar={ejecutar} />}
  </div>;
}
