# SICTRAM

SICTRAM es una aplicación académica para supervisar el mantenimiento y la reparación de redes y plantas en el caso SEDAPAL. Reúne, por contrato y periodo, qué debía ejecutar el contratista, qué se comprobó en campo y qué resultado sustentó la conformidad técnica. Proyecto del curso SI604V de la Universidad Nacional de Ingeniería.

**Administración del contrato** programa y contrasta. El **Supervisor de campo** registra la visita, la evidencia y el acta. El **Contratista** presenta el entregable y atiende observaciones. El **Área usuaria** firma y emite la conformidad. El proceso puede generar observaciones con plazo de subsanación, o una conformidad que habilita la derivación del expediente a Finanzas.

## Demostración publicada

La demostración usa el contrato ficticio `SICTRAM-DEMO-001` y cinco adaptadores simulados. Seleccione **noviembre de 2026** para consultar el ensayo completo. Contiene el programa, la inspección con evidencia y acta, la evaluación favorable, el expediente y la conformidad emitida por Área Usuaria Demo. [Abrir SICTRAM](https://sictram.vercel.app/) · [Consultar la salud de la API](https://sictram-api.onrender.com/api/v1/salud)

El guion incluye los cuatro perfiles, los archivos ficticios para repetir el flujo y las capturas del informe y de su firma en el historial. [Recorrido de cinco minutos](docs/recorrido-demo.md) · [Guion por módulos](#guion-por-módulos)

Para probar los formularios actualizados, seleccione **diciembre de 2026** y un contrato del catálogo ficticio `SICTRAM-CTR-001` a `SICTRAM-CTR-006`. Administración asigna supervisores, obligaciones y fechas en **Programas**. Cada supervisor consulta sus visitas asignadas. Si aparece **Cargando periodo…**, espere a que arranque la API y use **Actualizar periodo**.

## Requerimientos funcionales

| Código | Requerimiento | Dónde se muestra | Prioridad |
| --- | --- | --- | :---: |
| RF-01 | Programar por contrato y periodo con riesgo del tramo, obligaciones, supervisor, frecuencia y fechas por visita. | Programas | 1 |
| RF-02 | Registrar mediciones y resultados por criterio y generar acta cuando se valida la visita, con o sin hallazgos. | Inspecciones | 1 |
| RF-03 | Adjuntar evidencia con fecha, tramo, actividad, ejecutor y criterio aplicable, conservando las versiones. | Inspecciones y Evidencias | 1 |
| RF-04 | Validar los datos y la habilitación del ejecutor material. | Evidencias | 1 |
| RF-05 | Contrastar lo ejecutado con el hecho verificable de cada obligación. | Evaluaciones | 1 |
| RF-06 | Registrar observaciones con el documento afectado, la descripción, el plazo y el estado. | Inspecciones y Observaciones | 1 |
| RF-07 | Comunicar la observación al contratista y registrar la fecha. | Observaciones | 2 |
| RF-08 | Registrar la subsanación y programar una nueva verificación del alcance observado. | Observaciones e Inspecciones | 2 |
| RF-09 | Registrar la penalidad aplicada, su monto y su sustento. | Penalidades | 2 |
| RF-10 | Emitir el informe de conformidad con contrato, periodo, resultado y responsable. | Conformidades | 1 |
| RF-11 | Contar el plazo desde la recepción del entregable y avisar antes de su vencimiento. | Expedientes y Resumen | 2 |
| RF-12 | Consultar el estado del periodo y el historial de verificaciones, observaciones y subsanaciones. | Resumen e Historial | 3 |

La prioridad 1 reúne las funciones indispensables para la conformidad, la 2 cubre el control del cumplimiento y la 3 corresponde a consulta y seguimiento.

## Requerimientos no funcionales

| Código | Requerimiento del diseño | Aplicación en la demo |
| --- | --- | --- |
| RNF-01 | Trabajo en campo sin conexión. | El navegador conserva inspecciones consultadas y una cola en IndexedDB. La API acepta reenvíos con la misma clave sin duplicar el registro. Se verificó el reenvío por HTTP. |
| RNF-02 | Evidencia con fecha y ubicación confiables. | Se registran fecha, coordenadas y ejecutor material. El puerto GIS comprueba la ubicación con datos simulados y cada versión conserva su SHA-256. |
| RNF-03 | Seguridad por roles. | La API autoriza cada operación y reserva `firmarInforme` al Área usuaria. |
| RNF-04 | Interoperabilidad con el GIS. | `GeoRedPort` recibe el código del tramo y devuelve su ubicación o el estado de disponibilidad. |
| RNF-05 | Interoperabilidad con el ERP. | `ErpPort` registra localmente la intención de descuento o devengado como pendiente de confirmación. |
| RNF-06 | Cumplimiento normativo. | El backend aplica las guardas, plazos y topes modelados. Las reglas principales tienen pruebas de invariantes. |
| RNF-07 | Registro no modificable con autor y fecha. | El historial muestra las transiciones y PostgreSQL protege la auditoría y las versiones de evidencia para que solo admitan inserciones. |
| RNF-08 | Disponibilidad 24×7 como objetivo. | El entorno gratuito puede arrancar en frío o quedar pausado. La web muestra la espera y reintenta las lecturas de la API. |

## Diagramas de diseño

### Diagrama de clases

Las 16 clases del dominio conectan el contrato y sus obligaciones con el programa, la inspección, el acta y los informes del periodo. El modelo muestra cómo la evaluación se apoya en actas y cómo la conformidad sustenta la valorización. [Fuente editable](docs/diagramas/clases.puml) · [Esquema Prisma](apps/api/prisma/schema.prisma)

![Diagrama de clases de SICTRAM con las 16 entidades del dominio](docs/diagramas/clases.svg)

### Diagrama de casos de uso

Los cuatro roles se vinculan a los diez casos de uso. **CU-02** incluye el registro de evidencia **CU-03**. La consecuencia pactada **CU-10** extiende la gestión de observaciones **CU-06** cuando se cumplen las condiciones de aplicación. [Fuente editable](docs/diagramas/casos-de-uso.puml)

![Diagrama de casos de uso de SICTRAM con actores, casos e integraciones](docs/diagramas/casos-de-uso.svg)

### Diagrama de secuencia

El recorrido vincula programación, mediciones, evidencia y emisión. PostgreSQL conserva las versiones de evidencia y las transiciones. El puntaje es preliminar: Administración valida la inspección antes de su registro definitivo. El acta firmada y registrada habilita la evaluación y el Área usuaria emite la conformidad. [Fuente editable](docs/diagramas/secuencia.puml)

![Secuencia desde la programación de la supervisión hasta la conformidad](docs/diagramas/secuencia.svg)

El modelo conceptual conecta los antecedentes del contrato con la supervisión, la decisión de conformidad y el seguimiento de pendientes. [Fuente editable](docs/diagramas/modelo-consensuado.puml)

<details>
<summary>Modelo conceptual consensuado</summary>

![Del alcance contractual a la supervisión y el seguimiento](docs/diagramas/modelo-consensuado.svg)

</details>

<details>
<summary>CU-01 · Programar supervisión</summary>

![Secuencia de validación de cobertura y creación de visitas por fecha](docs/diagramas/cu01-programacion.svg)

[Fuente editable](docs/diagramas/cu01-programacion.puml)

</details>

<details>
<summary>CU-02 · Registrar verificación en campo</summary>

![Secuencia de medición por criterio, revisión y generación del acta](docs/diagramas/cu02-verificacion.svg)

[Fuente editable](docs/diagramas/cu02-verificacion.puml)

</details>

<details>
<summary>CU-03 · Registrar evidencia</summary>

![Secuencia de carga de evidencia, versionado y vínculo con el criterio](docs/diagramas/cu03-evidencia.svg)

[Fuente editable](docs/diagramas/cu03-evidencia.puml)

</details>

### Diagrama de estados

Cada máquina indica el estado del objeto, el evento que solicita el cambio y las condiciones que lo permiten. En el informe de conformidad, `firmarInforme()` lo lleva de **Pendiente de firma** a **Emitido** cuando la operación corresponde al Área usuaria.

<img src="docs/diagramas/estados/13_informe_conformidad.png" alt="Diagrama de estados del Informe de conformidad" width="660">

<details>
<summary>Ver las 13 máquinas de estados del Taller N5</summary>

| Objeto | Diagrama |
| --- | --- |
| Contrato | [Contrato](docs/diagramas/estados/01_contrato.png) |
| Tramo de red | [Tramo de red](docs/diagramas/estados/02_tramo_red.png) |
| Supervisor | [Supervisor](docs/diagramas/estados/03_supervisor.png) |
| Programa de supervisión | [Programa de supervisión](docs/diagramas/estados/04_programa_supervision.png) |
| Expediente de valorización | [Expediente de valorización](docs/diagramas/estados/05_expediente_valorizacion.png) |
| Inspección de campo | [Inspección de campo](docs/diagramas/estados/06_inspeccion_campo.png) |
| Evidencia digital | [Evidencia digital](docs/diagramas/estados/07_evidencia_digital.png) |
| Acta de verificación | [Acta de verificación](docs/diagramas/estados/08_acta_verificacion.png) |
| Informe de evaluación | [Informe de evaluación](docs/diagramas/estados/09_informe_evaluacion_servicio.png) |
| Observación | [Observación](docs/diagramas/estados/10_observacion.png) |
| Subsanación | [Subsanación](docs/diagramas/estados/11_subsanacion.png) |
| Penalidad contractual | [Penalidad contractual](docs/diagramas/estados/12_penalidad_contractual.png) |
| Informe de conformidad | [Informe de conformidad](docs/diagramas/estados/13_informe_conformidad.png) |

</details>

### Diagrama de despliegue

Vercel sirve la web, Render ejecuta la API y Supabase aloja PostgreSQL. El navegador consulta la API por HTTPS. El backend usa una conexión PostgreSQL con TLS y ejecuta los cinco adaptadores simulados. [Fuente editable](docs/diagramas/despliegue.puml)

![Despliegue de SICTRAM con navegador, Vercel, Render y Supabase](docs/diagramas/despliegue.svg)

## Guion por módulos

Abra **Programas** con Administración y seleccione **SICTRAM-CTR-001** en **diciembre de 2026** para mostrar CU-01 a CU-03. Use **SICTRAM-DEMO-001** en **noviembre de 2026** para mostrar el expediente y la conformidad ya emitida.

| Módulo | Qué explicar | Qué abrir o señalar |
| --- | --- | --- |
| **Resumen** | «Esta pantalla muestra cuánto avanzó la supervisión del contrato en el periodo». | Señale el contrato, el flujo del periodo y el origen **Simulado** de las fuentes. |
| **Programas** | «La administración decide qué tramos revisar, con qué frecuencia y quién los supervisa». | Abra **Programar supervisión**. Señale el origen del riesgo, la cobertura RN-05 y las fechas por supervisor. |
| **Inspecciones** | «El supervisor registra en campo el tramo, las obligaciones verificadas y el resultado». | Abra una visita asignada en diciembre. Muestre la ficha de mediciones por criterio y el puntaje preliminar. En noviembre puede mostrar el acta ya registrada. |
| **Evidencias** | «Cada archivo se conserva con su fecha, ejecutor y versión». | Adjunte un archivo a un criterio de la inspección y señale la versión y el origen simulado del almacén. |
| **Evaluaciones** | «La administración contrasta el hecho verificable del contrato con lo que quedó registrado en el acta». | Abra **Ver contraste técnico** y muestre `OBL-DEMO-001` con resultado **Cumple**. |
| **Observaciones** | «Si hay un hallazgo, se documenta y se comunica por la DEC. La subsanación da paso a una nueva verificación». | Abra la sección. Noviembre muestra **Sin observaciones registradas** porque la inspección del ensayo fue conforme. |
| **Expedientes** | «Al recibir el entregable se registra el monto solicitado y empieza el plazo de revisión». | En la ficha, señale el monto de S/ 1 200,50, la fecha de recepción y **Vence revisión**. |
| **Conformidades** | «Administración prepara el sustento y el Área usuaria emite el informe». | Abra **Ver informe** y muestre el importe aprobado, el resultado **Conforme** y quién lo emitió. |
| **Penalidades** | «Una penalidad se sustenta y el tope se comprueba al aplicarla. El registro en el ERP es simulado». | Abra el módulo y señale el acumulado de la demo. La inspección conforme del ensayo no generó penalidades. |
| **Historial** | «Podemos reconstruir quién ejecutó una transición, cuándo y qué estado cambió». | Busque `firmarInforme` y muestre **Pendiente de firma → Emitido** y **Área Usuaria Demo**. |

Para repetir en vivo la creación del programa, la captura de evidencia y la emisión con los cuatro perfiles, siga los pasos del ensayo. [Recorrido de cinco minutos](docs/recorrido-demo.md)

## Arranque local

Requiere Node.js 22.12 o 24 y una base PostgreSQL accesible. Instale las dependencias desde la raíz con `npm ci`. Copie `apps/api/.env.example` a `apps/api/.env` y configure `DATABASE_URL`, una `DEMO_PASSWORD` de al menos 12 caracteres para la base de demostración y un `JWT_SECRET` aleatorio de al menos 32 caracteres.

```sh
npm run db:demo
```

El comando genera el cliente Prisma, aplica las migraciones pendientes y carga el catálogo ficticio `SICTRAM-CTR-001` a `006` y el contrato histórico `SICTRAM-DEMO-001`. Puede repetirse en la misma base. Las cuentas existentes conservan su clave y el contrato conserva su estado.

| Rol | Cuenta ficticia |
| --- | --- |
| Administración del contrato | `administracion@sictram.example` |
| Supervisor de campo | `supervision@sictram.example` |
| Área usuaria | `area.usuaria@sictram.example` |
| Contratista | `contratista@sictram.example` |

La clave inicial de estas cuatro cuentas se toma de `DEMO_PASSWORD` y se almacena con scrypt y una sal independiente por cuenta.

```sh
npm run dev:api
npm run dev:web
```

Ejecute los comandos en terminales distintas. La web usa el puerto 3000 y el endpoint de salud de la API está en `http://localhost:4000/api/v1/salud`. Use `npm run build` y `npm run typecheck` para verificar los dos proyectos.

## Interfaz

La web apunta a `http://localhost:4000` por defecto. Para conectarla a otro backend, configure `NEXT_PUBLIC_API_URL` en `apps/web/.env.local` antes de compilar y autorice el origen de la web mediante `WEB_ORIGIN` en la API. La navegación identifica el contrato y el periodo en uso, las acciones se habilitan según el rol y el historial se consulta por periodo.

Para trabajar en campo sin red, el supervisor abre primero su periodo con conexión. En un navegador con IndexedDB y service workers, la interfaz y las últimas inspecciones consultadas quedan disponibles en ese dispositivo. Los comandos y archivos pendientes se conservan por cuenta y se envían al reconectar en orden, con una clave que evita aplicar la misma solicitud dos veces.

## Despliegue de demostración

1. Use un proyecto Supabase dedicado a SICTRAM con la Data API desactivada. En **Connect**, seleccione **Session pooler** (puerto `5432`). Sustituya el marcador por la contraseña de la base, codificada para URL si contiene caracteres reservados. SICTRAM configura `sslmode=verify-full` para el pooler y carga el certificado público de Supabase incluido en el repositorio. [Configuración SSL de Supabase](https://supabase.com/docs/guides/platform/ssl-enforcement)
2. En Render, importe la rama `main` como Blueprint desde el repositorio de GitHub. Introduzca en el panel la cadena de conexión como `DATABASE_URL` y una `DEMO_PASSWORD` de al menos 12 caracteres para iniciar sesión en la aplicación. Render genera `JWT_SECRET`.
3. En Vercel, importe el mismo repositorio con el preset Next.js y seleccione `apps/web` como directorio raíz. Defina `NEXT_PUBLIC_API_URL` con la URL HTTPS pública de la API de Render, sin añadir `/api/v1`, antes de desplegar en producción.
4. El Blueprint autoriza el origen de producción `https://sictram.vercel.app` mediante `WEB_ORIGIN`. Si el dominio cambia, actualice ese valor sin añadir una barra final. Compruebe `/api/v1/salud` en Render e inicie sesión en Vercel con una de las cuentas ficticias.

En Render, la API aplica las migraciones pendientes y ejecuta el seed idempotente antes de escuchar peticiones. Los cinco puertos usan adaptadores simulados y las versiones de evidencia se guardan en PostgreSQL. Supabase puede pausar la base gratuita si detecta poca actividad durante siete días. Antes de la exposición, compruebe que el proyecto está activo y restáurelo en el panel si está pausado. [Pausa de proyectos gratuitos](https://supabase.com/docs/guides/platform/free-project-pausing)

## Dominio

Las 13 tablas de transición viven en `apps/api/src/dominio`. Cada tabla declara sus estados, eventos, guardas y efectos. El motor devuelve el siguiente estado y sus efectos, o un rechazo con el requisito aplicable.

```sh
npm test
```

La suite comprueba las once invariantes del modelo. La API obtiene los hechos de las guardas de los registros y de los puertos correspondientes. Guarda el estado y la auditoría en una transacción.

## API y evidencia

Las operaciones comparten el prefijo `/api/v1`. Envíe correo y clave a `POST /auth/login` y use el token como `Authorization: Bearer` en las rutas protegidas. Los módulos de `apps/api/src/api` agrupan supervisión, evidencia, evaluación, observaciones, valorización e historial.

`AVISO_CONFORMIDAD_HORAS` permite configurar la anticipación del aviso en la consulta del periodo. La API calcula el vencimiento desde la recepción según el tipo de entregable.

Los cinco adaptadores son simulados por defecto. `REGISTRO_PROVEEDORES_ADAPTADOR`, `PORTAL_CONTRATACIONES_ADAPTADOR`, `GEO_RED_ADAPTADOR`, `ERP_ADAPTADOR` y `ALMACEN_EVIDENCIAS_ADAPTADOR` seleccionan las fuentes. Consulte sus estados y orígenes en `/integraciones` y en las consultas del contrato. Los catálogos de RNP, Pladicop y GIS traen registros ficticios. El ERP guarda localmente las intenciones de descuento y devengado como pendientes de confirmación.

Las respuestas de los puertos incluyen `origen`, `modo` y `estado`. La interfaz muestra el origen junto al dato y permite seguir usando el resto de la pantalla cuando un puerto devuelve `no_disponible`. Los adaptadores simulados son los predeterminados para la exposición y el despliegue.

Adjunte `contenidoBase64` al registrar o corregir evidencia. La API calcula SHA-256, asigna una clave única a cada versión y ofrece descargas firmadas mediante `GET /evidencias/:id/archivos/:version`. La demostración guarda los archivos en PostgreSQL. El adaptador existente de Supabase se activa con `ALMACEN_EVIDENCIAS_ADAPTADOR=supabase` y requiere la URL, el bucket privado y la credencial autorizada en el backend.

En cada consulta u operación se aplican primero los vencimientos del alcance consultado. La auditoría conserva la fecha del registro y la fecha efectiva. Para la exposición, `RELOJ_DEMOSTRACION=true` habilita `POST /demostracion/reloj` en perfil demo para administración del contrato. Recibe `entidad`, `entidadId` y `dias`, y adelanta solo ese objeto. La siguiente lectura o acción aplica los vencimientos correspondientes. Las respuestas de rechazo devuelven `codigo` y `mensaje`.

La prueba de integración requiere una base desechable con las migraciones y el seed aplicados. Configure `SICTRAM_TEST_DATABASE_URL` y la misma `DEMO_PASSWORD` con que se ejecutó el seed, y ejecute `npm run test:api -w @sictram/api`.
