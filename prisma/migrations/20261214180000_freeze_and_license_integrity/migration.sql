-- Congelacion efectivo de Individual Pro y preservacion de la preferencia de
-- renovacion (reglas 4.1, 5.1, 6 y 7.1 del documento rector).
--
-- La congelacion deja constancia en la propia suscripcion, de modo que el ciclo
-- de renovacion pueda excluirla sin recurrir a heuristicas de fechas.
ALTER TABLE "Subscription" ADD COLUMN "frozenAt" DATETIME;
ALTER TABLE "Subscription" ADD COLUMN "frozenRemainingDays" INTEGER;
ALTER TABLE "Subscription" ADD COLUMN "frozenOriginalEnd" DATETIME;

-- Preferencia de renovacion automatica previa a la congelacion. Se guarda para
-- restaurar el valor exacto al liberar la afiliacion, sin convertir un false en
-- true sin consentimiento del usuario (regla 6).
ALTER TABLE "Subscription" ADD COLUMN "frozenAutoRenew" BOOLEAN;

-- Las restricciones parciales de integridad no puede declararlas Prisma: solo
-- representa indices unicos completos, que bloquearian el historial legitimo.
-- Se instalan aqui, en la propia migracion, para que `migrate deploy` las
-- aplique sin depender de scripts externos.
--
-- Ambos motores aceptan estos indices parciales con la misma sintaxis. El
-- historico se conserva: solo se rechaza una SEGUNDA fila activa del mismo tipo.
CREATE UNIQUE INDEX IF NOT EXISTS "StudentLicense_one_active_per_student"
  ON "StudentLicense"("institutionId", "studentId") WHERE "status" = 'assigned';
CREATE UNIQUE INDEX IF NOT EXISTS "EnrollmentRequest_one_pending_per_student"
  ON "EnrollmentRequest"("institutionId", "studentId") WHERE "status" = 'pending';