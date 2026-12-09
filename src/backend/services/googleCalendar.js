import { createSign } from "node:crypto";
import env from "../config/env.js";

const CALENDAR_SCOPES = [
  "https://www.googleapis.com/auth/calendar.events",
  "https://www.googleapis.com/auth/calendar.events.freebusy",
].join(" ");
const ZONA_HORARIA = "America/Lima";
const GOOGLE_CALENDAR_ORIGIN = "https://www.googleapis.com";
const GOOGLE_TOKEN_URLS = new Set([
  "https://oauth2.googleapis.com/token",
  "https://www.googleapis.com/oauth2/v4/token",
]);
let tokenEnCache = null;

export class GoogleCalendarError extends Error {
  constructor(message, statusCode = 503) {
    super(message);
    this.name = "GoogleCalendarError";
    this.statusCode = statusCode;
  }
}

const base64Url = (valor) => Buffer.from(valor).toString("base64url");
const codificarSegmentoRuta = (valor) => encodeURIComponent(valor)
  .replace(/[.!'()*]/g, (caracter) => `%${caracter.charCodeAt(0).toString(16).toUpperCase()}`);

const validarUrlCalendar = (url) => {
  let destino;
  try {
    destino = new URL(url);
  } catch {
    throw new GoogleCalendarError("Temporalmente no se puede consultar la disponibilidad. Inténtalo nuevamente más tarde.");
  }
  const rutaPermitida = destino.pathname === "/calendar/v3/freeBusy"
    || /^\/calendar\/v3\/calendars\/[^/]+\/events$/.test(destino.pathname);
  if (destino.protocol !== "https:" || destino.origin !== GOOGLE_CALENDAR_ORIGIN
    || destino.username || destino.password || destino.search || destino.hash || !rutaPermitida) {
    throw new GoogleCalendarError("Temporalmente no se puede consultar la disponibilidad. Inténtalo nuevamente más tarde.");
  }
  return destino.href;
};

const obtenerCredenciales = () => {
  if (!env.GOOGLE_CALENDAR_CREDENTIALS_JSON || !env.GOOGLE_CALENDAR_ID) return null;
  try {
    const credenciales = JSON.parse(env.GOOGLE_CALENDAR_CREDENTIALS_JSON);
    if (!credenciales.client_email || !credenciales.private_key || !credenciales.token_uri) return null;
    return credenciales;
  } catch {
    return null;
  }
};

const requerirCredenciales = () => {
  const credenciales = obtenerCredenciales();
  if (!credenciales) {
    throw new GoogleCalendarError("Temporalmente no se puede consultar la disponibilidad. Inténtalo nuevamente más tarde.");
  }
  return credenciales;
};

const obtenerToken = async (credenciales) => {
  if (tokenEnCache && tokenEnCache.expiraEn > Date.now() + 60_000) return tokenEnCache.accessToken;
  if (!GOOGLE_TOKEN_URLS.has(credenciales.token_uri)) {
    throw new GoogleCalendarError("Temporalmente no se puede consultar la disponibilidad. Inténtalo nuevamente más tarde.");
  }

  const ahora = Math.floor(Date.now() / 1000);
  const encabezado = base64Url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const reclamos = base64Url(JSON.stringify({
    iss: credenciales.client_email,
    scope: CALENDAR_SCOPES,
    aud: credenciales.token_uri,
    iat: ahora,
    exp: ahora + 3600,
  }));
  const afirmacion = `${encabezado}.${reclamos}`;
  const firmador = createSign("RSA-SHA256");
  firmador.update(afirmacion);
  const jwt = `${afirmacion}.${firmador.sign(credenciales.private_key, "base64url")}`;
  let respuesta;
  try {
    respuesta = await fetch(credenciales.token_uri, {
      method: "POST",
      redirect: "error",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
        assertion: jwt,
      }),
      signal: AbortSignal.timeout(10_000),
    });
  } catch {
    throw new GoogleCalendarError("Temporalmente no se puede consultar la disponibilidad. Inténtalo nuevamente más tarde.");
  }
  if (!respuesta.ok) throw new GoogleCalendarError("Temporalmente no se puede consultar la disponibilidad. Inténtalo nuevamente más tarde.");
  const datos = await respuesta.json().catch(() => null);
  if (!datos?.access_token) throw new GoogleCalendarError("Temporalmente no se puede consultar la disponibilidad. Inténtalo nuevamente más tarde.");
  tokenEnCache = { accessToken: datos.access_token, expiraEn: Date.now() + Number(datos.expires_in || 3600) * 1000 };
  return tokenEnCache.accessToken;
};

const solicitarCalendar = async (url, accessToken, body, method = "POST") => {
  const urlValidada = validarUrlCalendar(url);
  let respuesta;
  try {
    respuesta = await fetch(urlValidada, {
      method,
      redirect: "error",
      headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(10_000),
    });
  } catch {
    throw new GoogleCalendarError("Temporalmente no se puede consultar la disponibilidad. Inténtalo nuevamente más tarde.");
  }
  return respuesta;
};

export const duracionReservaMinutos = env.GOOGLE_CALENDAR_DURATION_MINUTES;

export const consultarDisponibilidadGoogle = async (inicio, fin) => {
  const credenciales = requerirCredenciales();
  const accessToken = await obtenerToken(credenciales);
  const respuesta = await solicitarCalendar("https://www.googleapis.com/calendar/v3/freeBusy", accessToken, {
    timeMin: inicio.toISOString(),
    timeMax: fin.toISOString(),
    timeZone: ZONA_HORARIA,
    items: [{ id: env.GOOGLE_CALENDAR_ID }],
  });
  if (!respuesta.ok) throw new GoogleCalendarError("Temporalmente no se puede consultar la disponibilidad. Inténtalo nuevamente más tarde.");
  const datos = await respuesta.json().catch(() => null);
  const calendario = datos?.calendars?.[env.GOOGLE_CALENDAR_ID];
  if (!calendario || calendario.errors?.length || !Array.isArray(calendario.busy)) {
    throw new GoogleCalendarError("Temporalmente no se puede consultar la disponibilidad. Inténtalo nuevamente más tarde.");
  }
  return calendario.busy
    .map((intervalo) => ({ inicio: new Date(intervalo.start), fin: new Date(intervalo.end) }))
    .filter((intervalo) => Number.isFinite(intervalo.inicio.getTime()) && Number.isFinite(intervalo.fin.getTime()) && intervalo.fin > intervalo.inicio);
};

export const crearEventoGoogleCalendar = async (reservacion, { requerido = false } = {}) => {
  if (!reservacion?.fechaHora || reservacion.categoriaServicio === "MEMBRESIAS") return { omitido: true };
  const credenciales = obtenerCredenciales();
  if (!credenciales) {
    if (requerido) requerirCredenciales();
    return { omitido: true, motivo: "credenciales_no_configuradas" };
  }

  const inicio = new Date(reservacion.fechaHora);
  const finMs = inicio.getTime() + duracionReservaMinutos * 60_000;
  if (!Number.isFinite(inicio.getTime()) || !Number.isFinite(finMs) || finMs <= inicio.getTime()) {
    throw new Error("La reservación no tiene una fecha y hora válidas para Google Calendar.");
  }

  const accessToken = await obtenerToken(credenciales);
  const calendarioId = codificarSegmentoRuta(env.GOOGLE_CALENDAR_ID);
  const url = `https://www.googleapis.com/calendar/v3/calendars/${calendarioId}/events`;
  const descripcion = [
    `Estado: Solicitud pendiente`,
    `Servicio: ${reservacion.tipoSesion}`,
    `Cliente: ${reservacion.nombre}`,
    `Correo: ${reservacion.email}`,
    reservacion.telefono ? `Teléfono: ${reservacion.telefono}` : null,
    reservacion.campaniaNombre ? `Campaña: ${reservacion.campaniaNombre}` : null,
    reservacion.mensaje ? `Mensaje: ${reservacion.mensaje}` : null,
  ].filter(Boolean).join("\n");
  const respuesta = await solicitarCalendar(url, accessToken, {
    id: `s13${Number(reservacion.id).toString(16)}`,
    summary: `Solicitud · Studio13 · ${reservacion.tipoSesion}`,
    description: descripcion,
    status: "tentative",
    visibility: "private",
    start: { dateTime: inicio.toISOString(), timeZone: ZONA_HORARIA },
    end: { dateTime: new Date(finMs).toISOString(), timeZone: ZONA_HORARIA },
  });
  if (respuesta.status === 409) return { omitido: false, duplicado: true };
  if (!respuesta.ok) throw new GoogleCalendarError("No se pudo sincronizar la solicitud con Google Calendar.");
  const evento = await respuesta.json().catch(() => null);
  return { omitido: false, eventoId: evento?.id || `s13${Number(reservacion.id).toString(16)}` };
};

export const horarioMinutos = ZONA_HORARIA;
