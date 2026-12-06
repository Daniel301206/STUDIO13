import prisma from "../config/databases.js";
import { isObjectBody, reportControllerError } from "./_shared.js";
import {
  buildTestNotification,
  getPushConfig,
  isPushConfigured,
  sendAdminPush,
} from "../services/pushNotifications.js";

const MAX_DISPOSITIVOS_POR_CUENTA = 20;
const base64Pattern = /^[A-Za-z0-9+/_-]+={0,2}$/;

const endpointValido = (value) => {
  if (typeof value !== "string" || value.length < 20 || value.length > 4096) return false;
  try {
    return new URL(value).protocol === "https:";
  } catch {
    return false;
  }
};

const fechaExpiracion = (value) => {
  if (value === undefined || value === null) return null;
  const number = Number(value);
  if (!Number.isFinite(number) || number <= 0) return undefined;
  const date = new Date(number);
  return Number.isNaN(date.getTime()) ? undefined : date;
};

const config = (_req, res) => res.json(getPushConfig());

const subscribe = async (req, res) => {
  if (!isObjectBody(req.body)) return res.status(400).json({ error: "La suscripción no es válida." });
  if (!isPushConfigured()) {
    return res.status(503).json({
      code: "push_not_configured",
      error: "Las notificaciones push no están configuradas en el servidor.",
    });
  }

  const subscription = req.body.subscription;
  if (!isObjectBody(subscription) || !endpointValido(subscription.endpoint)) {
    return res.status(400).json({ error: "El endpoint de la suscripción no es válido." });
  }

  const p256dh = subscription.keys?.p256dh;
  const auth = subscription.keys?.auth;
  if (
    typeof p256dh !== "string" ||
    p256dh.length < 16 ||
    p256dh.length > 255 ||
    !base64Pattern.test(p256dh) ||
    typeof auth !== "string" ||
    auth.length < 8 ||
    auth.length > 255 ||
    !base64Pattern.test(auth)
  ) {
    return res.status(400).json({ error: "Las claves de la suscripción no son válidas." });
  }

  const expirationTime = fechaExpiracion(subscription.expirationTime);
  if (expirationTime === undefined) {
    return res.status(400).json({ error: "La fecha de expiración de la suscripción no es válida." });
  }

  const userAgent = typeof req.get("user-agent") === "string" ? req.get("user-agent").slice(0, 255) : null;

  try {
    const existente = await prisma.adminPushSubscription.findUnique({
      where: { endpoint: subscription.endpoint },
      select: { id: true, adminUserId: true },
    });
    if (!existente || existente.adminUserId !== req.admin.id) {
      const total = await prisma.adminPushSubscription.count({ where: { adminUserId: req.admin.id } });
      if (total >= MAX_DISPOSITIVOS_POR_CUENTA) {
        return res.status(409).json({
          error: `Puedes registrar hasta ${MAX_DISPOSITIVOS_POR_CUENTA} dispositivos. Desactiva un dispositivo antiguo antes de añadir otro.`,
        });
      }
    }

    const guardada = await prisma.adminPushSubscription.upsert({
      where: { endpoint: subscription.endpoint },
      create: {
        adminUserId: req.admin.id,
        endpoint: subscription.endpoint,
        p256dh,
        auth,
        expirationTime,
        userAgent,
      },
      update: {
        adminUserId: req.admin.id,
        p256dh,
        auth,
        expirationTime,
        userAgent,
      },
      select: { id: true },
    });

    const dispositivos = await prisma.adminPushSubscription.count({ where: { adminUserId: req.admin.id } });
    return res.status(existente ? 200 : 201).json({ ok: true, id: guardada.id, devices: dispositivos });
  } catch (error) {
    return reportControllerError(res, "guardar la suscripción de notificaciones", error);
  }
};

const unsubscribe = async (req, res) => {
  if (!isObjectBody(req.body) || !endpointValido(req.body.endpoint)) {
    return res.status(400).json({ error: "El endpoint de la suscripción no es válido." });
  }

  try {
    const result = await prisma.adminPushSubscription.deleteMany({
      where: { endpoint: req.body.endpoint, adminUserId: req.admin.id },
    });
    return res.json({ ok: true, removed: result.count });
  } catch (error) {
    return reportControllerError(res, "desactivar las notificaciones", error);
  }
};

const test = async (req, res) => {
  if (!isPushConfigured()) {
    return res.status(503).json({
      code: "push_not_configured",
      error: "Las notificaciones push no están configuradas en el servidor.",
    });
  }
  if (req.body !== undefined && !isObjectBody(req.body)) {
    return res.status(400).json({ error: "La solicitud no es válida." });
  }

  const endpoint = req.body?.endpoint;
  if (endpoint !== undefined && !endpointValido(endpoint)) {
    return res.status(400).json({ error: "El endpoint de la suscripción no es válido." });
  }

  try {
    if (endpoint) {
      const propia = await prisma.adminPushSubscription.findFirst({
        where: { endpoint, adminUserId: req.admin.id },
        select: { id: true },
      });
      if (!propia) return res.status(404).json({ error: "Este dispositivo no está suscrito a los avisos." });
    }

    const resultado = await sendAdminPush(buildTestNotification(), endpoint ? { endpoints: [endpoint] } : {});
    if (!resultado.sent) {
      return res.status(502).json({
        error: "No se pudo entregar la notificación de prueba. Revisa la suscripción e inténtalo de nuevo.",
        ...resultado,
      });
    }
    return res.json({ ok: true, ...resultado });
  } catch (error) {
    return reportControllerError(res, "enviar la notificación de prueba", error);
  }
};

export default { config, subscribe, unsubscribe, test };
