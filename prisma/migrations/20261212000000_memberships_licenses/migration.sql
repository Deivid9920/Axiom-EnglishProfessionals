-- Membresias, licencias y estados (Fases 5-7 del documento rector).
-- Migracion aditiva: crea tablas nuevas y anade columnas con valor por defecto.
-- No elimina registros existentes; las tablas reconstruidas copian sus datos.

-- CreateTable
CREATE TABLE "StudentLicense" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "institutionId" TEXT NOT NULL,
    "studentId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'available',
    "currentGroupId" TEXT,
    "assignedAt" DATETIME,
    "assignedById" TEXT,
    "releasedAt" DATETIME,
    "releasedById" TEXT,
    "releaseReason" TEXT,
    "expiresAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "StudentLicense_institutionId_fkey" FOREIGN KEY ("institutionId") REFERENCES "Institution" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "StudentLicense_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "EnrollmentRequest" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "institutionId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "requestedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "decidedAt" DATETIME,
    "decidedById" TEXT,
    "decisionNote" TEXT,
    "licenseId" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "EnrollmentRequest_institutionId_fkey" FOREIGN KEY ("institutionId") REFERENCES "Institution" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "EnrollmentRequest_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "LeaveRequest" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "institutionId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "groupId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "teacherId" TEXT,
    "teacherDecidedAt" DATETIME,
    "teacherNote" TEXT,
    "coordinatorId" TEXT,
    "coordinatorDecidedAt" DATETIME,
    "licenseKept" BOOLEAN,
    "licenseId" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "LeaveRequest_institutionId_fkey" FOREIGN KEY ("institutionId") REFERENCES "Institution" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "LeaveRequest_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "LeaveRequest_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "Group" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "UserMembership" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "planCode" TEXT,
    "status" TEXT NOT NULL DEFAULT 'free',
    "startsAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "endsAt" DATETIME,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "frozenSubscriptionId" TEXT,
    "frozenAt" DATETIME,
    "frozenRemainingDays" INTEGER,
    "institutionId" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "UserMembership_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_Institution" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "verificationCode" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "verifiedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "requestedById" TEXT,
    "seatsContracted" INTEGER NOT NULL DEFAULT 0,
    "staffSeats" INTEGER NOT NULL DEFAULT 0
);
INSERT INTO "new_Institution" ("createdAt", "id", "name", "requestedById", "status", "updatedAt", "verificationCode", "verifiedAt") SELECT "createdAt", "id", "name", "requestedById", "status", "updatedAt", "verificationCode", "verifiedAt" FROM "Institution";
DROP TABLE "Institution";
ALTER TABLE "new_Institution" RENAME TO "Institution";
CREATE UNIQUE INDEX "Institution_verificationCode_key" ON "Institution"("verificationCode");
CREATE INDEX "Institution_status_idx" ON "Institution"("status");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE INDEX "StudentLicense_institutionId_status_idx" ON "StudentLicense"("institutionId", "status");

-- CreateIndex
CREATE INDEX "StudentLicense_studentId_idx" ON "StudentLicense"("studentId");

-- CreateIndex
CREATE INDEX "StudentLicense_currentGroupId_idx" ON "StudentLicense"("currentGroupId");

-- CreateIndex
CREATE INDEX "EnrollmentRequest_institutionId_status_idx" ON "EnrollmentRequest"("institutionId", "status");

-- CreateIndex
CREATE INDEX "EnrollmentRequest_studentId_status_idx" ON "EnrollmentRequest"("studentId", "status");

-- CreateIndex
CREATE INDEX "LeaveRequest_institutionId_status_idx" ON "LeaveRequest"("institutionId", "status");

-- CreateIndex
CREATE INDEX "LeaveRequest_studentId_status_idx" ON "LeaveRequest"("studentId", "status");

-- CreateIndex
CREATE INDEX "LeaveRequest_groupId_idx" ON "LeaveRequest"("groupId");

-- CreateIndex
CREATE INDEX "UserMembership_userId_isActive_idx" ON "UserMembership"("userId", "isActive");

-- CreateIndex
CREATE INDEX "UserMembership_kind_status_idx" ON "UserMembership"("kind", "status");
