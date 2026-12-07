"use client";

import { evaluarVerificacion, type MedicionCampo } from "../../../api/src/dominio/verificacion";
import type { Accion, AsignacionEditable } from "../lib/acciones";
import { etiqueta } from "../lib/modelo";

export function FormularioPrograma({ programa, filas, cambiar }: {
  programa: NonNullable<Accion["programa"]>; filas: AsignacionEditable[]; cambiar: (filas: AsignacionEditable[]) => void;
}) {
  const { catalogos, contrato, periodo, cobertura, existentes = [] } = programa;
  const tramos = catalogos.tramos.filter((tramo) => !tramo.cerradoEn);
  const priorizados = new Set([...(cobertura?.mayorRiesgo ?? []), ...(cobertura?.pendientesPeriodoAnterior ?? [])]);
  const seleccionados = new Set(filas.map((fila) => fila.tramoId).filter(Boolean));
  const incluidos = [...priorizados].filter((id) => seleccionados.has(id)).length;
  const inicioPeriodo = `${periodo}-01`;
  const [ano, mes] = periodo.split("-").map(Number);
  const finPeriodo = new Date(Date.UTC(ano, mes, 0)).toISOString().slice(0, 10);
  const minimo = [inicioPeriodo, contrato.fechaInicio.slice(0, 10)].sort()[1];
  const maximo = [finPeriodo, contrato.fechaFin.slice(0, 10)].sort()[0];
  function editar(indice: number, datos: Partial<AsignacionEditable>) {
    cambiar(filas.map((fila, i) => i === indice ? { ...fila, ...datos } : fila));
  }

  return <div className="editor-supervision">
    <div className="editor-tramos">
      <p className="texto-secundario">{contrato.numeroContrato} · {contrato.objetoContrato ?? "Supervisión del contrato"}</p>
      {filas.map((fila, indice) => {
        const tramo = tramos.find((t) => t.id === fila.tramoId);
        const riesgo = tramo?.riesgoCatalogado ?? (tramo?.riesgoAlto ? "alto" : tramo ? "medio" : undefined);
        const protegidas = new Set(existentes.filter((i) => i.tramo.id === fila.tramoId && i.fechaProgramada)
          .map((i) => i.fechaProgramada!.slice(0, 10)));
        return <fieldset className="bloque-programa" key={indice}>
          <legend>{tramo?.nombre ?? tramo?.codigoTramoGIS ?? "Nuevo tramo"}</legend>
          <div className="campos">
            <label className="campo"><span>Tramo asociado al contrato</span><select required value={fila.tramoId} disabled={!!protegidas.size}
              onChange={(e) => editar(indice, { tramoId: e.target.value })}>
              <option value="">Seleccione un tramo</option>{tramos.map((t) => <option key={t.id} value={t.id}
                disabled={fila.tramoId !== t.id && seleccionados.has(t.id)}>{t.codigoTramoGIS} · {t.nombre ?? "Tramo de red"}</option>)}
            </select></label>
            <label className="campo"><span>Supervisor responsable</span><select required value={fila.supervisorId} disabled={!!protegidas.size}
              onChange={(e) => editar(indice, { supervisorId: e.target.value })}>
              <option value="">Seleccione un supervisor</option>{catalogos.supervisores.map((s) => <option key={s.id} value={s.id}>{s.nombres}</option>)}
            </select></label>
            <fieldset className="campo campo-ancho"><legend>Obligaciones por verificar</legend>
              <div className="opciones-multiples">{catalogos.obligaciones.map((o) => <label key={o.id}>
                <input type="checkbox" disabled={!!protegidas.size} checked={fila.obligacionIds.includes(o.id)} onChange={(e) => editar(indice, {
                  obligacionIds: e.target.checked ? [...fila.obligacionIds, o.id] : fila.obligacionIds.filter((id) => id !== o.id),
                })} /> {o.codigoObligacion} · {o.descripcionObligacion}</label>)}</div>
            </fieldset>
            {tramo && <p className="ficha-riesgo campo-ancho"><strong>Riesgo {etiqueta(riesgo).toLowerCase()}</strong> · {tramo.tipoTramo?.materialTuberia ?? "Material sin datos"}
              {tramo.tipoTramo && ` · ${tramo.tipoTramo.diametroPulgadas} pulgadas`} · {tramo.longitudMetros} m
              {cobertura?.pendientesPeriodoAnterior.includes(tramo.id) && " · Pendiente del periodo anterior"}</p>}
            <label className="campo"><span>Inspecciones por periodo</span><input type="number" min={Math.max(1, protegidas.size)} max={31} required
              value={fila.frecuencia} onChange={(e) => {
                const frecuencia = Math.max(protegidas.size, Math.min(31, Number(e.target.value) || 1));
                editar(indice, { frecuencia, fechasProgramadas: Array.from({ length: frecuencia }, (_, i) => fila.fechasProgramadas[i] ?? "") });
              }} /></label>
            <label className="campo"><span>Orden de trabajo (opcional)</span><input value={fila.ordenTrabajo ?? ""} disabled={!!protegidas.size}
              onChange={(e) => editar(indice, { ordenTrabajo: e.target.value })} /></label>
            {fila.fechasProgramadas.map((dia, i) => <label className="campo" key={i}><span>Fecha de inspección {i + 1}</span>
              <input type="date" required min={minimo} max={maximo} value={dia} disabled={protegidas.has(dia)}
                onInput={(e) => {
                  const fecha = e.currentTarget.value;
                  editar(indice, { fechasProgramadas: fila.fechasProgramadas.map((d, j) => j === i ? fecha : d) });
                }} />
            </label>)}
            <label className="campo campo-ancho"><span>Motivo de priorización (opcional)</span><input value={fila.motivoPriorizacion ?? ""}
              onChange={(e) => editar(indice, { motivoPriorizacion: e.target.value })} /></label>
          </div>
          {!protegidas.size && <button type="button" className="boton boton-secundario" onClick={() => cambiar(filas.filter((_, i) => i !== indice))}>Quitar tramo</button>}
        </fieldset>;
      })}
      <button type="button" className="boton boton-secundario" onClick={() => cambiar([...filas, {
        tramoId: "", supervisorId: "", obligacionIds: [], frecuencia: 1, fechasProgramadas: [""],
      }])}>Agregar tramo</button>
    </div>
    <aside className="resumen-captura">
      <h3>Cobertura mínima · RN-05</h3>
      <strong>{incluidos === priorizados.size ? "Cobertura suficiente" : `${incluidos} de ${priorizados.size} tramos prioritarios`}</strong>
      {priorizados.size > 0 && <progress aria-label="Cobertura mínima" value={incluidos} max={priorizados.size} />}
      <ul>{tramos.filter((tramo) => priorizados.has(tramo.id)).map((tramo) => <li key={tramo.id}>
        {tramo.codigoTramoGIS} · {seleccionados.has(tramo.id) ? "Incluido" : "Pendiente"}
      </li>)}</ul>
      <h3>Resumen de programación</h3><p>{seleccionados.size} tramos · {filas.reduce((total, fila) => total + fila.frecuencia, 0)} inspecciones previstas</p>
    </aside>
  </div>;
}

export function FormularioMediciones({ parametros, mediciones, cambiar }: {
  parametros: NonNullable<NonNullable<Accion["verificacion"]>["criteriosProgramados"]>;
  mediciones: MedicionCampo[]; cambiar: (mediciones: MedicionCampo[]) => void;
}) {
  const resultados = evaluarVerificacion(parametros, mediciones);
  const criterios = resultados.obligaciones.flatMap((o) => o.criterios);
  function editar(criterioId: string, valor: number | boolean | undefined, nota: string) {
    const otras = mediciones.filter((medicion) => medicion.criterioId !== criterioId);
    cambiar(valor === undefined ? otras : [...otras, { criterioId, valor, nota }]);
  }
  return <div className="editor-supervision">
    <div className="editor-tramos">{resultados.obligaciones.map((obligacion) => <fieldset className="bloque-programa" key={obligacion.obligacionId}>
      <legend>{obligacion.codigo} · Evaluación técnica</legend>
      {obligacion.criterios.map((criterio) => <div className="fila-criterio" key={criterio.criterioId}>
        <div><strong>{criterio.nombre}</strong><p>{criterio.peso} % {criterio.critico && "· Crítico"}
          {criterio.medicion?.minimo !== undefined && ` · Mín. ${criterio.medicion.minimo} ${criterio.medicion.unidad}`}
          {criterio.medicion?.maximo !== undefined && ` · Máx. ${criterio.medicion.maximo} ${criterio.medicion.unidad}`}</p>
          <small>{criterio.valido ? criterio.cumple ? "Cumple" : "No cumple" : "Sin verificar"}</small></div>
        <div>
          <label className="campo"><span>{criterio.medicion ? `Medición en campo (${criterio.medicion.unidad})` : "Resultado observado"}</span>
            {criterio.medicion ? <input type="number" step={criterio.medicion.entero ? 1 : "any"} min={0}
              max={criterio.medicion.unidad === "%" ? 100 : undefined} required value={typeof criterio.valor === "number" ? criterio.valor : ""}
              onChange={(e) => editar(criterio.criterioId, e.target.value ? Number(e.target.value) : undefined, criterio.nota)} />
              : <select required value={criterio.valor === null ? "" : String(criterio.valor)}
                onChange={(e) => editar(criterio.criterioId, e.target.value ? e.target.value === "true" : undefined, criterio.nota)}>
                <option value="">Sin verificar</option><option value="true">Cumple</option><option value="false">No cumple</option>
              </select>}
          </label>
          {criterio.valido && <label className="campo"><span>{criterio.cumple ? "Nota o método (opcional)" : "Nota del hallazgo"}</span>
            <input required={!criterio.cumple} maxLength={2000} value={criterio.nota}
              onChange={(e) => editar(criterio.criterioId, criterio.valor ?? undefined, e.target.value)} /></label>}
        </div>
      </div>)}
    </fieldset>)}</div>
    <aside className="resumen-captura">
      <h3>Resultado preliminar</h3><strong className="puntaje-captura">{resultados.completa ? `${resultados.puntaje} %` : "—"}</strong>
      <p>{criterios.filter((criterio) => criterio.valido).length} de {criterios.length} criterios verificados</p>
      <p>{!resultados.completa ? "Verificación incompleta" : resultados.critico ? "Con hallazgos críticos" : resultados.hallazgos ? "Con hallazgos" : "Criterios cumplidos"}</p>
      {resultados.obligaciones.map((o) => <small key={o.obligacionId}>{o.codigo} · Umbral de referencia {o.umbral} % · {o.version}</small>)}
    </aside>
  </div>;
}
