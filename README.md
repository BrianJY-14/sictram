# SICTRAM

Sistema de soporte a la supervisión y conformidad del servicio de mantenimiento. Proyecto académico SI604V de la Universidad Nacional de Ingeniería.

## Arranque local

Requiere Node.js 22.12 o 24 y una base PostgreSQL accesible. Instale las dependencias desde la raíz con `npm ci`. Copie `apps/api/.env.example` a `apps/api/.env` y configure `DATABASE_URL` y una `DEMO_PASSWORD` de al menos 12 caracteres para la base de demostración.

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

La suite comprueba las diez invariantes del modelo. Las máquinas son funciones puras. Al integrarlas en la API, los hechos de cada guarda se obtienen de registros persistidos y el estado, los efectos y la auditoría se guardan en la misma transacción.
