import { consultarDisponibilidadGoogle, duracionReservaMinutos } from "./googleCalendar.js";

const CATEGORIAS_CON_FECHA = ["SESION", "ALQUILER", "TARIFA"];
const ESTADOS_ACTIVOS = ["PENDIENTE", "CONFIRMADA"];
const MINUTO_MS = 60_000;
const DIA_MS = 24 * 60 * MINUTO_MS;
const fechaLimaPattern = /^(\d{4})-(\d{2})-(\d{2})$/;
const horaPattern = /^(\d{2}):(\d{2})$/;

export const parseFechaLima = (value) => {
  if (typeof value !== "string") return null;
  const match = value.match(fechaLimaPattern);
  if (!match) return null;
  const [, anioTexto, mesTexto, diaTexto] = match;
  const anio = Number(anioTexto);
  const mes = Number(mesTexto);
  const dia = Number(diaTexto);
  if (mes < 1 || mes > 12 || dia < 1 || dia > new Date(Date.UTC(anio, mes, 0)).getUTCDate()) return null;
  return new Date(Date.UTC(anio, mes - 1, dia, 5));
};

const inicioReservacion = (reservacion) => {
  if (reservacion.fechaHora) return new Date(reservacion.fechaHora);
  if (!reservacion.fecha || typeof reservacion.hora !== "string") return null;
  const hora = reservacion.hora.match(horaPattern);
  if (!hora) return null;
  const fecha = new Date(reservacion.fecha);
  if (Number.isNaN(fecha.getTime())) return null;
  const dia = fecha.toISOString().slice(0, 10);
  const instante = new Date(`${dia}T${hora[1]}:${hora[2]}:00-05:00`);
  return Number.isNaN(instante.getTime()) ? null : instante;
};

const finReservacion = (reservacion, inicio) => {
  let fin = inicio.getTime() + duracionReservaMinutos * MINUTO_MS;
  const finCampania = reservacion.campania?.fin ? new Date(reservacion.campania.fin).getTime() : NaN;
  if (Number.isFinite(finCampania) && finCampania > inicio.getTime()) fin = Math.min(fin, finCampania);
  return new Date(fin);
};

export const combinarIntervalosOcupados = (intervalos) => {
  const ordenados = intervalos
    .map((intervalo) => ({ inicio: new Date(intervalo.inicio), fin: new Date(intervalo.fin) }))
    .filter((intervalo) => Number.isFinite(intervalo.inicio.getTime()) && Number.isFinite(intervalo.fin.getTime()) && intervalo.fin > intervalo.inicio)
    .sort((a, b) => a.inicio - b.inicio);
  const combinados = [];
  for (const intervalo of ordenados) {
    const anterior = combinados.at(-1);
    if (anterior && intervalo.inicio <= anterior.fin) {
      if (intervalo.fin > anterior.fin) anterior.fin = intervalo.fin;
    } else {
      combinados.push({ ...intervalo });
    }
  }
  return combinados;
};

export const consultarIntervalosOcupados = async (database, inicio, fin) => {
  const desdeConsulta = new Date(inicio.getTime() - duracionReservaMinutos * MINUTO_MS);
  const google = await consultarDisponibilidadGoogle(desdeConsulta, fin);
  const reservaciones = await database.reservacion.findMany({
      where: {
        categoriaServicio: { in: CATEGORIAS_CON_FECHA },
        estado: { in: ESTADOS_ACTIVOS },
        OR: [
          { fechaHora: { gte: desdeConsulta, lt: fin } },
          { fecha: { gte: new Date(inicio.getTime() - DIA_MS), lt: fin } },
        ],
      },
      select: { fechaHora: true, fecha: true, hora: true, campania: { select: { fin: true } } },
    });
  const intervalosNeon = reservaciones.flatMap((reservacion) => {
    const reservaInicio = inicioReservacion(reservacion);
    if (!reservaInicio) return [];
    const reservaFin = finReservacion(reservacion, reservaInicio);
    return reservaFin > inicio && reservaInicio < fin ? [{ inicio: reservaInicio, fin: reservaFin }] : [];
  });
  return combinarIntervalosOcupados([...google, ...intervalosNeon]);
};

export const slotDisponible = (inicio, duracionMinutos, intervalos) => {
  const fin = inicio.getTime() + duracionMinutos * MINUTO_MS;
  return !intervalos.some((intervalo) => inicio.getTime() < intervalo.fin.getTime() && fin > intervalo.inicio.getTime());
};

export const intervaloDentroDelRango = (inicio, fin, minDate, maxDate) =>
  (!minDate || inicio >= minDate) && (!maxDate || fin <= maxDate);
