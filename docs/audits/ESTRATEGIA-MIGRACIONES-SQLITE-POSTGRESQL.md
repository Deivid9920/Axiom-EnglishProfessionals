# Estrategia de migraciones SQLite / PostgreSQL

Estado de la arquitectura de migraciones y la separacion formal entre ambos
motores. Documento de referencia para el cierre tecnico.

## 1. Diagnostico

`prisma/migrations/migration_lock.toml` declara `provider = "sqlite"`. Ese
archivo es la fuente de verdad de Prisma sobre que motor gobierna el historial
de migraciones, y admite un unico valor. Consecuencia practica: la cadena de
`prisma/migrations/` esta formalizada solo para SQLite.

El esquema `prisma/schema.prisma` declara `provider = "sqlite"` en su
datasource. El camino PostgreSQL existe, pero no como historial de migraciones:
se construye en caliente por `scripts/pg-test-schema.ts`, que copia el esquema,
sustituye el proveedor y la URL, y aplica con `prisma db push`.

Tres hallazgos sostenian esa separacion:

1. Dos migraciones usan `PRAGMA foreign_keys` y `PRAGMA defer_foreign_keys`.
   Son instrucciones exclusivas de SQLite. PostgreSQL las rechaza con error de
   sintaxis, de modo que `prisma migrate deploy` sobre PostgreSQL jamas pudo
   aplicarlas.
2. Esas mismas migraciones redefinen tablas con el patron de SQLite: crear
   `new_X`, copiar con `INSERT INTO ... SELECT`, borrar `X`, renombrar. Funciona
   en SQLite y tambien en PostgreSQL, salvo por los PRAGMA que lo flanquean.
3. Las tres restricciones parciales de integridad no puede declararlas Prisma en
   el esquema, porque solo representa indices unicos completos. Se instalan por
   SQL dentro de las migraciones y mediante script para la ruta `db push`.

Sobre el punto 3: los indices parciales con la sintaxis
`CREATE UNIQUE INDEX ... WHERE columna IN (...)` son validos en ambos motores.
No requieren variante por proveedor.

## 2. Estrategia adoptada

Un unico esquema Prisma como fuente de verdad de los modelos, y dos historiales
de migracion separados:

- `prisma/migrations/` — historial SQLite. Es el que gobierna
  `migration_lock.toml` y el que aplica `prisma migrate deploy` en desarrollo y
  en las instalaciones SQLite.
- `prisma/migrations-postgres/` — historial PostgreSQL, aplicado por
  `scripts/pg-migrate.ts`. PostgreSQL es el motor previsto para produccion
  multiinstitucional.

La separacion es deliberada y tiene un costo explicito: los dos historiales
deben mantenerse sincronizados a mano en cada cambio de esquema. Se rechazo la
alternativa de un directorio unico con SQL condicional porque Prisma no ofrece
esa capacidad: ejecuta el archivo `migration.sql` tal cual, sin preprocesador
por proveedor. Un comentario no puede condicionar una sentencia.

Se rechazo asimismo cambiar `provider` en `schema.prisma` a `postgresql`:
romperia el cliente SQLite que usan el desarrollo y las pruebas unitarias, y
obligaria a regenerar el cliente con un motor que no es el de esas pruebas.

## 3. Diferencias de tipos absorbidas

| Aspecto | SQLite | PostgreSQL | Tratamiento |
|---|---|---|---|
| Identificadores | `TEXT` | `TEXT` | Sin cambio |
| Booleanos | `BOOLEAN` | `BOOLEAN` | Prisma emite el tipo adecuado |
| Fechas | `DATETIME` | `DATETIME` | Prisma lo mapea a `timestamp(3)` |
| Enteros | `INTEGER` | `INTEGER` | Sin cambio |
| Clausulas foraneas | `ON DELETE` soportado | `ON DELETE` soportado | Sin cambio |
| Bloqueo de claves ajenas | `PRAGMA foreign_keys` | nativo, siempre activo | Eliminado en el historial PG |
| Defeerimiento | `PRAGMA defer_foreign_keys` | `SET CONSTRAINTS ALL DEFERRED` | Sustituido en el historial PG |
| Indices parciales | `WHERE estado IN (...)` | `WHERE estado IN (...)` | Sintaxis comun |

No se sustituyo `DATETIME` por `TIMESTAMP` en ningun historial. Prisma resuelve
el tipo concreto por proveedor a partir del modelo, y forzarlo en SQL
desincronizaria el esquema del modelo.

## 4. Como se aplica cada historial

SQLite, desarrollo y pruebas unitarias:

```
bun x prisma migrate deploy
```

PostgreSQL, pruebas de integracion: `scripts/pg-test-schema.ts` continua usando
`db push` sobre una base desechable de Testcontainers, porque alli interesa la
velocidad de arranque y no el historial. Las restricciones parciales se
instalan despues con `scripts/aplicar-restricciones-parciales.ts`.

PostgreSQL, instalacion formal:

```
bun run scripts/pg-migrate.ts --url postgres://...
```

El script aplica en orden los archivos de `prisma/migrations-postgres/` y
registra los aplicados en `_prisma_migrations_pg`, de modo que una segunda
invocacion no repita trabajo. No usa `prisma migrate deploy` porque el lock de
Prisma apunta a SQLite y ese comando se negaria a aplicar el historial con un
proveedor distinto del declarado.

## 5. Verificacion

Ambos historiales se aplican sobre bases desechables creadas para este cierre.
Los resultados se documentan en
`AXIOM-FINAL-STABILIZATION-AND-PR-READINESS.md`, separando lo verificado de lo
pendiente.