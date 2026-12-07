import bcrypt from "bcrypt";
import { randomBytes } from "node:crypto";
import prisma from "../config/databases.js";
import { notifyReservationCreated } from "../services/pushNotifications.js";
import { crearEventoGoogleCalendar, duracionReservaMinutos, GoogleCalendarError } from "../services/googleCalendar.js";
import { consultarIntervalosOcupados, parseFechaLima, slotDisponible } from "../services/reservationAvailability.js";
import {
  isObjectBody,
  parseId,
  pickDefined,
  reportControllerError,
} from "./_shared.js";

const fields = ["tipoSesion", "fecha", "hora"];
const categoriasServicio = new Set(["SESION", "ALQUILER", "TARIFA", "MEMBRESIAS"]);
const requiredFields = ["nombre", "email", "tipoSesion"];
const includeCliente = {
  cliente: { select: { id: true, nombre: true, email: true, telefono: true } },
  paquete: { select: { id: true, nombre: true, seccion: true } },
  campania: { select: { id: true, titulo: true, paqueteId: true, inicio: true, fin: true } },
};
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const fechaHoraLimaPattern = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/;

const procesarReservaCreada = async (reservacion, { exigirGoogle = false } = {}) => {
  void notifyReservationCreated(reservacion);
  try {
    const resultado = await crearEventoGoogleCalendar(reservacion, { requerido: exigirGoogle });
    return { sincronizada: !resultado.omitido };
  } catch (error) {
    console.error(`[Google Calendar] No se pudo crear el evento${error?.statusCode ? ` (HTTP ${error.statusCode})` : ""}.`);
    return { sincronizada: false };
  }
};

const parseFechaHoraLima = (value) => {
  if (typeof value !== "string") return null;
  const match = value.match(fechaHoraLimaPattern);
  if (!match) return null;
  const [, anioTexto, mesTexto, diaTexto, horaTexto, minutoTexto] = match;
  const anio = Number(anioTexto);
  const mes = Number(mesTexto);
  const dia = Number(diaTexto);
  const horaLocal = Number(horaTexto);
  const minuto = Number(minutoTexto);
  const diasDelMes = new Date(Date.UTC(anio, mes, 0)).getUTCDate();
  if (mes < 1 || mes > 12 || dia < 1 || dia > diasDelMes || horaLocal > 23 || minuto > 59) return null;

  return {
    instante: new Date(Date.UTC(anio, mes - 1, dia, horaLocal + 5, minuto)),
    hora: `${horaTexto}:${minutoTexto}`,
  };
};

const validPayload = (data, requireAll = false) =>
  Object.keys(data).length > 0 &&
  (!requireAll || requiredFields.every((field) => data[field] !== undefined && data[field] !== null && data[field] !== ""));

const list = async (_req, res) => {
  try {
    return res.json(
      await prisma.reservacion.findMany({
        where: { estado: { not: "CANCELADA" } },
        include: includeCliente,
        orderBy: [{ fecha: "asc" }, { id: "asc" }],
      }),
    );
  } catch (error) {
    return reportControllerError(res, "obtener las reservaciones", error);
  }
};

export const availability = async (req, res) => {
  res.set("Cache-Control", "no-store, private");
  const desde = parseFechaLima(req.query.desde);
  const hasta = parseFechaLima(req.query.hasta);
  if (!desde || !hasta || hasta <= desde || hasta.getTime() - desde.getTime() > 32 * 24 * 60 * 60 * 1000) {
    return res.status(400).json({ error: "Indica un rango de fechas válido de hasta 32 días." });
  }
  try {
    const intervalos = await consultarIntervalosOcupados(prisma, desde, hasta);
    return res.json({
      verificado: true,
      zonaHoraria: "America/Lima",
      duracionMinutos: duracionReservaMinutos,
      intervalos: intervalos.map(({ inicio, fin }) => ({ inicio: inicio.toISOString(), fin: fin.toISOString() })),
    });
  } catch (error) {
    if (error instanceof GoogleCalendarError) {
      return res.status(error.statusCode).json({ error: error.message });
    }
    console.error("[Google Calendar] No se pudo verificar la disponibilidad.", error);
    return res.status(503).json({ error: "Temporalmente no se puede consultar la disponibilidad. Inténtalo nuevamente más tarde." });
  }
};

const getById = async (req, res) => {
  const id = parseId(req.params.id);
  if (!id) return res.status(400).json({ error: "El id debe ser un entero positivo." });
  try {
    const reservacion = await prisma.reservacion.findUnique({ where: { id }, include: includeCliente });
    if (!reservacion) return res.status(404).json({ error: "Reservación no encontrada." });
    return res.json(reservacion);
  } catch (error) {
    return reportControllerError(res, "obtener la reservación", error);
  }
};

export const createReservationHandler = (database = prisma, hashPassword = (value, rounds) => bcrypt.hash(value, rounds)) => async (req, res) => {
  if (!isObjectBody(req.body)) return res.status(400).json({ error: "El cuerpo debe ser un objeto JSON." });
  const esAdmin = Boolean(req.admin);
  const usarClienteExistente = esAdmin && req.body.clienteId !== undefined && req.body.clienteId !== null;
  const crearOReutilizarCliente = esAdmin && !usarClienteExistente;
  const data = pickDefined(req.body, esAdmin
    ? ["clienteId", "nombre", "email", "telefono", "tipoSesion", "categoriaServicio", "paqueteId", "campaniaId", "fecha", "hora", "fechaHora", "mensaje"]
    : ["nombre", "email", "telefono", "tipoSesion", "categoriaServicio", "paqueteId", "campaniaId", "fecha", "hora", "fechaHora", "mensaje"]);
  if (!data.tipoSesion || (esAdmin && ((!data.clienteId && (!data.nombre || !data.email || !data.telefono)) || !data.fecha || !data.hora)) || (!esAdmin && (!data.nombre || !data.email))) {
    return res.status(400).json({ error: esAdmin ? "Selecciona un cliente o indica nombre, email y teléfono; tipoSesion, fecha y hora son obligatorios." : "nombre, email y tipoSesion son obligatorios." });
  }
  if ((!esAdmin || crearOReutilizarCliente) && (typeof data.nombre !== "string" || !data.nombre.trim())) {
    return res.status(400).json({ error: "nombre debe ser una cadena no vacía." });
  }
  if ((!esAdmin || crearOReutilizarCliente) && (typeof data.email !== "string" || !emailPattern.test(data.email.trim()))) {
    return res.status(400).json({ error: "email debe ser una dirección de correo válida." });
  }
  if (typeof data.tipoSesion !== "string" || !data.tipoSesion.trim()) {
    return res.status(400).json({ error: "tipoSesion debe ser una cadena no vacía." });
  }
  if (data.categoriaServicio !== undefined && !categoriasServicio.has(data.categoriaServicio)) {
    return res.status(400).json({ error: "categoriaServicio no es una categoría válida." });
  }
  const categoriaServicio = data.categoriaServicio || "SESION";
  const fechaHoraSolicitada = categoriaServicio === "MEMBRESIAS" || data.fechaHora === undefined || data.fechaHora === null || data.fechaHora === ""
    ? null
    : parseFechaHoraLima(data.fechaHora);
  if (data.fechaHora !== undefined && data.fechaHora !== null && data.fechaHora !== "" && categoriaServicio !== "MEMBRESIAS" && !fechaHoraSolicitada) {
    return res.status(400).json({ error: "fechaHora debe usar el formato YYYY-MM-DDTHH:mm como hora local de Lima." });
  }
  if (!esAdmin && categoriaServicio !== "MEMBRESIAS" && !fechaHoraSolicitada) {
    return res.status(400).json({ error: "fechaHora es obligatoria para solicitar una reservación." });
  }
  if (fechaHoraSolicitada && fechaHoraSolicitada.instante <= new Date()) {
    return res.status(400).json({ error: "La fecha y hora solicitadas deben ser posteriores al momento actual en Lima." });
  }
  const paqueteId = data.paqueteId === undefined || data.paqueteId === null || data.paqueteId === "" ? null : parseId(data.paqueteId);
  if (data.paqueteId !== undefined && data.paqueteId !== null && data.paqueteId !== "" && !paqueteId) {
    return res.status(400).json({ error: "paqueteId debe ser un entero positivo." });
  }
  const campaniaId = data.campaniaId === undefined || data.campaniaId === null || data.campaniaId === "" ? null : parseId(data.campaniaId);
  if (data.campaniaId !== undefined && data.campaniaId !== null && data.campaniaId !== "" && !campaniaId) {
    return res.status(400).json({ error: "campaniaId debe ser un entero positivo." });
  }
  if (campaniaId && (!paqueteId || categoriaServicio !== "SESION")) {
    return res.status(400).json({ error: "La campaña requiere un paquete y la categoría Sesiones." });
  }
  if (esAdmin && (typeof data.hora !== "string" || !data.hora.trim())) {
    return res.status(400).json({ error: "hora debe ser una hora válida." });
  }
  if ((!esAdmin || crearOReutilizarCliente) && (typeof data.telefono !== "string" || !data.telefono.trim())) {
    return res.status(400).json({ error: "telefono es obligatorio para registrar un cliente nuevo." });
  }
  if (!esAdmin && data.telefono !== undefined && data.telefono !== null && typeof data.telefono !== "string") {
    return res.status(400).json({ error: "telefono debe ser una cadena." });
  }
  if (data.mensaje !== undefined && data.mensaje !== null && typeof data.mensaje !== "string") {
    return res.status(400).json({ error: "mensaje debe ser una cadena." });
  }
  if (data.tipoSesion.trim() === "Cotización personalizada" && !data.mensaje?.trim()) {
    return res.status(400).json({ error: "Describe qué necesita el cliente para la cotización personalizada." });
  }

  const email = usarClienteExistente ? null : data.email.trim().toLowerCase();
  const nombre = usarClienteExistente ? null : data.nombre.trim();
  const telefono = typeof data.telefono === "string" ? data.telefono.trim() : "";
  const tipoSesion = data.tipoSesion.trim();
  const mensaje = typeof data.mensaje === "string" ? data.mensaje.trim() : null;
  let campaniaNombre = null;
  let fecha = null;
  if (data.fecha !== undefined && data.fecha !== null && data.fecha !== "") {
    fecha = new Date(data.fecha);
    if (Number.isNaN(fecha.getTime())) return res.status(400).json({ error: "fecha debe ser una fecha válida." });
  }
  const fechaReserva = fechaHoraSolicitada?.instante || fecha;
  const horaReserva = fechaHoraSolicitada?.hora || data.hora || null;
  let finCampaniaReserva = null;

  try {
    if (paqueteId !== null) {
      const paquete = await database.paquete.findUnique({ where: { id: paqueteId }, select: { id: true } });
      if (!paquete) return res.status(404).json({ error: "El paquete asociado no existe." });
    }
    if (campaniaId !== null) {
      const ahora = new Date();
      const campaign = await database.campania.findFirst({
        where: { id: campaniaId, paqueteId, habilitada: true, inicio: { lte: ahora }, fin: { gt: ahora }, paquete: { activo: true, seccion: { in: ["CAMPANIA", "SESION"] } } },
        select: { id: true, titulo: true, inicio: true, fin: true },
      });
      if (!campaign) return res.status(422).json({ error: "La campaña ya no está vigente o no corresponde al paquete seleccionado." });
      if (fechaHoraSolicitada && (fechaHoraSolicitada.instante < campaign.inicio || fechaHoraSolicitada.instante >= campaign.fin)) {
        return res.status(422).json({ error: "La fecha y hora solicitadas deben estar dentro de la vigencia de la campaña." });
      }
      campaniaNombre = campaign.titulo;
      finCampaniaReserva = campaign.fin;
    }
    if (esAdmin) {
      let cliente;
      if (usarClienteExistente) {
        const clienteId = parseId(data.clienteId);
        if (!clienteId) return res.status(400).json({ error: "clienteId debe ser un entero positivo." });
        cliente = await database.cliente.findUnique({ where: { id: clienteId } });
        if (!cliente) return res.status(404).json({ error: "El cliente seleccionado no existe." });
        const reservacionExistente = await database.reservacion.create({
          data: {
            nombre: cliente.nombre,
            email: cliente.email,
            telefono: cliente.telefono,
            tipoSesion,
            categoriaServicio,
            paqueteId,
            campaniaId,
            campaniaNombre,
            fecha: fechaReserva,
            fechaHora: fechaHoraSolicitada?.instante || null,
            hora: horaReserva,
            mensaje,
            estado: "CONFIRMADA",
            clienteId: cliente.id,
          },
          include: includeCliente,
        });
        await procesarReservaCreada(reservacionExistente);
        return res.status(201).json(reservacionExistente);
      }

      const passwordHash = await hashPassword(randomBytes(32).toString("hex"), 12);
      let reservacionAdmin;
      for (let intento = 0; intento < 2; intento += 1) {
        try {
          reservacionAdmin = await database.$transaction(async (tx) => {
            let clienteNuevo = await tx.cliente.findFirst({
              where: { email: { equals: email, mode: "insensitive" } },
              orderBy: { id: "asc" },
            });
            if (!clienteNuevo) {
              clienteNuevo = await tx.cliente.create({ data: { nombre, email, telefono, passwordHash } });
            }
            return tx.reservacion.create({
              data: {
                nombre: clienteNuevo.nombre,
                email: clienteNuevo.email,
                telefono: clienteNuevo.telefono,
                tipoSesion,
                categoriaServicio,
                paqueteId,
                campaniaId,
                campaniaNombre,
                fecha: fechaReserva,
                fechaHora: fechaHoraSolicitada?.instante || null,
                hora: horaReserva,
                mensaje,
                estado: "CONFIRMADA",
                clienteId: clienteNuevo.id,
              },
              include: includeCliente,
            });
          }, { isolationLevel: "Serializable" });
          break;
        } catch (error) {
          const conflicto = error?.code === "P2002" || error?.code === "P2034";
          if (!conflicto || intento === 1) throw error;
        }
      }
      await procesarReservaCreada(reservacionAdmin);
      return res.status(201).json(reservacionAdmin);
    }

    const passwordHash = await hashPassword(randomBytes(32).toString("hex"), 12);
    let reservacion;
    for (let intento = 0; intento < 2; intento += 1) {
      try {
        reservacion = await database.$transaction(async (tx) => {
          if (categoriaServicio !== "MEMBRESIAS" && fechaHoraSolicitada) {
            await tx.$executeRaw`SELECT pg_advisory_xact_lock(13371337)`;
            const inicioSlot = fechaHoraSolicitada.instante;
            const finSlot = new Date(inicioSlot.getTime() + duracionReservaMinutos * 60_000);
            if (finCampaniaReserva && finSlot > finCampaniaReserva) {
              throw Object.assign(new Error("El horario seleccionado no deja suficiente tiempo antes de que termine la campaña. Elige otro."), { statusCode: 409 });
            }
            const intervalosOcupados = await consultarIntervalosOcupados(tx, inicioSlot, finSlot);
            if (!slotDisponible(inicioSlot, duracionReservaMinutos, intervalosOcupados)) {
              throw Object.assign(new Error("Ese horario acaba de ocuparse. Selecciona otro horario disponible."), { statusCode: 409 });
            }
          }
          let cliente = await tx.cliente.findFirst({
            where: { email: { equals: email, mode: "insensitive" } },
            orderBy: { id: "asc" },
          });
          if (!cliente) {
            cliente = await tx.cliente.create({
              data: { nombre, email, telefono: telefono || null, passwordHash },
            });
          } else {
            const actualizacionCliente = {};
            if (!cliente.nombre?.trim()) actualizacionCliente.nombre = nombre;
            if (!cliente.telefono?.trim() && telefono) actualizacionCliente.telefono = telefono;
            if (Object.keys(actualizacionCliente).length) {
              cliente = await tx.cliente.update({ where: { id: cliente.id }, data: actualizacionCliente });
            }
          }

          const datosReservacion = {
            nombre,
            email,
            telefono: telefono || null,
            tipoSesion,
            categoriaServicio,
            paqueteId,
            campaniaId,
            campaniaNombre,
            fecha: fechaReserva,
            fechaHora: fechaHoraSolicitada?.instante || null,
            hora: horaReserva,
            mensaje,
            estado: "PENDIENTE",
            clienteId: cliente.id,
          };

          return tx.reservacion.create({
            data: datosReservacion,
            include: includeCliente,
          });
        }, { isolationLevel: "Serializable", maxWait: 10_000, timeout: 30_000 });
        break;
      } catch (error) {
        const esConflictoConcurrente = error?.code === "P2002" || error?.code === "P2034";
        if (!esConflictoConcurrente || intento === 1) throw error;
      }
    }
    const sincronizacion = await procesarReservaCreada(reservacion, { exigirGoogle: categoriaServicio !== "MEMBRESIAS" });
    return res.status(201).json({
      ...reservacion,
      ...(categoriaServicio !== "MEMBRESIAS" && !sincronizacion.sincronizada ? { aviso: "Recibimos tu solicitud y está pendiente de sincronización con Google Calendar. Aún no está confirmada." } : {}),
    });
  } catch (error) {
    if (error?.statusCode === 409) return res.status(409).json({ error: error.message });
    if (error instanceof GoogleCalendarError) return res.status(error.statusCode).json({ error: error.message });
    return reportControllerError(res, "crear la reservación", error);
  }
};

const create = createReservationHandler();

const update = async (req, res) => {
  const id = parseId(req.params.id);
  if (!id) return res.status(400).json({ error: "El id debe ser un entero positivo." });
  if (!isObjectBody(req.body)) return res.status(400).json({ error: "El cuerpo debe ser un objeto JSON." });
  const claves = Object.keys(req.body);
  const camposEstado = ["estado"];
  const camposPago = ["estadoPago"];
  const camposEdicion = fields;
  const grupo = claves.some((campo) => camposEstado.includes(campo))
    ? camposEstado
    : claves.some((campo) => camposPago.includes(campo))
      ? camposPago
      : camposEdicion;
  if (claves.some((campo) => !grupo.includes(campo))) {
    return res.status(400).json({ error: "Actualiza un solo grupo de campos por solicitud." });
  }
  const data = pickDefined(req.body, grupo);
  if (!validPayload(data)) return res.status(400).json({ error: "No hay campos válidos para actualizar." });
  if (grupo === camposEstado) {
    if (!new Set(["PENDIENTE", "CONFIRMADA", "RECHAZADA", "CANCELADA", "COMPLETADA"]).has(data.estado)) {
      return res.status(400).json({ error: "estado no es válido." });
    }
    if (data.estado === "CANCELADA") {
      try {
        const result = await prisma.reservacion.updateMany({ where: { id, estado: { not: "CANCELADA" } }, data });
        if (!result.count) {
          const existente = await prisma.reservacion.findUnique({ where: { id }, select: { id: true } });
          return existente
            ? res.status(409).json({ error: "La reservación ya está cancelada." })
            : res.status(404).json({ error: "Reservación no encontrada." });
        }
        return res.json(await prisma.reservacion.findUnique({ where: { id }, include: includeCliente }));
      } catch (error) {
        return reportControllerError(res, "cancelar la reservación", error);
      }
    }
  }
  if (grupo === camposPago && !new Set(["PENDIENTE", "PAGADO"]).has(data.estadoPago)) {
    return res.status(400).json({ error: "estadoPago debe ser PENDIENTE o PAGADO." });
  }
  if (data.tipoSesion !== undefined && (typeof data.tipoSesion !== "string" || !data.tipoSesion.trim())) {
    return res.status(400).json({ error: "tipoSesion debe ser una cadena no vacía." });
  }
  if (data.fecha !== undefined && data.fecha !== null && data.fecha !== "") {
    data.fecha = new Date(data.fecha);
    if (Number.isNaN(data.fecha.getTime())) return res.status(400).json({ error: "fecha debe ser una fecha válida." });
  } else if (data.fecha === "") {
    data.fecha = null;
  }
  if (data.hora !== undefined && data.hora !== null && typeof data.hora !== "string") {
    return res.status(400).json({ error: "hora debe ser una cadena o nula." });
  }
  try {
    const result = await prisma.reservacion.updateMany({ where: { id }, data });
    if (!result.count) return res.status(404).json({ error: "Reservación no encontrada." });
    return res.json(await prisma.reservacion.findUnique({ where: { id }, include: includeCliente }));
  } catch (error) {
    return reportControllerError(res, "actualizar la reservación", error);
  }
};

export const removeReservationAndOrphanClient = async (database, id) => database.$transaction(async (tx) => {
  const reservacion = await tx.reservacion.findUnique({
    where: { id },
    select: { id: true, clienteId: true },
  });
  if (!reservacion) return null;

  await tx.reservacion.delete({ where: { id } });

  let clienteEliminado = false;
  if (reservacion.clienteId !== null) {
    const reservacionesRestantes = await tx.reservacion.count({
      where: { clienteId: reservacion.clienteId },
    });
    if (reservacionesRestantes === 0) {
      const cliente = await tx.cliente.deleteMany({ where: { id: reservacion.clienteId } });
      clienteEliminado = cliente.count > 0;
    }
  }

  return { reservacionId: reservacion.id, clienteId: reservacion.clienteId, clienteEliminado };
}, { isolationLevel: "Serializable" });

const remove = async (req, res) => {
  const id = parseId(req.params.id);
  if (!id) return res.status(400).json({ error: "El id debe ser un entero positivo." });
  try {
    const resultado = await removeReservationAndOrphanClient(prisma, id);
    if (!resultado) return res.status(404).json({ error: "Reservación no encontrada." });
    return res.json(resultado);
  } catch (error) {
    return reportControllerError(res, "eliminar la reservación", error);
  }
};

export default { list, getById, availability, create, update, remove };
