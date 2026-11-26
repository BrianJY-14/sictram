# SICTRAM

Sistema de soporte a la supervisión y conformidad del servicio de mantenimiento. Proyecto académico SI604V de la Universidad Nacional de Ingeniería.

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

## Dominio

Las 13 tablas de transición viven en `apps/api/src/dominio`. Cada tabla declara sus estados, eventos, guardas y efectos. El motor devuelve el siguiente estado y sus efectos, o un rechazo con el requisito aplicable.

```sh
npm test
```

La suite comprueba las diez invariantes del modelo. La API obtiene los hechos de las guardas de los registros y guarda el estado y la auditoría en una transacción.

## API y evidencia

Las operaciones comparten el prefijo `/api/v1`. Envíe correo y clave a `POST /auth/login` y use el token como `Authorization: Bearer` en las rutas protegidas. Los módulos de `apps/api/src/api` agrupan supervisión, evidencia, evaluación, observaciones, valorización e historial.

`AVISO_CONFORMIDAD_HORAS` permite configurar la anticipación del aviso en la consulta del periodo. La API calcula el vencimiento desde la recepción según el tipo de entregable.

Para archivos, configure `SUPABASE_URL`, `SUPABASE_STORAGE_BUCKET` con un bucket privado y `SUPABASE_SERVICE_ROLE_KEY` en el backend. Adjunte `contenidoBase64` al registrar o corregir evidencia. La API calcula SHA-256, crea una clave por carga que se conserva en PostgreSQL y ofrece descargas temporales por versión mediante `GET /evidencias/:id/archivos/:version`. El perfil demo permite referencias HTTPS ficticias con su hash. La firma de actas autentica el registro dentro de SICTRAM. El registro de ERP conserva una referencia de la operación externa.

La prueba de integración requiere una base desechable con las migraciones y el seed aplicados. Configure `SICTRAM_TEST_DATABASE_URL` y la misma `DEMO_PASSWORD` con que se ejecutó el seed, y ejecute `npm run test:api -w @sictram/api`.
