# SICTRAM

Sistema de soporte a la supervisión y conformidad del servicio de mantenimiento. Proyecto académico SI604V de la Universidad Nacional de Ingeniería.

## Demostración publicada

La demostración usa el contrato ficticio `SICTRAM-DEMO-001` y cinco adaptadores simulados. Seleccione **noviembre de 2026** para consultar el ensayo completo. Contiene el programa, la inspección con evidencia y acta, la evaluación favorable, el expediente y la conformidad emitida por Área Usuaria Demo. [Abrir SICTRAM](https://sictram.vercel.app/) · [Consultar la salud de la API](https://sictram-api.onrender.com/api/v1/salud)

El guion incluye los cuatro perfiles, los archivos ficticios para repetir el flujo y las capturas del informe y de su firma en el historial. [Recorrido de cinco minutos](docs/recorrido-demo.md)

El perfil Supervisor de campo ve el contrato cuando Administración le asigna un tramo en **Programas**. Si aparece **Cargando periodo…**, espere a que arranque la API y use **Actualizar periodo**.

## Arranque local

Requiere Node.js 22.12 o 24 y una base PostgreSQL accesible. Instale las dependencias desde la raíz con `npm ci`. Copie `apps/api/.env.example` a `apps/api/.env` y configure `DATABASE_URL`, una `DEMO_PASSWORD` de al menos 12 caracteres para la base de demostración y un `JWT_SECRET` aleatorio de al menos 32 caracteres.

```sh
npm run db:demo
```

El comando genera el cliente Prisma, aplica las migraciones pendientes y carga el contrato ficticio `SICTRAM-DEMO-001`. Puede repetirse en la misma base. Las cuentas existentes conservan su clave y el contrato conserva su estado.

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
