"use client";

import { type FormEvent, type ReactNode, useEffect, useRef, useState } from "react";
import { type Accion, type Campo, type AsignacionEditable } from "../lib/acciones";
import { ErrorSolicitud, type Cuerpo } from "../lib/api";
import { etiqueta, type Fuente } from "../lib/modelo";

const positivos = new Set(["aprobado", "disponible", "registradaConforme", "validada", "asociadaAInspeccion", "registrada",
  "evaluacionFavorable", "emitido", "enGarantia", "subsanada", "aptoParaTramite", "remitidoAPago", "enEjecucion", "aplicada"]);
const alertas = new Set(["observada", "observado", "conObservaciones", "vencidaConIncumplimiento", "evaluacionDesfavorable",
  "noVerificable", "devuelto", "noValidada", "pendiente_de_confirmacion", "pendienteDeCorreccion", "pendienteDeEnvio",
  "pendienteDeReinspeccion", "riesgoDeVencimiento", "registradaConHallazgos"]);

export function Estado({ valor, texto }: { valor: string; texto?: string }) {
  return <span className={`estado ${positivos.has(valor) ? "estado-bien" : alertas.has(valor) ? "estado-aviso" : "estado-neutral"}`}>
    <span aria-hidden="true" />{texto ?? etiqueta(valor)}
  </span>;
}

export function FuenteDato({ fuente, detalle }: { fuente: Fuente; detalle?: string }) {
  const estado = fuente.estado === "no_disponible" ? "Sin respuesta"
    : fuente.estado === "no_encontrado" ? "Sin datos" : fuente.modo === "simulado" ? "Simulado" : "En línea";
  return <span className={`fuente ${fuente.estado === "no_disponible" ? "fuente-aviso" : ""}`}>
    <strong>{fuente.origen}</strong><span>{estado}</span>{detalle && <span>{detalle}</span>}
  </span>;
}

export function Aviso({ children, tono = "aviso" }: { children: ReactNode; tono?: "aviso" | "bien" | "error" }) {
  return <div className={`aviso aviso-${tono}`} role={tono === "error" ? "alert" : "status"}>{children}</div>;
}

export function ErrorVisible({ error }: { error: unknown }) {
  return <Aviso tono="error">{error instanceof ErrorSolicitud && <strong>{error.codigo} </strong>}
    {error instanceof Error ? error.message : "Ocurrió un error. Intente nuevamente."}
  </Aviso>;
}

export function Vacio({ titulo, detalle, accion }: { titulo: string; detalle?: string; accion?: ReactNode }) {
  return <div className="vacio">
    <span className="vacio-icono" aria-hidden="true">◇</span>
    <h3>{titulo}</h3>
    {detalle && <p>{detalle}</p>}
    {accion}
  </div>;
}

export function Panel({ titulo, children, extra, clase = "" }: {
  titulo: string; children: ReactNode; extra?: ReactNode; clase?: string;
}) {
  return <section className={`panel ${clase}`}>
    <header className="panel-cabecera"><h2>{titulo}</h2>{extra}</header>
    {children}
  </section>;
}

export function Ficha({ titulo, codigo, estado, cerrado, children, acciones }: {
  titulo: string; codigo?: string; estado?: string; cerrado?: boolean; children?: ReactNode; acciones?: ReactNode;
}) {
  return <article className="ficha">
    <header className="ficha-cabecera">
      <div><h3>{titulo}</h3>{codigo && <p className="codigo">{codigo}</p>}</div>
      {estado && <Estado valor={estado} />}
    </header>
    {children}
    {acciones && <div className="ficha-acciones">{acciones}</div>}
    {cerrado && <small className="cerrado">Ciclo concluido</small>}
  </article>;
}

export function Datos({ filas }: { filas: [string, ReactNode][] }) {
  return <dl className="datos">{filas.map(([clave, valor]) => <div key={clave}><dt>{clave}</dt><dd>{valor}</dd></div>)}</dl>;
}

function Entrada({ campo }: { campo: Campo }) {
  const { nombre, tipo, valor, opcional } = campo;
  if (tipo === "checkbox") return <label className="checkbox">
    <input name={nombre} type="checkbox" defaultChecked={Boolean(valor)} /> {campo.etiqueta}
  </label>;
  if (tipo === "multi") return <fieldset className="campo campo-ancho"><legend>{campo.etiqueta}</legend>
    <div className="opciones-multiples">{campo.opciones?.map((opcion) => <label key={opcion.valor}>
      <input type="checkbox" name={nombre} value={opcion.valor} /> <span>{opcion.etiqueta}</span>
    </label>)}</div>
  </fieldset>;
  const base = { name: nombre, required: !opcional };
  return <label className={`campo ${tipo === "textarea" ? "campo-ancho" : ""}`}>
    <span>{campo.etiqueta}</span>
    {tipo === "select" ? <select {...base} defaultValue={String(valor ?? "")}>
      <option value="">Seleccione</option>{campo.opciones?.map(({ valor, etiqueta }) => <option key={valor} value={valor}>{etiqueta}</option>)}
    </select> : tipo === "textarea" ? <textarea {...base} defaultValue={String(valor ?? "")} rows={3} maxLength={4000} />
      : tipo === "file" ? <input {...base} type={tipo} accept={nombre === "documento" ? "application/pdf,image/*,.txt" : "image/*,application/pdf,.txt"} />
      : <input {...base} type={tipo} defaultValue={typeof valor === "boolean" ? undefined : valor}
        min={campo.min} max={campo.max} step={campo.step} pattern={campo.patron} maxLength={tipo === "text" ? 4000 : undefined} />}
    {campo.ayuda && <small>{campo.ayuda}</small>}
  </label>;
}

function base64(archivo: File): Promise<string> {
  return new Promise((resolver, rechazar) => {
    const lector = new FileReader();
    lector.onload = () => resolver(String(lector.result).split(",")[1]);
    lector.onerror = () => rechazar(new Error("El archivo no se pudo leer."));
    lector.readAsDataURL(archivo);
  });
}

function validarArchivo(archivo: File) {
  if (!archivo.size || archivo.size > 5 * 1024 * 1024) throw new Error("Seleccione un archivo de hasta 5 MiB.");
}

async function capturarDatos(formulario: HTMLFormElement, accion: Accion, asignaciones: AsignacionEditable[]): Promise<Cuerpo> {
  const forma = new FormData(formulario);
  const cuerpo: Cuerpo = { ...accion.fijo };
  for (const campo of accion.campos ?? []) {
    const valor = forma.get(campo.nombre);
    if (campo.tipo === "checkbox") { cuerpo[campo.nombre] = valor === "on"; continue; }
    if (campo.tipo === "multi") {
      const valores = forma.getAll(campo.nombre).map(String);
      if (!valores.length && !campo.opcional) throw new Error(`Seleccione al menos una opción en ${campo.etiqueta}.`);
      cuerpo[campo.nombre] = valores;
      continue;
    }
    if (valor instanceof File) {
      if (!valor.size && campo.opcional) continue;
      validarArchivo(valor);
      if (campo.nombre === "documento") {
        const bytes = await crypto.subtle.digest("SHA-256", await valor.arrayBuffer());
        cuerpo.hashDigital = Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, "0")).join("");
      } else {
        cuerpo.contenidoBase64 = await base64(valor);
        cuerpo.nombreArchivo = valor.name;
        cuerpo.tipoEvidencia = valor.type || "application/octet-stream";
      }
      continue;
    }
    if (typeof valor !== "string" || !valor.trim()) continue;
    if (campo.tipo === "number") cuerpo[campo.nombre] = Number(valor);
    else if (campo.tipo === "datetime-local") cuerpo[campo.nombre] = new Date(valor).toISOString();
    else cuerpo[campo.nombre] = valor.trim();
  }
  if (accion.programa) {
    if (!asignaciones.length || new Set(asignaciones.map((item) => item.tramoId)).size !== asignaciones.length) {
      throw new Error("Seleccione tramos distintos e indique el supervisor de cada uno.");
    }
    cuerpo.tramos = asignaciones;
  }
  if (accion.contraste) cuerpo.contrastes = accion.contraste.map(({ inspeccionId, obligacionId }, i) => ({
    inspeccionId, obligacionId, ejecutado: String(forma.get(`ejecutado-${i}`) ?? "").trim(),
    cumple: forma.get(`cumple-${i}`) === "conforme",
  }));
  return accion.transformar ? accion.transformar(cuerpo) : cuerpo;
}

export function Formulario({ operacion, cerrar, ejecutar }: {
  operacion: Accion; cerrar: () => void; ejecutar: (operacion: Accion, cuerpo: Cuerpo) => Promise<void>;
}) {
  const modal = useRef<HTMLDialogElement>(null);
  const forma = useRef<HTMLFormElement>(null);
  const [error, setError] = useState<unknown>(null);
  const [ubicacion, setUbicacion] = useState("");
  const [guardando, setGuardando] = useState(false);
  const [asignaciones, setAsignaciones] = useState(operacion.programa?.asignaciones ?? []);
  useEffect(() => { modal.current?.showModal(); }, []);
  const cambiar = (i: number, parcial: Partial<AsignacionEditable>) =>
    setAsignaciones((actual) => actual.map((fila, j) => j === i ? { ...fila, ...parcial } : fila));

  async function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const formulario = evento.currentTarget;
    setError(null);
    setGuardando(true);
    try {
      const cuerpo = await capturarDatos(formulario, operacion, asignaciones);
      await ejecutar(operacion, cuerpo);
      cerrar();
    } catch (error) { setError(error); }
    finally { setGuardando(false); }
  }

  function localizar() {
    if (!navigator.geolocation) { setUbicacion("Este dispositivo permite ingresar las coordenadas manualmente."); return; }
    setUbicacion("Buscando ubicación…");
    navigator.geolocation.getCurrentPosition(({ coords }) => {
      const latitud = forma.current?.elements.namedItem("latitud") as HTMLInputElement | null;
      const longitud = forma.current?.elements.namedItem("longitud") as HTMLInputElement | null;
      const combinado = forma.current?.elements.namedItem("coordenadaGPS") as HTMLInputElement | null;
      if (latitud) latitud.value = coords.latitude.toFixed(7);
      if (longitud) longitud.value = coords.longitude.toFixed(7);
      if (combinado) combinado.value = `${coords.latitude.toFixed(7)},${coords.longitude.toFixed(7)}`;
      setUbicacion("Ubicación capturada.");
    }, () => setUbicacion("Ingrese las coordenadas registradas en campo."), { timeout: 10000, enableHighAccuracy: true });
  }

  const informe = operacion.informe;
  return <dialog ref={modal} className="modal" aria-labelledby="titulo-modal"
    onCancel={(evento) => { evento.preventDefault(); if (!guardando) cerrar(); }}>
    <header className="modal-encabezado">
      <h2 id="titulo-modal">{operacion.titulo}</h2>
      <button type="button" className="boton-icono" aria-label="Cerrar" onClick={cerrar} disabled={guardando}>×</button>
    </header>
    {informe ? <>
      <article className="informe-impresion">
        <p className="sobrelinea">SICTRAM · Conformidad técnica</p>
        <h2>{informe.codigo}</h2>
        <Datos filas={[["Contrato", informe.contrato], ["Periodo", informe.periodo], ["Resultado", informe.resultado],
          ["Monto final aprobado", informe.monto], ["Emitido", informe.fecha], ["Responsable", informe.emisor]]} />
      </article>
      <footer className="modal-pie"><button className="boton boton-primario" onClick={() => window.print()}>Imprimir informe</button></footer>
    </> : <form ref={forma} onSubmit={enviar}>
      <div className="modal-cuerpo">
        {operacion.descripcion && <p className="texto-secundario">{operacion.descripcion}</p>}
        {error !== null && <ErrorVisible error={error} />}
        <div className="campos">{operacion.campos?.map((campo) => <Entrada key={campo.nombre} campo={campo} />)}</div>
        {(operacion.ubicacion || operacion.campos?.some((campo) => campo.nombre === "coordenadaGPS")) &&
          <div className="localizacion"><button className="boton boton-secundario" type="button" onClick={localizar}>Usar ubicación del dispositivo</button>
            <span role="status">{ubicacion}</span></div>}
        {operacion.programa && <fieldset className="asignaciones">
          <legend>Tramos y responsables</legend>
          {asignaciones.map((fila, i) => <div key={i} className="asignacion">
            <label><span>Tramo</span><select required value={fila.tramoId} onChange={(e) => cambiar(i, { tramoId: e.target.value })}>
              <option value="">Seleccione un tramo</option>
              {operacion.programa!.catalogos.tramos.map((tramo) => <option key={tramo.id} value={tramo.id}>
                {tramo.codigoTramoGIS}{tramo.riesgoAlto ? " · Riesgo alto" : ""}
              </option>)}
            </select></label>
            <label><span>Supervisor</span><select required value={fila.supervisorId} onChange={(e) => cambiar(i, { supervisorId: e.target.value })}>
              <option value="">Seleccione un supervisor</option>
              {operacion.programa!.catalogos.supervisores.map((supervisor) => <option key={supervisor.id} value={supervisor.id}>{supervisor.nombres}</option>)}
            </select></label>
            <label><span>Riesgo</span><select value={fila.riesgo} onChange={(e) => cambiar(i, { riesgo: e.target.value })}>
              <option value="alto">Alto</option><option value="medio">Medio</option><option value="bajo">Bajo</option>
            </select></label>
            <label><span>Frecuencia</span><input required type="number" min="1" value={fila.frecuencia} onChange={(e) => cambiar(i, { frecuencia: Number(e.target.value) })} /></label>
            <button type="button" className="boton-icono" aria-label={`Quitar tramo ${i + 1}`} onClick={() => setAsignaciones((actual) => actual.filter((_, j) => i !== j))}>×</button>
          </div>)}
          <button className="boton boton-secundario" type="button" onClick={() => setAsignaciones((actual) =>
            [...actual, { tramoId: "", supervisorId: "", frecuencia: 1, riesgo: "alto" }])}>Agregar tramo</button>
        </fieldset>}
        {operacion.contraste?.map((fila, i) => <fieldset className="bloque-contraste" key={fila.obligacionId + fila.inspeccionId}>
          <legend>{fila.codigo} · {fila.tramo}</legend>
          <p><strong>Hecho verificable</strong> {fila.hecho}</p><p><strong>Criterio</strong> {fila.criterio}</p>
          <div className="campos">
            <Entrada campo={{ nombre: `ejecutado-${i}`, etiqueta: "Qué se verificó", tipo: "textarea", valor: fila.ejecutado }} />
            <Entrada campo={{ nombre: `cumple-${i}`, etiqueta: "Resultado", tipo: "select",
              valor: fila.ejecutado ? (fila.cumple ? "conforme" : "hallazgo") : undefined,
              opciones: [{ valor: "conforme", etiqueta: "Cumple" }, { valor: "hallazgo", etiqueta: "Con hallazgo" }] }} />
          </div>
        </fieldset>)}
      </div>
      <footer className="modal-pie">
        <button type="button" className="boton boton-secundario" onClick={cerrar} disabled={guardando}>Cancelar</button>
        <button type="submit" className="boton boton-primario" disabled={guardando}>{guardando ? "Procesando…" : operacion.titulo}</button>
      </footer>
    </form>}
  </dialog>;
}
