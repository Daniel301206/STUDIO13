import webpush from "web-push";
import prisma from "../config/databases.js";
import env from "../config/env.js";

const vapidConfigured = Boolean(env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY && env.VAPID_SUBJECT);
let vapidError = null;
let vapidWarningShown = false;

if (vapidConfigured) {
  try {
    webpush.setVapidDetails(env.VAPID_SUBJECT, env.VAPID_PUBLIC_KEY, env.VAPID_PRIVATE_KEY);
  } catch {
    vapidError = "invalid_vapid_keys";
    if (!vapidWarningShown) {
      console.error(
        "[web push] Las claves VAPID no son válidas. Revisa VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY y VAPID_SUBJECT.",
      );
      vapidWarningShown = true;
    }
  }
}

export const isPushConfigured = () => vapidConfigured && !vapidError;

export const getPushConfig = () => {
  if (!vapidConfigured) {
    return {
      enabled: false,
      publicKey: null,
      reason: "VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY y VAPID_SUBJECT no están configuradas en el backend.",
    };
  }
  if (vapidError) {
    return {
      enabled: false,
      publicKey: null,
      reason: "Las claves VAPID configuradas no son válidas.",
    };
  }
  return { enabled: true, publicKey: env.VAPID_PUBLIC_KEY, reason: null };
};

export const buildReservationNotification = (reservacion) => {
  const confirmada = reservacion.estado === "CONFIRMADA";
  return {
    title: confirmada ? "Studio13 · Nueva reserva" : "Studio13 · Nueva solicitud",
    body: confirmada
      ? "Tienes una nueva reserva confirmada por revisar."
      : "Tienes una nueva solicitud por revisar.",
    tag: `studio13-${confirmada ? "reserva" : "solicitud"}-${reservacion.id}`,
    url: `/admin/Reservaciones?id=${encodeURIComponent(reservacion.id)}`,
    data: {
      tipo: confirmada ? "reserva" : "solicitud",
      reservacionId: reservacion.id,
    },
  };
};

export const buildTestNotification = () => ({
  title: "Studio13 · Notificaciones activas",
  body: "Este dispositivo recibirá avisos de nuevas solicitudes y reservas.",
  tag: "studio13-prueba",
  url: "/admin/Configuracion",
  data: { tipo: "prueba" },
});

const deleteExpiredSubscription = async (id) => {
  await prisma.adminPushSubscription.deleteMany({ where: { id } }).catch(() => undefined);
};

/**
 * Envía una notificación Web Push a los dispositivos suscritos de la dueña.
 * Nunca lanza: un fallo de push no debe afectar al guardado de solicitudes o reservas.
 */
export const sendAdminPush = async (notification, { endpoints } = {}) => {
  if (!isPushConfigured()) return { sent: 0, failed: 0, removed: 0, skipped: "not_configured" };

  let subscriptions;
  try {
    subscriptions = await prisma.adminPushSubscription.findMany({
      where: {
        adminUser: { role: "OWNER" },
        ...(Array.isArray(endpoints) && endpoints.length ? { endpoint: { in: endpoints } } : {}),
      },
      select: {
        id: true,
        endpoint: true,
        p256dh: true,
        auth: true,
        expirationTime: true,
      },
    });
  } catch (error) {
    console.error(`[web push] No se pudieron leer las suscripciones${error?.code ? ` (${error.code})` : ""}.`);
    return { sent: 0, failed: 0, removed: 0, skipped: "database_error" };
  }

  // El endpoint es único en la base, pero se deduplica de nuevo antes de enviar.
  const unicos = [...new Map(subscriptions.map((suscripcion) => [suscripcion.endpoint, suscripcion])).values()];
  const ahora = new Date();
  let sent = 0;
  let failed = 0;
  let removed = 0;

  await Promise.all(unicos.map(async (suscripcion) => {
    if (suscripcion.expirationTime && suscripcion.expirationTime <= ahora) {
      await deleteExpiredSubscription(suscripcion.id);
      removed += 1;
      return;
    }

    try {
      await webpush.sendNotification(
        {
          endpoint: suscripcion.endpoint,
          keys: { p256dh: suscripcion.p256dh, auth: suscripcion.auth },
        },
        JSON.stringify(notification),
        { TTL: 600, urgency: "high" },
      );
      sent += 1;
      await prisma.adminPushSubscription.updateMany({
        where: { id: suscripcion.id },
        data: { lastUsedAt: new Date() },
      }).catch(() => undefined);
    } catch (error) {
      failed += 1;
      if (error?.statusCode === 404 || error?.statusCode === 410) {
        await deleteExpiredSubscription(suscripcion.id);
        removed += 1;
      } else {
        console.error(
          `[web push] No se pudo enviar a una suscripción${error?.statusCode ? ` (${error.statusCode})` : ""}.`,
        );
      }
    }
  }));

  return { sent, failed, removed };
};

export const notifyReservationCreated = (reservacion) => {
  try {
    if (!reservacion?.id) return Promise.resolve({ sent: 0, failed: 0, removed: 0, skipped: "no_reservation" });
    return sendAdminPush(buildReservationNotification(reservacion)).catch((error) => {
      console.error(`[web push] Error inesperado al notificar una reservación${error?.code ? ` (${error.code})` : ""}.`);
      return { sent: 0, failed: 1, removed: 0, skipped: "unexpected_error" };
    });
  } catch (error) {
    console.error(`[web push] No se pudo preparar el aviso de una reservación${error?.code ? ` (${error.code})` : ""}.`);
    return Promise.resolve({ sent: 0, failed: 0, removed: 0, skipped: "unexpected_error" });
  }
};
