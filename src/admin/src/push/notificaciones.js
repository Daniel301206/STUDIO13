import { API_BASE_URL, adminHeaders } from "../pages/useAdminCollection.js";

const crearError = (code, message, extra = {}) => Object.assign(new Error(message), { code, ...extra });

export const esIOS = () => {
  if (typeof navigator === "undefined") return false;
  return /iPad|iPhone|iPod/.test(navigator.userAgent)
    || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
};

export const esModoAplicacion = () => {
  if (typeof window === "undefined") return false;
  return window.matchMedia?.("(display-mode: standalone)").matches === true
    || window.navigator.standalone === true;
};

export const soportaNotificacionesPush = () => (
  typeof window !== "undefined"
  && window.isSecureContext
  && "serviceWorker" in navigator
  && "PushManager" in window
  && "Notification" in window
);

const leerRespuesta = async (response) => {
  try {
    return await response.json();
  } catch {
    return {};
  }
};

const lanzarSiNoAutorizado = (response, body) => {
  if (response.status !== 401) return;
  sessionStorage.removeItem("studio13AdminToken");
  sessionStorage.removeItem("studio13Admin");
  throw crearError("unauthorized", body?.error || "La sesión expiró. Inicia sesión nuevamente.", { status: 401 });
};

export const consultarConfiguracion = async () => {
  const response = await fetch(`${API_BASE_URL}/api/admin/push/config`, { headers: adminHeaders() });
  const body = await leerRespuesta(response);
  lanzarSiNoAutorizado(response, body);
  if (!response.ok) throw crearError("server_error", body.error || "No se pudo consultar la configuración de avisos.", { status: response.status });
  return { enabled: body.enabled === true, publicKey: body.publicKey || null, reason: body.reason || null };
};

const urlBase64AArray = (clave) => {
  const relleno = "=".repeat((4 - (clave.length % 4)) % 4);
  const base64 = (clave + relleno).replace(/-/g, "+").replace(/_/g, "/");
  const binario = atob(base64);
  return Uint8Array.from(binario, (caracter) => caracter.charCodeAt(0));
};

const mismaClave = (suscripcion, clave) => {
  const actual = suscripcion.options?.applicationServerKey;
  if (!actual) return true;
  const a = new Uint8Array(actual);
  if (a.length !== clave.length) return false;
  return a.every((valor, indice) => valor === clave[indice]);
};

const obtenerRegistro = async () => {
  let registro = await navigator.serviceWorker.getRegistration();
  if (!registro) {
    // Solo se registra al pulsar el botón (o al sincronizar un aviso ya activo),
    // para no alterar el servidor de desarrollo durante la navegación normal.
    registro = await navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`);
  }
  await navigator.serviceWorker.ready;
  return registro;
};

export const obtenerSuscripcionActual = async () => {
  if (!("serviceWorker" in navigator) || !("PushManager" in window)) return null;
  const registro = await navigator.serviceWorker.getRegistration();
  return registro ? registro.pushManager.getSubscription() : null;
};

const guardarEnServidor = async (suscripcion) => {
  const response = await fetch(`${API_BASE_URL}/api/admin/push/suscripciones`, {
    method: "POST",
    headers: adminHeaders(true),
    body: JSON.stringify({ subscription: suscripcion.toJSON ? suscripcion.toJSON() : suscripcion }),
  });
  const body = await leerRespuesta(response);
  lanzarSiNoAutorizado(response, body);
  if (!response.ok) {
    throw crearError(
      body.code === "push_not_configured" ? "server_disabled" : "server_error",
      body.error || "No se pudo guardar la suscripción en el servidor.",
      { status: response.status },
    );
  }
  return body;
};

/**
 * Activa Web Push en este dispositivo. Debe invocarse desde un clic de la usuaria:
 * en iOS la solicitud de permiso solo aparece tras una interacción directa.
 */
export const activarNotificaciones = async ({ configuracion } = {}) => {
  if (!window.isSecureContext) {
    throw crearError("insecure", "Los avisos requieren HTTPS. Abre el panel con una conexión segura.");
  }
  if (!soportaNotificacionesPush()) {
    throw crearError("unsupported", "Este navegador o dispositivo no admite notificaciones Web Push.");
  }
  if (esIOS() && !esModoAplicacion()) {
    throw crearError(
      "ios_install",
      "En iPhone o iPad, primero añade Studio13 Admin a la pantalla de inicio y ábrela desde su icono.",
    );
  }

  // Primero se pide el permiso para no perder la interacción directa de la usuaria.
  let permiso = Notification.permission;
  if (permiso === "default") permiso = await Notification.requestPermission();
  if (permiso === "denied") {
    throw crearError("denied", "Los avisos están bloqueados para Studio13. Actívalos en los ajustes del dispositivo.");
  }
  if (permiso !== "granted") {
    throw crearError("not_granted", "No se concedió permiso para mostrar notificaciones.");
  }

  const config = configuracion || await consultarConfiguracion();
  if (!config.enabled || !config.publicKey) {
    throw crearError("server_disabled", config.reason || "El servidor no tiene configuradas las claves de Web Push.");
  }

  const registro = await obtenerRegistro();
  const clave = urlBase64AArray(config.publicKey);
  let suscripcion = await registro.pushManager.getSubscription();

  if (suscripcion && !mismaClave(suscripcion, clave)) {
    await suscripcion.unsubscribe();
    suscripcion = null;
  }

  if (!suscripcion) {
    try {
      suscripcion = await registro.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: clave,
      });
    } catch {
      throw crearError("subscribe_failed", "No se pudo crear la suscripción de avisos en este dispositivo.");
    }
  }

  try {
    await guardarEnServidor(suscripcion);
  } catch (error) {
    await suscripcion.unsubscribe().catch(() => undefined);
    throw error;
  }

  return suscripcion;
};

export const desactivarNotificaciones = async () => {
  const suscripcion = await obtenerSuscripcionActual();
  if (!suscripcion) return { ok: true };

  const endpoint = suscripcion.endpoint;
  let errorServidor = null;
  try {
    const response = await fetch(`${API_BASE_URL}/api/admin/push/suscripciones`, {
      method: "DELETE",
      headers: adminHeaders(true),
      body: JSON.stringify({ endpoint }),
    });
    const body = await leerRespuesta(response);
    lanzarSiNoAutorizado(response, body);
    if (!response.ok) throw new Error(body.error || "No se pudo desactivar la suscripción en el servidor.");
  } catch (error) {
    errorServidor = error;
  }

  await suscripcion.unsubscribe();

  if (errorServidor) {
    throw crearError(
      "partial_unsubscribe",
      "Se desactivaron los avisos en este dispositivo, pero no se pudo borrar la suscripción del servidor. Se eliminará automáticamente si el servicio push la rechaza.",
      { cause: errorServidor },
    );
  }
  return { ok: true };
};

export const enviarNotificacionPrueba = async (endpoint) => {
  const response = await fetch(`${API_BASE_URL}/api/admin/push/prueba`, {
    method: "POST",
    headers: adminHeaders(true),
    body: JSON.stringify(endpoint ? { endpoint } : {}),
  });
  const body = await leerRespuesta(response);
  lanzarSiNoAutorizado(response, body);
  if (!response.ok) {
    throw crearError(
      body.code === "push_not_configured" ? "server_disabled" : "test_failed",
      body.error || "No se pudo enviar la notificación de prueba.",
      { status: response.status },
    );
  }
  return body;
};
