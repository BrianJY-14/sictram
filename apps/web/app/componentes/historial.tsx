"use client";

import { useEffect, useState } from "react";
import { consultar } from "../lib/api";
import { etiqueta, fecha, type EventoHistorial } from "../lib/modelo";
import type { Flujo } from "./flujo-prioritario";
import { Aviso, ErrorVisible, Panel, Vacio } from "./ui";

const entidades: Record<string, string> = {
  ProgramaSupervision: "Programa de supervisión", InspeccionCampo: "Inspección de campo",
  EvidenciaDigital: "Evidencia digital", ActaVerificacion: "Acta de verificación",
  InformeEvaluacionServicio: "Evaluación técnica", Observacion: "Observación",
  Subsanacion: "Subsanación", PenalidadContractual: "Penalidad contractual",
  ExpedienteValorizacion: "Expediente de valorización", InformeConformidad: "Informe de conformidad",
  Contrato: "Contrato",
};

export function Historial({ flujo, token, revision }: { flujo: Flujo; token: string; revision: number }) {
  const { periodo: datos, conectado } = flujo;
  const [eventos, setEventos] = useState<EventoHistorial[]>([]);
  const [busqueda, setBusqueda] = useState("");
  const [filtro, setFiltro] = useState("");
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const id = datos.contrato.id;
  const periodo = datos.periodo;
  useEffect(() => {
    if (!conectado) return;
    const controlador = new AbortController();
    setCargando(true);
    setError(null);
    setEventos([]);
    consultar<EventoHistorial[]>(`/contratos/${id}/periodos/${periodo}/historial`, token, controlador.signal)
      .then((respuesta) => { if (!controlador.signal.aborted) setEventos(respuesta); })
      .catch((error) => { if (!controlador.signal.aborted) setError(error); })
      .finally(() => { if (!controlador.signal.aborted) setCargando(false); });
    return () => controlador.abort();
  }, [id, periodo, token, revision, conectado]);

  const term = busqueda.trim().toLocaleLowerCase();
  const registros = eventos.filter((registro) => (!filtro || registro.entidad === filtro)
    && (!term || [registro.autor, registro.evento, etiqueta(registro.evento), entidades[registro.entidad] ?? registro.entidad]
      .some((valor) => valor.toLocaleLowerCase().includes(term)))).reverse();
  const tipos = [...new Set(eventos.map((e) => e.entidad))];
  return <Panel titulo="Historial del periodo" extra={<span className="contador">{eventos.length} registros</span>}>
    {!conectado && <Aviso>El historial se consulta cuando hay conexión.</Aviso>}
    {error !== null && <ErrorVisible error={error} />}
    <div className="filtros-historial">
      <label><span>Buscar</span><input value={busqueda} onChange={(e) => setBusqueda(e.target.value)} placeholder="Autor, evento u objeto" /></label>
      <label><span>Objeto</span><select value={filtro} onChange={(e) => setFiltro(e.target.value)}>
        <option value="">Todos</option>{tipos.map((tipo) => <option key={tipo} value={tipo}>{entidades[tipo] ?? tipo}</option>)}
      </select></label>
    </div>
    {cargando && <p className="texto-ficha" role="status">Consultando el historial…</p>}
    {!cargando && !registros.length && <Vacio titulo={eventos.length ? "Sin resultados para esos filtros" : "Sin transiciones registradas para mostrar"} />}
    {registros.length > 0 && <div className="tabla-marco"><table className="tabla tabla-historial">
      <thead><tr><th>Fecha</th><th>Objeto</th><th>Evento</th><th>Transición</th><th>Autor</th></tr></thead>
      <tbody>{registros.map((e) => <tr key={e.orden}>
        <td>{fecha(e.fecha, true)}{e.fechaEfectiva && <small>Efectiva {fecha(e.fechaEfectiva, true)}</small>}</td>
        <td>{entidades[e.entidad] ?? e.entidad}</td><td><strong>{etiqueta(e.evento)}</strong></td>
        <td>{e.estadoAnterior || e.estadoSiguiente ? `${e.estadoAnterior ?? "Inicio"} → ${e.estadoSiguiente ?? "Fin"}` : "—"}</td>
        <td>{e.autor}</td>
      </tr>)}</tbody>
    </table></div>}
  </Panel>;
}
