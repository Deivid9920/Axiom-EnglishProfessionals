-- Cola persistente de operaciones remotas de suspension/reanudacion de cobro
-- (regla 4.1 del documento rector).
--
-- La congelacion local de Individual Pro y la pausa en Mercado Pago son dos
-- operaciones distintas. Ejecutar la remota dentro de la transaccion local
-- someteria el alta institucional a un servicio externo; ejecutarla despues sin
-- persistencia dejaba el resultado en memoria, de modo que un fallo de red
-- dejaba la suscripcion congelada localmente pero con el mandato de cobro
-- vigente en el proveedor. Esta tabla cierra esa diferencia: la fila se escribe
-- dentro de la misma transaccion que confirma la congelacion y el worker la
-- ejecuta despues con reintentos.
--
-- Migracion aditiva: crea una tabla nueva y no toca datos existentes.

-- CreateTable
CREATE TABLE "OperacionRemota" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "proveedor" TEXT NOT NULL DEFAULT 'mercado_pago',
    "referenciaRemota" TEXT NOT NULL,
    "operacion" TEXT NOT NULL,
    "estado" TEXT NOT NULL DEFAULT 'pendiente',
    "intentos" INTEGER NOT NULL DEFAULT 0,
    "nextRetryAt" DATETIME,
    "claimedAt" DATETIME,
    "ultimoError" TEXT,
    "estadoRemoto" TEXT,
    "processedAt" DATETIME,
    "userId" TEXT,
    "subscriptionId" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "OperacionRemota_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "OperacionRemota_subscriptionId_fkey" FOREIGN KEY ("subscriptionId") REFERENCES "Subscription" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "OperacionRemota_estado_nextRetryAt_idx" ON "OperacionRemota"("estado", "nextRetryAt");

-- CreateIndex
CREATE INDEX "OperacionRemota_referenciaRemota_operacion_estado_idx" ON "OperacionRemota"("referenciaRemota", "operacion", "estado");

-- CreateIndex
CREATE INDEX "OperacionRemota_userId_idx" ON "OperacionRemota"("userId");

-- Una sola operacion remota activa por suscripcion y accion.
--
-- Sin este indice, dos congelaciones simultaneas de la misma suscripcion
-- encolarian dos pausas identicas: la segunda llegaria al proveedor y este la
-- aplicaria de nuevo (idempotente, pero cobra capacidad y oculta el problema),
-- o peor, una liberacion podria encolar una reanudacion antes de que su pausa
-- gemela hubiera sido procesada. El indice rechaza el duplicado en el motor, con
-- la misma autoridad que el resto del esquema.
--
-- Es parcial: el historico de operaciones ya resueltas debe conservarse, porque
-- es la traza de auditoria de que el cobro se detuvo y se reanudo.
CREATE UNIQUE INDEX IF NOT EXISTS "OperacionRemota_one_active_per_subscription"
  ON "OperacionRemota"("referenciaRemota", "operacion") WHERE "estado" IN ('pendiente', 'procesando');