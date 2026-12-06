-- Suscripciones Web Push asociadas a cuentas administrativas.
-- No elimina ni modifica datos existentes.
CREATE TABLE "AdminPushSubscription" (
    "id" SERIAL NOT NULL,
    "adminUserId" INTEGER NOT NULL,
    "endpoint" TEXT NOT NULL,
    "p256dh" TEXT NOT NULL,
    "auth" TEXT NOT NULL,
    "expirationTime" TIMESTAMPTZ(3),
    "userAgent" VARCHAR(255),
    "lastUsedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "AdminPushSubscription_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "AdminPushSubscription_endpoint_key" ON "AdminPushSubscription"("endpoint");
CREATE INDEX "AdminPushSubscription_adminUserId_idx" ON "AdminPushSubscription"("adminUserId");

ALTER TABLE "AdminPushSubscription"
    ADD CONSTRAINT "AdminPushSubscription_adminUserId_fkey"
    FOREIGN KEY ("adminUserId") REFERENCES "AdminUser"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;
