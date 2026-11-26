"use client";

import { accion, ADMIN, CAMPO, texto } from "../lib/acciones";
import { fecha, mes, soles } from "../lib/modelo";
import { Aviso, Estado, FuenteDato, Panel, Vacio } from "./ui";
import { Botones, type Flujo } from "./flujo-prioritario";

export function Resumen({ flujo }: { flujo: Flujo }) {
  const { periodo, catalogos, rol } = flujo;
  const inspeccionesRealizadas = periodo.inspecciones.filter((i) => ["registradaConforme", "registradaConHallazgos"].includes(i.estado)).length;
  const observaciones = periodo.inspecciones.flatMap((i) => i.observaciones);
  const abiertas = observaciones.filter((o) => !o.cerradoEn && o.estado !== "subsanada").length;
  const conformidades = periodo.evaluaciones.flatMap((e) => e.conformidades);
  const expedientes = periodo.evaluaciones.flatMap((e) => e.expedientes);
  const alertas = expedientes.filter((e) => e.avisoProximoVencimiento || e.plazoVencido);
  const seccionInicial = rol === CAMPO ? "inspecciones" : rol === ADMIN ? "programas" : rol === "area_usuaria" ? "conformidad" : "observaciones";
  const etapas = [
    { titulo: "Programar supervisión", descripcion: "Aprobar cobertura e iniciar el periodo.", seccion: "programas",
      hecho: periodo.programas.some((p) => ["enEjecucion", "cerrado", "reprogramando"].includes(p.estado)) },
    { titulo: "Verificar en campo", descripcion: "Registrar evidencias y firmar el acta.", seccion: "inspecciones",
      hecho: periodo.inspecciones.some((i) => i.acta?.estado === "registrada") },
    ...(rol === CAMPO ? [] : [
      { titulo: "Evaluar el servicio", descripcion: "Contrastar lo ejecutado con las obligaciones.", seccion: "evaluaciones",
        hecho: periodo.evaluaciones.some((e) => e.estadoInforme === "emitido" && e.resultadoEvaluacion === "favorable") },
      { titulo: "Emitir conformidad", descripcion: "Formalizar la conformidad con el área usuaria.", seccion: "conformidad",
        hecho: conformidades.some((c) => !!c.fechaHoraEmision) },
      { titulo: "Derivar a Finanzas", descripcion: "Remitir el expediente conformado.", seccion: "expedientes",
        hecho: expedientes.some((e) => e.estadoExpediente === "remitidoAPago") },
    ]),
  ];
  const primero = etapas.findIndex((etapa) => !etapa.hecho);
  const fuentes = [
    catalogos?.fuentes.pladicop ?? periodo.fuentes.pladicop,
    ...(catalogos?.fuentes.rnp ? [catalogos.fuentes.rnp] : []),
    ...(catalogos?.fuentes.gis ?? periodo.fuentes.gis),
    ...(rol === CAMPO ? [] : [periodo.fuentes.erp]),
  ];

  const objeto = (catalogos?.fuentes.pladicop.dato ?? periodo.fuentes.pladicop.dato) as { objeto?: string } | undefined;
  const tareas = rol === CAMPO ? periodo.inspecciones.filter((i) => !i.cerradoEn).length :
    rol === "area_usuaria" ? conformidades.filter((c) => c.estado === "pendienteDeFirma").length :
    rol === "contratista" ? observaciones.filter((o) => o.estado === "enSubsanacion").length : abiertas;

  return <>
    <section className="hero">
      <div className="hero-contenido">
        <p className="sobrelinea"><span className="punto-inline" />Periodo de supervisión</p>
        <h2>{mes(periodo.periodo)}</h2>
        <p>{objeto?.objeto ?? "Supervisión del servicio de mantenimiento"}</p>
        <div className="hero-acciones">
          <button className="boton boton-primario" type="button" onClick={() => flujo.ir(seccionInicial)}>
            {rol === CAMPO ? "Ver inspecciones" : rol === ADMIN ? "Gestionar programa" : rol === "area_usuaria" ? "Ver conformidades" : "Ver observaciones"}
          </button>
          {objeto?.objeto && <FuenteDato fuente={catalogos?.fuentes.pladicop ?? periodo.fuentes.pladicop} />}
        </div>
      </div>
      <div className="hero-lateral">
        <small>Contrato</small><strong>{periodo.contrato.numeroContrato}</strong>
        <Estado valor={periodo.contrato.estado} />
      </div>
    </section>
    <div className="metricas">
      <Metrica simbolo="▤" tono="azul" nombre="Programas del periodo" valor={periodo.programas.length}
        detalle={`${periodo.programas.filter((p) => p.estado === "enEjecucion").length} en ejecución`} />
      <Metrica simbolo="⌖" tono="verde" nombre="Inspecciones" valor={periodo.inspecciones.length}
        detalle={`${inspeccionesRealizadas} registradas en campo`} />
      <Metrica simbolo="◇" tono="ambar" nombre={rol === "area_usuaria" ? "Firmas pendientes" : rol === CAMPO ? "Inspecciones activas" : "Observaciones abiertas"}
        valor={tareas} detalle={rol === "area_usuaria" ? "Del área usuaria" : `${observaciones.length} observaciones en el periodo`} />
      <Metrica simbolo="✓" tono="morado" nombre={rol === CAMPO ? "Actas registradas" : "Conformidades emitidas"}
        valor={rol === CAMPO ? periodo.inspecciones.filter((i) => i.acta?.estado === "registrada").length : conformidades.filter((c) => c.fechaHoraEmision).length}
        detalle={rol === CAMPO ? "Verificación en campo" : `${expedientes.filter((e) => e.estadoExpediente === "remitidoAPago").length} expedientes derivados`} />
    </div>
    {!!alertas.length && <Aviso>{alertas.some((e) => e.plazoVencido) ? "Hay expedientes con plazo de revisión vencido." : "Hay expedientes próximos a vencer."}
      <button type="button" className="enlace" onClick={() => flujo.ir("expedientes")}>Ver expedientes</button>
    </Aviso>}
    <div className="resumen-columnas">
      <Panel titulo="Flujo del periodo" clase="flujo-panel">
        <ol className="pasos">{etapas.map((etapa, i) => <li key={etapa.seccion} className={etapa.hecho ? "paso-hecho" : i === primero ? "paso-activo" : ""}>
          <span aria-hidden="true" className="paso-icono">{etapa.hecho ? "✓" : i === primero ? "◆" : "○"}</span>
          <button type="button" onClick={() => flujo.ir(etapa.seccion)}><strong>{etapa.titulo}</strong><span>{etapa.descripcion}</span></button>
          <span className="paso-estado">{etapa.hecho ? "Completado" : i === primero ? "Siguiente" : "Pendiente"}</span>
        </li>)}</ol>
      </Panel>
      <Panel titulo="Fuentes y contrato" clase="fuentes-panel">
        <div className="fuentes resumen-fuentes">{fuentes.map((fuente, i) => <FuenteDato key={fuente.origen + i} fuente={fuente} />)}</div>
        <div className="contrato-montos">
          <div><small>Monto vigente</small><strong>{soles(periodo.contrato.montoVigente)}</strong></div>
          <div><small>Penalidades acumuladas</small><strong>{soles(periodo.contrato.montoPenalidadesAcumuladas)}</strong></div>
        </div>
        <p className="vigencia">Vigencia del contrato · {fecha(periodo.contrato.fechaInicio)} – {fecha(periodo.contrato.fechaFin)}</p>
        {rol === ADMIN && <div className="fuentes-acciones"><Botones flujo={flujo} acciones={[
          accion("Importar contrato", "/contratos/importarPladicop", [texto("numero", "Número de contrato")],
            { descripcion: "Consulta el contrato en Pladicop y comprueba el registro del proveedor." }),
          ...(periodo.contrato.estado === "suscrito" ? [accion("Iniciar vigencia", `/contratos/${periodo.contrato.id}/iniciarVigencia`)] : []),
        ]} /></div>}
      </Panel>
    </div>
    <Panel titulo="Inspecciones recientes" extra={<button className="enlace" type="button" onClick={() => flujo.ir("inspecciones")}>Ver inspecciones</button>}>
      {!periodo.inspecciones.length ? <Vacio titulo="Aún no hay actividad de campo" detalle="Las inspecciones del periodo aparecerán aquí." /> :
        <div className="tabla-marco"><table className="tabla"><thead><tr><th>Tramo</th><th>Fecha de campo</th><th>Estado</th><th>Evidencias</th></tr></thead>
          <tbody>{periodo.inspecciones.slice(-5).reverse().map((i) => <tr key={i.id}><td><strong>{i.tramo.codigoTramoGIS}</strong></td>
            <td>{fecha(i.fechaHoraReal, true)}</td><td><Estado valor={i.estado} /></td><td>{i.evidencias.length}</td></tr>)}</tbody>
        </table></div>}
    </Panel>
  </>;
}

function Metrica({ simbolo, tono, nombre, valor, detalle }: { simbolo: string; tono: string; nombre: string; valor: number; detalle: string }) {
  return <article className="metrica">
    <div><span>{nombre}</span><strong>{valor}</strong><small>{detalle}</small></div>
    <span className={`metrica-icono metrica-${tono}`} aria-hidden="true">{simbolo}</span>
  </article>;
}
