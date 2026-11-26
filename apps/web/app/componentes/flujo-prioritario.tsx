"use client";

import { accion, adjuntarEvidencia, ADMIN, AREA, CAMPO, capturarCampo, CONTRATISTA, hallazgo,
  moneda, opcion, seleccionar, reloj, type Accion, type ContrasteEditable } from "../lib/acciones";
import { etiqueta, fecha, mes, soles, type Catalogos, type Evaluacion, type Inspeccion, type Periodo, type Rol } from "../lib/modelo";
import { Aviso, Datos, Ficha, FuenteDato, Panel, Vacio } from "./ui";

export interface Flujo {
  periodo: Periodo;
  catalogos?: Catalogos;
  rol: Rol;
  ejecutar: (accion: Accion) => void;
  relojDemo: boolean;
  conectado: boolean;
  ir: (seccion: string) => void;
}

export function Botones({ acciones, flujo }: { acciones: Accion[]; flujo: Flujo }) {
  return acciones.length > 0 ? <>{acciones.map((elemento, i) =>
    <button key={elemento.ruta + elemento.titulo} type="button"
      className={`boton ${i === 0 ? "boton-primario" : "boton-secundario"}`}
      disabled={!flujo.conectado && !elemento.offline && !elemento.informe}
      onClick={() => flujo.ejecutar(elemento)}>{elemento.titulo}</button>)}</> : null;
}

export function Programas({ flujo }: { flujo: Flujo }) {
  const { periodo, catalogos, rol } = flujo;
  const esAdmin = rol === ADMIN;
  const ruta = `/contratos/${periodo.contrato.id}/programas`;
  const nuevo = catalogos && accion("Crear programa", ruta, [], {
    fijo: { periodo: periodo.periodo }, programa: { catalogos, asignaciones: [] },
    descripcion: "Indique los tramos, su riesgo, la frecuencia y el supervisor del periodo.",
  });
  return <Panel titulo="Programas del periodo" extra={esAdmin && nuevo ? <Botones acciones={[nuevo]} flujo={flujo} /> : undefined}>
    {!periodo.programas.length && <Vacio titulo="Aún no hay un programa en este periodo"
      detalle={esAdmin ? "Registre los tramos y asigne a los supervisores para iniciar la programación." : "La administración del contrato registrará el programa del periodo."} />}
    <div className="fichas">{periodo.programas.map((programa) => {
      const base = `/programas/${programa.id}`;
      const acciones: Accion[] = [];
      if (esAdmin && !programa.cerradoEn) {
        if (programa.estado === "borrador") {
          acciones.push(accion("Enviar a revisión", `${base}/enviarRevision`));
          if (catalogos) acciones.push(accion("Editar y enviar", `${base}/enviarRevision`, [], {
            programa: { catalogos, asignaciones: programa.tramos.map(({ tramoId, supervisorId, riesgo, frecuencia }) => ({ tramoId, supervisorId, riesgo, frecuencia })) },
          }));
        }
        if (programa.estado === "enRevision") acciones.push(accion("Aprobar programa", `${base}/aprobarPrograma`),
          accion("Devolver para ajuste", `${base}/devolverPrograma`));
        if (programa.estado === "aprobado") acciones.push(accion("Iniciar periodo", `${base}/iniciarPeriodo`, [], {
          descripcion: "El periodo pasa a En ejecución y queda habilitada la programación de inspecciones.",
        }));
        if (programa.estado === "enEjecucion") {
          if (catalogos) acciones.push(accion("Programar inspección", `${base}/programarInspeccion`, [
            seleccionar("tramoId", "Tramo", programa.tramos.map(({ tramo }) => opcion(tramo.id, tramo.codigoTramoGIS)),
              programa.tramos.length === 1 ? programa.tramos[0].tramo.id : undefined),
            { nombre: "obligacionIds", etiqueta: "Obligaciones por verificar", tipo: "multi",
              opciones: catalogos.obligaciones.map((o) => opcion(o.id, `${o.codigoObligacion} · ${o.hechoVerificable}`)) },
          ]));
          acciones.push(accion("Solicitar ajuste", `${base}/solicitarAjuste`), accion("Cerrar periodo", `${base}/cerrarPeriodo`, [], {
            descripcion: "Al cerrar el programa termina la programación de nuevas inspecciones del periodo.",
          }));
        }
        if (programa.estado === "reprogramando" && catalogos) acciones.push(accion("Aprobar ajuste", `${base}/aprobarAjuste`, [], {
          programa: { catalogos, asignaciones: programa.tramos.map(({ tramoId, supervisorId, riesgo, frecuencia }) => ({ tramoId, supervisorId, riesgo, frecuencia })) },
        }));
        if (programa.estado === "cerrado") acciones.push(accion("Archivar programa", `${base}/archivarPrograma`));
      }
      const inspecciones = periodo.inspecciones.filter((item) => item.programaId === programa.id).length;
      return <Ficha titulo={mes(programa.periodoEvaluado)} codigo={programa.codigoPrograma} estado={programa.estado}
        cerrado={!!programa.cerradoEn} key={programa.id} acciones={<Botones acciones={acciones} flujo={flujo} />}>
        <Datos filas={[["Programación", fecha(programa.fechaProgramacion)], ["Tramos", programa.tramos.length], ["Inspecciones", inspecciones]]} />
        <ul className="lista-tramos">{programa.tramos.map(({ tramo, supervisorId, riesgo, frecuencia }) => <li key={tramo.id}>
          <strong>{tramo.codigoTramoGIS}</strong><span>Riesgo {riesgo} · Frecuencia {frecuencia}</span>
          {catalogos?.supervisores.find((s) => s.id === supervisorId)?.nombres && <span>{catalogos.supervisores.find((s) => s.id === supervisorId)?.nombres}</span>}
        </li>)}</ul>
      </Ficha>;
    })}</div>
  </Panel>;
}

function accionesActa(inspeccion: Inspeccion): Accion[] {
  const acta = inspeccion.acta;
  if (!acta || acta.cerradoEn) return [];
  const base = `/actas/${acta.id}`;
  const pasos: Record<string, [string, string]> = {
    borrador: ["Enviar acta a verificación", "enviarVerificacion"], enVerificacion: ["Comprobar datos del acta", "verificarDatos"],
    porCorregir: ["Corregir acta", "corregirActa"], pendienteDeFirma: ["Firmar acta", "firmarActa"],
    firmada: ["Registrar acta firmada", "registrarActa"], registrada: ["Notificar a evaluación", "notificarEvaluacion"],
  };
  const paso = pasos[acta.estado];
  return paso ? [accion(paso[0], base + "/" + paso[1])] : [];
}

export function Inspecciones({ flujo }: { flujo: Flujo }) {
  const { periodo, rol, catalogos } = flujo;
  return <Panel titulo="Inspecciones de campo" extra={<span className="contador">{periodo.inspecciones.length}</span>}>
    {!periodo.inspecciones.length && <Vacio titulo="Aún no hay inspecciones"
      detalle={rol === ADMIN ? "Programa una inspección desde un programa en ejecución." : "Las inspecciones aparecen después de su programación."}
      accion={rol === ADMIN && <button className="boton boton-secundario" onClick={() => flujo.ir("programas")}>Ver programas</button>} />}
    <div className="fichas">{periodo.inspecciones.map((i) => {
      const base = `/inspecciones/${i.id}`;
      const acciones: Accion[] = [];
      const esCampo = rol === CAMPO;
      if (esCampo && !i.cerradoEn) {
        if (i.estado === "programada") acciones.push(accion("Iniciar inspección", `${base}/iniciarInspeccion`, [], {
          offline: { inspeccionId: i.id, estadoLocal: "enCampo" },
        }));
        if (i.estado === "enCampo") acciones.push(capturarCampo(i), accion("Registrar impedimento", `${base}/registrarImpedimento`, [
          { nombre: "motivo", etiqueta: "Motivo del impedimento", tipo: "textarea" },
        ], { offline: { inspeccionId: i.id, estadoLocal: "noVerificable" } }));
        if (["enCampo", "pendienteDeEnvio", "enValidacion", "pendienteDeCorreccion"].includes(i.estado)) {
          acciones.push(adjuntarEvidencia(i, { ruc: catalogos?.ejecutorTitular.ruc, rol }));
        }
        if (i.estado === "pendienteDeEnvio") acciones.push(accion("Sincronizar captura", `${base}/sincronizar`, [], {
          offline: { inspeccionId: i.id, estadoLocal: "enValidacion" },
        }));
        if (i.estado === "pendienteDeCorreccion") acciones.push(accion("Enviar evidencia completada", `${base}/completarEvidencia`));
        if (i.estado === "registradaConforme" || i.estado === "registradaConHallazgos") {
          acciones.push(accion("Emitir acta de campo", `${base}/emitirActa`, i.estado === "registradaConHallazgos" && !i.observacionRevisadaId ? hallazgo : [],
            { descripcion: "El acta queda en borrador para verificar, firmar y registrar." }));
        }
      }
      if (esCampo) acciones.push(...accionesActa(i));
      if (rol === ADMIN && !i.cerradoEn && i.estado === "enValidacion") {
        acciones.push(accion("Validar resultado de campo", `${base}/validarResultado`, [
          seleccionar("resultado", "Resultado", [opcion("conforme", "Conforme"), opcion("hallazgos", "Con hallazgos")]),
        ], { descripcion: "Revise primero que las evidencias de la inspección estén validadas." }));
      }
      if (rol === ADMIN && !i.cerradoEn && i.estado === "noVerificable") acciones.push(accion("Programar nueva inspección", `${base}/reprogramarNuevaInspeccion`, [], {
        descripcion: "Se conserva el intento y se programa otra inspección para el mismo alcance.",
      }));
      if (rol === ADMIN && i.estado === "registradaConHallazgos" && !i.observacionRevisadaId) {
        acciones.push(accion("Registrar observación adicional", `${base}/crearObservaciones`, hallazgo));
      }
      return <Ficha key={i.id} titulo={i.tramo.codigoTramoGIS} codigo={i.codigoInspeccion} estado={i.estado}
        cerrado={!!i.cerradoEn} acciones={<Botones flujo={flujo} acciones={acciones} />}>
        <Datos filas={[["Fecha de campo", fecha(i.fechaHoraReal, true)], ["Evidencias", i.evidencias.length],
          ["Resultado", etiqueta(i.resultadoGlobal)], ["Origen del tramo", "GIS"]]} />
        {i.obligaciones.length > 0 && <details><summary>Obligaciones asociadas ({i.obligaciones.length})</summary>
          <ul className="lista-tramos">{i.obligaciones.map((o) => <li key={o.id}><strong>{o.codigoObligacion}</strong><span>{o.hechoVerificable}</span></li>)}</ul>
        </details>}
        {i.acta && <div className="acta-resumen"><div><strong>Acta de campo</strong><p className="codigo">{i.acta.numeroActa}</p></div>
          <span>{etiqueta(i.acta.estado)}{i.acta.fechaEmision ? " · " + fecha(i.acta.fechaEmision) : ""}</span></div>}
      </Ficha>;
    })}</div>
  </Panel>;
}

export function Evidencias({ flujo }: { flujo: Flujo }) {
  const lista = flujo.periodo.inspecciones.flatMap((i) => i.evidencias.map((e) => ({ i, e })));
  return <Panel titulo="Evidencias y versiones" extra={<span className="contador">{lista.length}</span>}>
    {!lista.length && <Vacio titulo="Aún no hay evidencias" detalle="Adjunte el archivo desde una inspección o una subsanación." />}
    <div className="fichas">{lista.map(({ i, e }) => {
      const ultima = e.versiones.at(-1);
      const base = `/evidencias/${e.id}`;
      const acciones: Accion[] = [];
      if (flujo.rol === ADMIN && e.estado === "cargada") acciones.push(accion("Validar evidencia", `${base}/validarEvidencia`, [], {
        descripcion: "La API comprobará la ubicación y, para subcontratistas, consultará la vigencia en el RNP.",
      }));
      if (e.estado === "observada" && (flujo.rol === CAMPO && !e.subsanacionId || flujo.rol === CONTRATISTA && e.subsanacionId)) {
        acciones.push(adjuntarEvidencia(i, { evidenciaId: e.id, ruc: ultima?.identificacionEjecutor ?? flujo.catalogos?.ejecutorTitular.ruc, rol: flujo.rol }));
      }
      return <Ficha key={e.id} titulo={ultima?.nombreArchivo ?? "Evidencia"} codigo={e.codigoEvidencia}
        estado={e.estado} acciones={<Botones flujo={flujo} acciones={acciones} />}>
        <Datos filas={[["Tramo", i.tramo.codigoTramoGIS], ["Captura", fecha(ultima?.fechaCaptura, true)],
          ["Ejecutor material", ultima?.identificacionEjecutor ?? "—"], ["Actividad", ultima?.actividadEjecutada ?? "—"]]} />
        {e.fuentesRevision && <div className="fuentes">{e.fuentesRevision.map((fuente, j) => <FuenteDato key={j} fuente={fuente} detalle={
          fuente.verificado === undefined ? undefined : fuente.verificado ? "Verificado" : "Requiere revisión"
        } />)}</div>}
        <ul className="versiones">{e.versiones.map((v) => <li key={v.id}><div>
          <strong>Versión {v.numeroVersion}</strong><span>{v.nombreArchivo}</span>
          {v.modoAlmacenamiento && <FuenteDato fuente={{ origen: "Almacén de evidencias", modo: v.modoAlmacenamiento }} />}
        </div><button type="button" className="boton boton-secundario" disabled={!flujo.conectado}
          onClick={() => flujo.ejecutar(accion("Descargar versión", `${base}/archivos/${v.numeroVersion}`, [], { metodo: "GET", descarga: true }))}>
          Descargar
        </button></li>)}</ul>
      </Ficha>;
    })}</div>
  </Panel>;
}

function contrastes(periodo: Periodo, evaluacion: Evaluacion): ContrasteEditable[] {
  const incorporadas = new Set((evaluacion.actas ?? []).map((registro) => registro.actaId));
  return periodo.inspecciones.filter((i) => i.acta && incorporadas.has(i.acta.id)).flatMap((i) =>
    i.obligaciones.map((o) => {
      const previo = evaluacion.contrastes?.find((c) => c.inspeccionId === i.id && c.obligacionId === o.id);
      return {
        inspeccionId: i.id, obligacionId: o.id, codigo: o.codigoObligacion, tramo: i.tramo.codigoTramoGIS,
        hecho: o.hechoVerificable, criterio: o.criterioAceptacion, ejecutado: previo?.ejecutado ?? "", cumple: previo?.cumple ?? false,
      };
    }));
}

export function Evaluaciones({ flujo }: { flujo: Flujo }) {
  const { periodo, rol } = flujo;
  return <Panel titulo="Evaluación técnica" extra={rol === ADMIN && !periodo.evaluaciones.some((e) => !e.cerradoEn) ?
    <Botones flujo={flujo} acciones={[accion("Abrir evaluación", `/contratos/${periodo.contrato.id}/evaluaciones`, [],
      { fijo: { periodo: periodo.periodo }, descripcion: "La evaluación incorpora las actas firmadas y registradas del periodo." })]} /> : undefined}>
    {!periodo.evaluaciones.length && <Vacio titulo="Aún no hay una evaluación técnica"
      detalle="La administración abre la evaluación para incorporar las actas del periodo." />}
    <div className="fichas">{periodo.evaluaciones.map((e) => {
      const base = `/evaluaciones/${e.id}`;
      const acciones: Accion[] = [];
      const filas = contrastes(periodo, e);
      if (rol === ADMIN && !e.cerradoEn) {
        if (e.estadoInforme === "enElaboracion") acciones.push(accion("Iniciar evaluación", `${base}/iniciarEvaluacion`, [],
          { descripcion: "Se requiere al menos un acta firmada y registrada del periodo." }));
        if (["enEvaluacion", "enReevaluacion"].includes(e.estadoInforme) && filas.length) {
          acciones.push(accion("Contrastar obligaciones", `${base}/contrastarObligaciones`, [], { contraste: filas }));
        }
        if (e.estadoInforme === "conObservaciones") acciones.push(accion("Cerrar por incumplimiento", `${base}/cerrarEvaluacion`));
        if (["evaluacionFavorable", "evaluacionDesfavorable"].includes(e.estadoInforme)) {
          acciones.push(accion("Emitir evaluación", `${base}/emitirEvaluacion`));
        }
        if (e.estadoInforme === "emitido" && e.resultadoEvaluacion === "favorable" && !e.conformidades.some((c) => !c.cerradoEn)) {
          acciones.push(accion("Preparar conformidad", `${base}/conformidades`));
        }
      }
      return <Ficha key={e.id} titulo={mes(e.periodoEvaluado)} codigo={e.codigoInforme} estado={e.estadoInforme}
        acciones={<Botones flujo={flujo} acciones={acciones} />}>
        <Datos filas={[["Actas incorporadas", e.actas?.length ?? 0], ["Obligaciones contrastadas", e.contrastes?.length ?? 0],
          ["Resultado", etiqueta(e.resultadoEvaluacion)]]} />
        {filas.some((fila) => fila.ejecutado) && <details><summary>Ver contraste técnico</summary>
          {filas.filter((fila) => fila.ejecutado).map((fila) => <div className="contraste-lectura" key={fila.codigo + fila.inspeccionId}>
            <strong>{fila.codigo}</strong><span>{fila.hecho}</span><span>{fila.ejecutado}</span><span>{fila.cumple ? "Cumple" : "Con hallazgo"}</span>
          </div>)}
        </details>}
      </Ficha>;
    })}</div>
  </Panel>;
}

export function Conformidades({ flujo }: { flujo: Flujo }) {
  const { periodo, rol } = flujo;
  const registros = periodo.evaluaciones.flatMap((evaluacion) => evaluacion.conformidades.map((c) => ({ c, evaluacion })));
  const favorable = periodo.evaluaciones.find((e) => !e.cerradoEn && e.resultadoEvaluacion === "favorable" && e.estadoInforme === "emitido"
    && e.conformidades.length === 0);
  return <Panel titulo="Conformidad técnica" extra={rol === ADMIN && favorable ?
    <Botones flujo={flujo} acciones={[accion("Preparar conformidad", `/evaluaciones/${favorable.id}/conformidades`)]} /> : undefined}>
    {!registros.length && <Vacio titulo="Aún no hay informes de conformidad"
      detalle="Debe existir una evaluación favorable emitida y verificación de campo registrada en el periodo." />}
    <div className="fichas">{registros.map(({ c, evaluacion }) => {
      const base = `/conformidades/${c.id}`;
      const acciones: Accion[] = [];
      const expedientes = evaluacion.expedientes.filter((e) => !e.cerradoEn);
      const seleccionarExpediente = seleccionar("expedienteId", "Expediente asociado",
        expedientes.map((e) => opcion(e.id, e.codigoExpediente)), expedientes.length === 1 ? expedientes[0].id : undefined);
      if (rol === ADMIN && !c.cerradoEn) {
        if (c.estado === "enPreparacion") acciones.push(accion("Verificar sustento", `${base}/verificarSustento`));
        if (c.estado === "enValidacion") acciones.push(accion("Validar requisitos", `${base}/validarSustento`, expedientes.length ? [seleccionarExpediente] : []));
        if (c.estado === "porCorregir") acciones.push(accion("Corregir sustento", `${base}/corregirSustento`));
        if (c.estado === "emitido") acciones.push(accion("Comunicar al expediente", `${base}/comunicarConformidad`, [seleccionarExpediente]));
        if (c.estado === "enGarantia") acciones.push(accion("Registrar vicio oculto", `${base}/vicioOcultoDetectado`));
        if (c.estado === "reabiertoPorVicioOculto") {
          const registradas = periodo.inspecciones.filter((i) => i.estado === "registradaConforme");
          if (registradas.length) acciones.push(accion("Registrar reinspección conforme", `${base}/nuevaInspeccionConforme`, [
            seleccionar("inspeccionId", "Inspección registrada", registradas.map((i) => opcion(i.id, i.codigoInspeccion))),
          ]));
        }
        if (c.estado === "archivado") acciones.push(accion("Cerrar archivo del informe", `${base}/archivarInforme`));
        if (c.estado === "enGarantia" && flujo.relojDemo) acciones.push(reloj("InformeConformidad", c.id));
      }
      if (rol === AREA && c.estado === "pendienteDeFirma" && !c.cerradoEn) {
        acciones.push(accion("Firmar y emitir conformidad", `${base}/firmarInforme`, [
          moneda("montoFinalAprobado", "Monto final aprobado", expedientes.length === 1 ? expedientes[0].montoSolicitado : undefined),
          ...(expedientes.length ? [seleccionarExpediente] : []),
        ]));
      }
      if (c.fechaHoraEmision) acciones.push({
        titulo: "Ver informe", informe: {
          contrato: periodo.contrato.numeroContrato, periodo: mes(periodo.periodo), codigo: c.codigoInforme,
          monto: soles(c.montoFinalAprobado), fecha: fecha(c.fechaHoraEmision, true),
          resultado: etiqueta(c.resultado), emisor: c.emisor?.nombre ?? "Área usuaria",
        },
      });
      return <Ficha key={c.id} titulo={mes(periodo.periodo)} codigo={c.codigoInforme} estado={c.estado}
        cerrado={!!c.cerradoEn} acciones={<Botones acciones={acciones} flujo={flujo} />}>
        <Datos filas={[["Emisión", fecha(c.fechaHoraEmision, true)], ["Monto aprobado", soles(c.montoFinalAprobado)],
          ["Responsable", c.emisor?.nombre ?? "Área usuaria"], ["Resultado", etiqueta(c.resultado)]]} />
        {c.estado === "pendienteDeFirma" && rol !== AREA && <Aviso>El área usuaria tiene pendiente la firma.</Aviso>}
      </Ficha>;
    })}</div>
  </Panel>;
}
