import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { API_BASE_URL, adminHeaders, mensajeError, redirigirSiNoAutorizado, useAdminCollection } from "./useAdminCollection.js";

const categoriasReservaciones = [
  { id: "SESION", nombre: "Sesiones fotográficas" },
  { id: "ALQUILER", nombre: "Alquiler" },
  { id: "TARIFA", nombre: "Tarifas" },
  { id: "MEMBRESIAS", nombre: "Membresías" },
];
const paisesTelefono = [
  { codigo: "CR", prefijo: "+506", bandera: "🇨🇷" }, { codigo: "PE", prefijo: "+51", bandera: "🇵🇪" },
  { codigo: "US", prefijo: "+1", bandera: "🇺🇸" }, { codigo: "MX", prefijo: "+52", bandera: "🇲🇽" },
  { codigo: "CO", prefijo: "+57", bandera: "🇨🇴" }, { codigo: "CL", prefijo: "+56", bandera: "🇨🇱" },
  { codigo: "AR", prefijo: "+54", bandera: "🇦🇷" }, { codigo: "EC", prefijo: "+593", bandera: "🇪🇨" },
  { codigo: "BR", prefijo: "+55", bandera: "🇧🇷" }, { codigo: "ES", prefijo: "+34", bandera: "🇪🇸" },
];
const formularioVacio = { tipoSesion: "", fecha: "", hora: "", mensaje: "", email: "", telefono: "", paisTelefono: "CR" };

const zonaHorariaPeru = "America/Lima";
const fechaPeru = (valor) => new Intl.DateTimeFormat("es-PE", {
  timeZone: zonaHorariaPeru, day: "2-digit", month: "2-digit", year: "numeric",
}).format(new Date(valor));
const horaPeru = (valor) => new Intl.DateTimeFormat("es-PE", {
  timeZone: zonaHorariaPeru, hour: "2-digit", minute: "2-digit", hourCycle: "h23",
}).format(new Date(valor));
const diaPeru = (valor) => new Intl.DateTimeFormat("en-CA", {
  timeZone: zonaHorariaPeru, year: "numeric", month: "2-digit", day: "2-digit",
}).format(new Date(valor));

const horarioCampania = (reserva) => {
  const campania = reserva.campania;
  if (!campania?.inicio || !campania?.fin) return null;
  const inicio = new Date(campania.inicio);
  const fin = new Date(campania.fin);
  if (Number.isNaN(inicio.getTime()) || Number.isNaN(fin.getTime())) return null;
  return {
    mismoDia: diaPeru(inicio) === diaPeru(fin),
    fechaInicio: fechaPeru(inicio),
    fechaFin: fechaPeru(fin),
    horaInicio: horaPeru(inicio),
    horaFin: horaPeru(fin),
  };
};

export default function Reservaciones() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { filas, setFilas, cargando, error, recargar } = useAdminCollection("/api/reservaciones", { refreshIntervalMs: 15000, preserveCategoryDuringAutomaticRefresh: "MEMBRESIAS" });
  const [categoriaActiva, setCategoriaActiva] = useState("SESION");
  const [paquetesCatalogo, setPaquetesCatalogo] = useState([]);
  const [planesCatalogo, setPlanesCatalogo] = useState([]);
  const [errorCatalogo, setErrorCatalogo] = useState("");
  const [busqueda, setBusqueda] = useState("");
  const [clientes, setClientes] = useState([]);
  const [errorClientes, setErrorClientes] = useState("");
  const [busquedaCliente, setBusquedaCliente] = useState("");
  const [clienteSeleccionado, setClienteSeleccionado] = useState(null);
  const [nuevaReservacion, setNuevaReservacion] = useState(formularioVacio);
  const [crearAbierto, setCrearAbierto] = useState(false);
  const [guardandoNueva, setGuardandoNueva] = useState(false);
  const [reservacionEditando, setReservacionEditando] = useState(null);
  const [borrador, setBorrador] = useState({ tipoSesion: "", fecha: "", hora: "" });
  const [guardandoEdicion, setGuardandoEdicion] = useState(false);
  const [errorEdicion, setErrorEdicion] = useState("");
  const [errorOperacion, setErrorOperacion] = useState("");
  const [cotizacionAbierta, setCotizacionAbierta] = useState(null);
  const reservaPorUrl = filas.find((fila) => String(fila.id) === searchParams.get("id"));
  const detalleAbierto = cotizacionAbierta || reservaPorUrl;
  const botonVerRef = useRef(null);
  const modalCotizacionRef = useRef(null);

  const cerrarDetalle = useCallback(() => {
    setCotizacionAbierta(null);
    if (searchParams.has("id")) setSearchParams({});
  }, [searchParams, setSearchParams]);

  useEffect(() => {
    const controller = new AbortController();
    Promise.all([
      fetch(`${API_BASE_URL}/api/admin/paquetes`, { signal: controller.signal, headers: adminHeaders() }),
      fetch(`${API_BASE_URL}/api/admin/planes-membresia`, { signal: controller.signal, headers: adminHeaders() }),
    ])
      .then(async (respuestas) => {
        const cuerpos = await Promise.all(respuestas.map((respuesta) => respuesta.json()));
        respuestas.forEach((respuesta, indice) => {
          redirigirSiNoAutorizado(respuesta, navigate);
          if (!respuesta.ok) throw new Error(cuerpos[indice]?.error || "No se pudo cargar el catálogo de servicios.");
        });
        return cuerpos;
      })
      .then(([paquetes, planes]) => {
        if (!controller.signal.aborted) {
          setPaquetesCatalogo(paquetes);
          setPlanesCatalogo(planes);
        }
      })
      .catch((reason) => { if (!controller.signal.aborted) setErrorCatalogo(mensajeError(reason)); });
    return () => controller.abort();
  }, [navigate]);

  useEffect(() => {
    if (!detalleAbierto) return undefined;
    const overflowAnterior = document.body.style.overflow;
    const cerrarConEscape = (evento) => {
      if (evento.key === "Escape") cerrarDetalle();
    };
    document.body.style.overflow = "hidden";
    document.addEventListener("keydown", cerrarConEscape);
    modalCotizacionRef.current?.focus();
    return () => {
      document.body.style.overflow = overflowAnterior;
      document.removeEventListener("keydown", cerrarConEscape);
      botonVerRef.current?.focus();
    };
  }, [cerrarDetalle, detalleAbierto]);

  useEffect(() => {
    const controller = new AbortController();
    fetch(`${API_BASE_URL}/api/clientes`, { signal: controller.signal, headers: adminHeaders() })
      .then(async (response) => {
        const body = await response.json();
        redirigirSiNoAutorizado(response, navigate);
        if (!response.ok) throw new Error(body.error || "No se pudo cargar la lista de clientes.");
        return body;
      })
      .then((body) => { if (!controller.signal.aborted) setClientes(body); })
      .catch((reason) => { if (!controller.signal.aborted) setErrorClientes(mensajeError(reason)); });
    return () => controller.abort();
  }, [navigate]);

  const filasCategoria = filas.filter((reserva) => reserva.categoriaServicio === categoriaActiva);
  const filasVisibles = filasCategoria.filter((reserva) => String(reserva.cliente?.nombre ?? reserva.nombre ?? "").toLocaleLowerCase().includes(busqueda.trim().toLocaleLowerCase()));
  const clientesVisibles = clientes.filter((cliente) => cliente.nombre.toLocaleLowerCase().includes(busquedaCliente.trim().toLocaleLowerCase()));
  const opcionesCategoria = categoriaActiva === "MEMBRESIAS"
    ? planesCatalogo.filter((plan) => plan.activo && !plan.archivado)
    : paquetesCatalogo.filter((paquete) => paquete.activo && paquete.seccion === categoriaActiva);

  const iniciarEdicion = (reserva) => {
    setReservacionEditando(reserva);
    setErrorEdicion("");
    setBorrador({ tipoSesion: reserva.tipoSesion ?? "", fecha: reserva.fecha ? new Date(reserva.fecha).toISOString().slice(0, 10) : "", hora: reserva.hora ?? "" });
  };

  const guardarEdicion = async (evento) => {
    evento.preventDefault();
    setGuardandoEdicion(true);
    setErrorEdicion("");
    const fechaInicial = reservacionEditando.fecha ? new Date(reservacionEditando.fecha).toISOString().slice(0, 10) : null;
    const payload = Object.fromEntries(Object.entries({ tipoSesion: borrador.tipoSesion, fecha: borrador.fecha || null, hora: borrador.hora || null }).filter(([campo, valor]) => {
      const original = campo === "fecha" ? fechaInicial : reservacionEditando[campo] || null;
      return valor !== original;
    }));
    if (!Object.keys(payload).length) {
      setGuardandoEdicion(false);
      setReservacionEditando(null);
      return;
    }
    try {
      const response = await fetch(`${API_BASE_URL}/api/reservaciones/${reservacionEditando.id}`, { method: "PATCH", headers: adminHeaders(true), body: JSON.stringify(payload) });
      const body = response.status === 204 ? null : await response.json();
      redirigirSiNoAutorizado(response, navigate);
      if (!response.ok) throw new Error(body?.error || "No se pudo guardar la edición.");
      setFilas((actuales) => actuales.map((fila) => fila.id === reservacionEditando.id ? { ...fila, ...body } : fila));
      setReservacionEditando(null);
    } catch (reason) {
      setErrorEdicion(mensajeError(reason));
    } finally {
      setGuardandoEdicion(false);
    }
  };

  const cambiarReservacion = async (id, payload) => {
    setErrorOperacion("");
    try {
      const response = await fetch(`${API_BASE_URL}/api/reservaciones/${id}`, { method: "PATCH", headers: adminHeaders(true), body: JSON.stringify(payload) });
      const body = await response.json();
      redirigirSiNoAutorizado(response, navigate);
      if (!response.ok) throw new Error(body.error || "No se pudo actualizar la reservación.");
      if (payload.estado === "CANCELADA") {
        setFilas((actuales) => actuales.filter((fila) => fila.id !== id));
        setClientes((actuales) => actuales.filter((cliente) => cliente.id !== body.clienteId || (cliente.reservaciones || []).some((reserva) => reserva.id !== id && reserva.estado !== "CANCELADA")));
      } else {
        setFilas((actuales) => actuales.map((fila) => fila.id === body.id ? { ...fila, ...body } : fila));
      }
    } catch (reason) {
      setErrorOperacion(mensajeError(reason));
    }
  };
  const cambiarEstado = (reserva, estado) => {
    if (estado === "CANCELADA" && (reserva.estado === "CANCELADA" || !window.confirm("¿Confirmas cancelar esta reservación? Se conservará en el historial."))) return;
    cambiarReservacion(reserva.id, { estado });
  };

  const eliminarReservacion = async (reserva) => {
    setErrorOperacion("");
    try {
      const response = await fetch(`${API_BASE_URL}/api/reservaciones/${reserva.id}`, { method: "DELETE", headers: adminHeaders() });
      const body = await response.json();
      redirigirSiNoAutorizado(response, navigate);
      if (!response.ok) throw new Error(body.error || "No se pudo eliminar la reservación.");
      setFilas((actuales) => actuales.filter((fila) => fila.id !== reserva.id));
      if (body.clienteId !== null) {
        setClientes((actuales) => body.clienteEliminado
          ? actuales.filter((cliente) => cliente.id !== body.clienteId)
          : actuales.map((cliente) => cliente.id === body.clienteId
            ? { ...cliente, reservaciones: (cliente.reservaciones || []).filter((elemento) => elemento.id !== reserva.id) }
            : cliente));
      }
    } catch (reason) {
      setErrorOperacion(mensajeError(reason));
    }
  };

  const crearReservacion = async (evento) => {
    evento.preventDefault();
    if ((!clienteSeleccionado && !busquedaCliente.trim()) || guardandoNueva) return;
    setGuardandoNueva(true);
    setErrorOperacion("");
    try {
      const response = await fetch(`${API_BASE_URL}/api/reservaciones`, {
        method: "POST", headers: adminHeaders(true),
        body: JSON.stringify({
          ...(clienteSeleccionado ? { clienteId: clienteSeleccionado.id } : {
            nombre: busquedaCliente.trim(), email: nuevaReservacion.email.trim(),
            telefono: `${paisesTelefono.find((pais) => pais.codigo === nuevaReservacion.paisTelefono)?.prefijo || "+506"} ${nuevaReservacion.telefono.trim()}`,
          }),
          tipoSesion: nuevaReservacion.tipoSesion, categoriaServicio: categoriaActiva, fecha: nuevaReservacion.fecha, hora: nuevaReservacion.hora, mensaje: nuevaReservacion.mensaje,
        }),
      });
      const body = await response.json();
      redirigirSiNoAutorizado(response, navigate);
      if (!response.ok) throw new Error(body.error || "No se pudo crear la reservación.");
      setFilas((actuales) => [...actuales, body].sort((a, b) => new Date(a.fecha) - new Date(b.fecha)));
      if (body.cliente) setClientes((actuales) => [body.cliente, ...actuales.filter((cliente) => cliente.id !== body.cliente.id)]);
      setCrearAbierto(false);
      setClienteSeleccionado(null);
      setBusquedaCliente("");
      setNuevaReservacion(formularioVacio);
    } catch (reason) {
      setErrorOperacion(mensajeError(reason));
    } finally {
      setGuardandoNueva(false);
    }
  };

  return (
    <main className="pagina-tabla-admin pagina-reservaciones mx-auto min-h-screen max-md:flex max-md:h-[calc(100dvh-56px-env(safe-area-inset-top)-env(safe-area-inset-bottom))] max-md:min-h-0 max-md:overflow-x-clip max-md:overflow-y-hidden max-md:flex-col w-full max-w-350 px-5 py-8 sm:px-7 md:px-10 md:py-10 xl:px-12">
      <div className="mb-7 flex flex-wrap items-end justify-between gap-4"><div><p className="mb-2 text-[10px] font-semibold! tracking-[.2em] text-neutral-500 uppercase sm:text-xs">Administración</p><h1 className="m-0 font-[Georgia] text-3xl font-normal! text-neutral-900 sm:text-4xl">Reservaciones</h1><p className="mb-0 mt-2 text-xs text-neutral-500 sm:text-sm">Consulta los registros de Studio13.</p></div><div className="flex gap-3"><button className="border border-[#a51c1c] bg-[#a51c1c] px-4 py-2.5 text-xs font-semibold! text-white transition-colors hover:bg-black sm:text-sm" type="button" onClick={() => { setErrorOperacion(""); setCrearAbierto(true); }}>Nueva reservación</button><button className="border border-neutral-300 bg-white px-4 py-2.5 text-xs font-semibold! text-neutral-800 transition-colors hover:border-[#b51f2a] hover:text-[#a51c1c] sm:text-sm" type="button" onClick={recargar}>Actualizar</button></div></div>
      {errorOperacion && <p className="mb-4 text-sm text-[#a51c1c]" role="alert">{errorOperacion}</p>}{errorCatalogo && <p className="mb-4 text-sm text-[#a51c1c]" role="alert">No se pudo cargar el catálogo de servicios: {errorCatalogo}</p>}{errorClientes && <p className="mb-4 text-sm text-[#a51c1c]" role="alert">No se pudieron cargar clientes para crear una reservación: {errorClientes}</p>}
      <div className="flex flex-col md:contents"><div className="order-2 mb-4 w-full min-w-0 max-w-lg md:order-0"><label className="mb-2 block text-xs font-semibold! text-neutral-700" htmlFor="buscar-reservaciones">Buscar reservaciones por nombre del cliente</label><input id="buscar-reservaciones" type="search" value={busqueda} onChange={(evento) => setBusqueda(evento.target.value)} placeholder="Escribe un nombre..." className="w-full border border-neutral-300 bg-white px-4 py-3 text-sm text-neutral-900 outline-none transition focus:border-[#a51c1c] focus:ring-2 focus:ring-[#a51c1c]/15" /></div>
      <nav className="order-1 mb-5 flex flex-nowrap overflow-x-auto overflow-y-hidden border-b border-neutral-200 md:order-0 md:flex-wrap md:overflow-visible max-md:scrollbar-none max-md:[&::-webkit-scrollbar]:hidden" aria-label="Categorías de reservaciones">{categoriasReservaciones.map((categoria) => <button key={categoria.id} type="button" onClick={() => { setCategoriaActiva(categoria.id); setBusqueda(""); }} className={`max-md:shrink-0 max-md:whitespace-nowrap border-0 border-b-2 bg-transparent px-4 py-3 text-xs font-semibold! sm:text-sm ${categoriaActiva === categoria.id ? "border-[#a51c1c] text-[#a51c1c]" : "border-transparent text-neutral-500 hover:text-neutral-900"}`}>{categoria.nombre}</button>)}</nav></div>
      <p className="mb-4 flex items-center justify-between gap-3 text-xs font-semibold! tracking-[.12em] text-neutral-500 uppercase md:block">{categoriasReservaciones.find((categoria) => categoria.id === categoriaActiva)?.nombre}<span className="whitespace-nowrap font-normal! tracking-normal normal-case md:hidden">{filasVisibles.length}</span></p><div className="max-md:flex-1 max-md:min-h-0 max-md:overflow-x-auto max-md:overflow-y-auto max-md:overscroll-contain overflow-hidden border border-neutral-200 bg-white">{error ? <div className="flex flex-wrap items-center justify-between gap-4 p-5 text-sm text-[#a51c1c]" role="alert"><span>{error}</span><button className="underline" type="button" onClick={recargar}>Reintentar</button></div> : <div className="overflow-x-auto"><table className="tabla-admin-compacta max-md:w-full! max-md:min-w-0! w-full min-w-155 border-collapse text-left text-sm"><thead className="bg-[#111] text-white"><tr>{["Cliente", "Sesión", "Fecha", "Hora", "Estado", "Pago", "Acciones"].map((titulo) => <th className="px-5 py-4 text-xs font-semibold! tracking-wide" key={titulo}>{titulo}</th>)}</tr></thead><tbody>
        {cargando ? <tr><td className="px-5 py-8 text-neutral-500" colSpan={7}>Cargando registros…</td></tr> : filasVisibles.length ? filasVisibles.map((reserva) => { const estado = { PENDIENTE: "Pendiente", CONFIRMADA: "Confirmada", CANCELADA: "Cancelada", COMPLETADA: "Completada", RECHAZADA: "Rechazada" }[reserva.estado] || reserva.estado; const tono = reserva.estado === "CONFIRMADA" || reserva.estado === "COMPLETADA" ? "border-green-200 bg-green-50 text-green-800" : reserva.estado === "CANCELADA" || reserva.estado === "RECHAZADA" ? "border-neutral-300 bg-neutral-100 text-neutral-600" : "border-[#e3b8bb] bg-red-50 text-[#a51c1c]"; const pagado = reserva.estadoPago === "PAGADO"; const campania = horarioCampania(reserva); return <tr className="max-md:grid-cols-2! min-w-0 border-t border-neutral-200 even:bg-[#faf9f8]" key={reserva.id}>
          <td className="max-md:col-span-2! max-md:grid-cols-1! max-md:min-w-0 max-md:whitespace-normal! max-md:wrap-break-word px-5 py-4 text-neutral-700">{reserva.cliente?.nombre || reserva.nombre || "—"}</td><td className="max-md:col-span-2! max-md:grid-cols-1! max-md:min-w-0 max-md:whitespace-normal! max-md:wrap-break-word px-5 py-4 text-neutral-700"><div>{reserva.tipoSesion || null}</div>{(reserva.campania || reserva.paquete) && <div className="max-md:grid! md:hidden mb-0 mt-1 min-w-0 gap-2 text-xs text-neutral-500 wrap-break-word">{(reserva.campania || reserva.campaniaNombre) && <span className="block min-w-0"><span className="block">Campanña:</span>{reserva.campania?.titulo || reserva.campaniaNombre}</span>}{reserva.paquete && <span className="block min-w-0">· <span className="block">Paquete:</span>{reserva.paquete.nombre}</span>}</div>}</td><td className="max-md:col-span-1! max-md:grid-cols-1! max-md:min-w-0 max-md:whitespace-normal! max-md:wrap-break-word md:whitespace-nowrap px-5 py-4 text-neutral-700">{reserva.fechaHora ? fechaPeru(reserva.fechaHora) : campania ? (campania.mismoDia ? <span>{campania.fechaInicio}</span> : <div className="grid gap-0.5"><span><span className="text-[10px] uppercase text-neutral-500">Inicio </span>{campania.fechaInicio}</span><span><span className="text-[10px] uppercase text-neutral-500">Fin </span>{campania.fechaFin}</span></div>) : reserva.fecha ? fechaPeru(reserva.fecha) : "—"}</td><td className="max-md:col-span-1! max-md:grid-cols-1! max-md:min-w-0 max-md:whitespace-normal! max-md:wrap-break-word px-5 py-4 text-neutral-700">{reserva.fechaHora ? horaPeru(reserva.fechaHora) : campania ? <div className="grid gap-0.5">{campania.mismoDia ? <span>{campania.horaInicio} – {campania.horaFin}</span> : <><span><span className="text-[10px] uppercase text-neutral-500">Inicio </span>{campania.horaInicio}</span><span><span className="text-[10px] uppercase text-neutral-500">Fin </span>{campania.horaFin}</span></>}<span className="text-[10px] font-semibold! uppercase tracking-wide text-neutral-500">Horario de campaña</span></div> : reserva.hora || "—"}</td>
          <td className="max-md:col-span-2! max-md:grid-cols-1! max-md:min-w-0 max-md:whitespace-normal! max-md:wrap-break-word md:whitespace-nowrap px-5 py-4"><div className="grid justify-items-start gap-2"><span className={`border px-2.5 py-1 text-[10px] font-semibold! uppercase ${tono}`}>{estado}</span>{reserva.estado !== "CANCELADA" && <select aria-label={`Cambiar estado de reservación de ${reserva.cliente?.nombre || "cliente"}`} value={reserva.estado} onChange={(evento) => cambiarEstado(reserva, evento.target.value)} className="max-md:w-full! max-md:max-w-full! border border-neutral-300 bg-white px-2 py-1 text-xs"><option value="PENDIENTE">Pendiente</option><option value="CONFIRMADA">Confirmada</option><option value="RECHAZADA">Rechazada</option><option value="COMPLETADA">Completada</option><option value="CANCELADA">Cancelada</option></select>}</div></td>
          <td className="max-md:col-span-2! max-md:grid-cols-1! max-md:min-w-0 max-md:whitespace-normal! max-md:wrap-break-word md:whitespace-nowrap px-5 py-4"><span className={`border px-2.5 py-1 text-[10px] font-semibold! uppercase ${pagado ? "border-green-200 bg-green-50 text-green-800" : "border-[#e3b8bb] bg-red-50 text-[#a51c1c]"}`}>{pagado ? "Pagado" : "Pendiente de pago"}</span></td><td className="max-md:col-span-2! max-md:grid-cols-1! max-md:min-w-0 max-md:whitespace-normal! max-md:wrap-break-word md:whitespace-nowrap px-5 py-4"><div className="max-md:flex-wrap! flex gap-2">{(reserva.tipoSesion === "Cotización personalizada" || Boolean(reserva.email) || Boolean(reserva.telefono) || Boolean(reserva.mensaje)) && <button className="border border-neutral-800 px-3 py-2 text-xs font-semibold! text-neutral-900 transition-colors hover:bg-neutral-900 hover:text-white" type="button" onClick={(evento) => { evento.stopPropagation(); botonVerRef.current = evento.currentTarget; setCotizacionAbierta(reserva); }}>Ver</button>}<button className="border border-[#a51c1c] px-3 py-2 text-xs font-semibold! text-[#a51c1c] transition-colors hover:bg-[#a51c1c] hover:text-white" type="button" onClick={() => iniciarEdicion(reserva)}>Editar</button><button className="border border-neutral-400 px-3 py-2 text-xs font-semibold! text-neutral-700 disabled:cursor-not-allowed disabled:opacity-45" type="button" disabled={reserva.estado === "CANCELADA"} onClick={() => cambiarEstado(reserva, "CANCELADA")}>{reserva.estado === "CANCELADA" ? "Cancelada" : "Cancelar"}</button><button className="border border-neutral-400 px-3 py-2 text-xs font-semibold! text-neutral-700 hover:border-[#a51c1c] hover:text-[#a51c1c]" type="button" onClick={() => { if (window.confirm("¿Eliminar esta reservación permanentemente?")) eliminarReservacion(reserva); }}>Eliminar</button></div></td>
        </tr>; }) : <tr><td className="px-5 py-8 max-md:text-center text-neutral-500" colSpan={7}>{busqueda.trim() ? "No hay reservaciones que coincidan con esa búsqueda." : "Todavía no hay reservaciones para mostrar."}</td></tr>}
      </tbody></table></div>}</div>
      {!cargando && !error && <p className="mt-3 text-xs text-neutral-500">{filasVisibles.length} {filasVisibles.length === 1 ? "reservación" : "reservaciones"}</p>}

      {crearAbierto && <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/55 p-4" onMouseDown={(evento) => { if (evento.target === evento.currentTarget && !guardandoNueva) setCrearAbierto(false); }}><section role="dialog" aria-modal="true" aria-labelledby="crear-reservacion-titulo" className="my-auto max-h-[92dvh] w-full max-w-lg overflow-y-auto border border-neutral-200 bg-white p-6 shadow-2xl sm:p-8"><p className="mb-2 text-[10px] font-semibold! tracking-[.2em] text-[#a51c1c] uppercase">Reservaciones</p><h2 id="crear-reservacion-titulo" className="mb-6 text-2xl text-neutral-900">Nueva reservación</h2><form className="grid gap-5" onSubmit={crearReservacion}>
        <label className="grid gap-2 text-xs font-semibold! text-neutral-700">Nombre del cliente<input required value={busquedaCliente} onChange={(evento) => { setBusquedaCliente(evento.target.value); setClienteSeleccionado(null); }} placeholder="Escribe el nombre para buscar o registrar" className="w-full border border-neutral-300 bg-white px-3 py-3 text-sm font-normal! text-neutral-900 outline-none focus:border-[#a51c1c]" /></label>
        {clienteSeleccionado ? <div className="grid gap-2 border border-neutral-200 bg-neutral-50 p-4 text-sm text-neutral-700"><p className="m-0 font-semibold!">Cliente seleccionado: {clienteSeleccionado.nombre}</p><p className="m-0">{clienteSeleccionado.email}</p><p className="m-0">{clienteSeleccionado.telefono || "Sin teléfono registrado"}</p><button type="button" onClick={() => setClienteSeleccionado(null)} className="mt-1 w-fit border-0 bg-transparent p-0 text-xs font-semibold! text-[#a51c1c] underline">Cambiar cliente</button></div> : <>
          {busquedaCliente.trim() && clientesVisibles.length > 0 && <div className="grid max-h-48 gap-2 overflow-y-auto border border-neutral-200 p-2" aria-label="Coincidencias de clientes">{clientesVisibles.map((cliente) => <button key={cliente.id} type="button" onClick={() => { setClienteSeleccionado(cliente); setBusquedaCliente(cliente.nombre); setNuevaReservacion((actual) => ({ ...actual, email: "", telefono: "" })); }} className="grid gap-1 border border-neutral-200 bg-white px-3 py-2 text-left text-xs text-neutral-700 transition-colors hover:border-[#a51c1c]"><span className="font-semibold!">{cliente.nombre}</span><span>{cliente.email} · {cliente.telefono || "Sin teléfono"}</span></button>)}</div>}
          {(!busquedaCliente.trim() || clientesVisibles.length === 0) && <><p className="m-0 text-xs text-neutral-500">{busquedaCliente.trim() ? "No encontramos un cliente con ese nombre. Completa sus datos para registrarlo." : "Busca un cliente existente o completa sus datos para registrarlo."}</p><label className="grid gap-2 text-xs font-semibold! text-neutral-700">Correo electrónico<input required type="email" value={nuevaReservacion.email} onChange={(evento) => setNuevaReservacion((actual) => ({ ...actual, email: evento.target.value }))} className="w-full border border-neutral-300 bg-white px-3 py-3 text-sm font-normal! text-neutral-900 outline-none focus:border-[#a51c1c]" /></label><label className="grid gap-2 text-xs font-semibold! text-neutral-700">Teléfono<div className="flex overflow-hidden border border-neutral-300 bg-white focus-within:border-[#a51c1c]"><select aria-label="País del teléfono" value={nuevaReservacion.paisTelefono} onChange={(evento) => setNuevaReservacion((actual) => ({ ...actual, paisTelefono: evento.target.value }))} className="max-w-40 border-0 border-r border-neutral-300 bg-neutral-50 px-2 py-3 text-sm text-neutral-800 outline-none">{paisesTelefono.map((pais) => <option key={pais.codigo} value={pais.codigo}>{pais.bandera} {pais.prefijo}</option>)}</select><input required type="tel" value={nuevaReservacion.telefono} onChange={(evento) => setNuevaReservacion((actual) => ({ ...actual, telefono: evento.target.value.replace(/[^\d\s()-]/g, "") }))} placeholder="8886-2187" className="min-w-0 flex-1 border-0 px-3 py-3 text-sm text-neutral-900 outline-none" /></div><span className="text-xs font-normal! text-neutral-500">Se guardará con el prefijo {paisesTelefono.find((pais) => pais.codigo === nuevaReservacion.paisTelefono)?.prefijo}.</span></label></>}
        </>}
        <label className="grid gap-2 text-xs font-semibold! text-neutral-700">Sesión<select required value={nuevaReservacion.tipoSesion} onChange={(evento) => setNuevaReservacion((actual) => ({ ...actual, tipoSesion: evento.target.value }))} className="w-full border border-neutral-300 bg-white px-3 py-3 text-sm font-normal! text-neutral-900"><option value="" disabled>Seleccionar sesión…</option>{opcionesCategoria.map((opcion) => <option key={opcion.id} value={opcion.nombre}>{opcion.nombre}</option>)}{categoriaActiva === "SESION" && <option value="Cotización personalizada">Cotización personalizada — Precio por definir</option>}</select></label>
        <div className="grid gap-4 sm:grid-cols-2"><label className="grid gap-2 text-xs font-semibold! text-neutral-700">Fecha<input required type="date" value={nuevaReservacion.fecha} onChange={(evento) => setNuevaReservacion((actual) => ({ ...actual, fecha: evento.target.value }))} className="w-full border border-neutral-300 bg-white px-3 py-3 text-sm font-normal! text-neutral-900" /></label><label className="grid gap-2 text-xs font-semibold! text-neutral-700">Hora<input required type="time" value={nuevaReservacion.hora} onChange={(evento) => setNuevaReservacion((actual) => ({ ...actual, hora: evento.target.value }))} className="w-full border border-neutral-300 bg-white px-3 py-3 text-sm font-normal! text-neutral-900" /></label></div>
        {nuevaReservacion.tipoSesion === "Cotizaci\u00f3n personalizada" && <label className="grid gap-2 text-xs font-semibold! text-neutral-700">Descripción de la cotización (precio por definir)<textarea required rows={4} value={nuevaReservacion.mensaje} onChange={(evento) => setNuevaReservacion((actual) => ({ ...actual, mensaje: evento.target.value }))} className="w-full border border-neutral-300 bg-white px-3 py-3 text-sm font-normal! text-neutral-900" /></label>}
        <p className="m-0 text-xs text-neutral-500">Se registrará como Confirmada. El estado del pago se administra desde Clientes.</p>{errorOperacion && <p className="m-0 text-sm text-[#a51c1c]" role="alert">{errorOperacion}</p>}<div className="flex justify-end gap-3"><button type="button" disabled={guardandoNueva} onClick={() => setCrearAbierto(false)} className="border border-neutral-300 px-4 py-2.5 text-xs font-semibold! text-neutral-700">Cancelar</button><button type="submit" disabled={guardandoNueva || (!clienteSeleccionado && (!busquedaCliente.trim() || clientesVisibles.length > 0))} className="border border-[#a51c1c] bg-[#a51c1c] px-4 py-2.5 text-xs font-semibold! text-white disabled:opacity-60">{guardandoNueva ? "Guardando…" : "Crear reservación"}</button></div>
      </form></section></div>}

      {reservacionEditando && <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/55 p-4" onMouseDown={(evento) => { if (evento.target === evento.currentTarget && !guardandoEdicion) setReservacionEditando(null); }}><section role="dialog" aria-modal="true" aria-labelledby="editar-reservacion-titulo" className="my-auto max-h-[92dvh] w-full max-w-lg overflow-y-auto border border-neutral-200 bg-white p-6 shadow-2xl sm:p-8"><p className="mb-2 text-[10px] font-semibold! tracking-[.2em] text-[#a51c1c] uppercase">Reservaciones</p><h2 id="editar-reservacion-titulo" className="mb-6 text-2xl text-neutral-900">Editar reservación</h2><form className="grid gap-5" onSubmit={guardarEdicion}>
        <div className="grid gap-2 text-xs font-semibold! text-neutral-700">Cliente<p className="m-0 border border-neutral-200 bg-neutral-50 px-3 py-3 text-sm font-normal! text-neutral-600">{reservacionEditando.cliente?.nombre || "Cliente no disponible"}</p></div>
        <label className="grid gap-2 text-xs font-semibold! text-neutral-700">Sesión<select required value={borrador.tipoSesion} onChange={(evento) => setBorrador((actual) => ({ ...actual, tipoSesion: evento.target.value }))} className="w-full border border-neutral-300 bg-white px-3 py-3 text-sm font-normal! text-neutral-900 outline-none focus:border-[#a51c1c] focus:ring-2 focus:ring-[#a51c1c]/15"><option value="" disabled>Seleccionar sesión…</option>{opcionesCategoria.map((opcion) => <option key={opcion.id} value={opcion.nombre}>{opcion.nombre}</option>)}{categoriaActiva === "SESION" && <option value="Cotización personalizada">Cotización personalizada — Precio por definir</option>}</select></label>
        <label className="grid gap-2 text-xs font-semibold! text-neutral-700">Fecha<input type="date" value={borrador.fecha} onChange={(evento) => setBorrador((actual) => ({ ...actual, fecha: evento.target.value }))} className="w-full border border-neutral-300 bg-white px-3 py-3 text-sm font-normal! text-neutral-900 outline-none focus:border-[#a51c1c] focus:ring-2 focus:ring-[#a51c1c]/15" /></label><label className="grid gap-2 text-xs font-semibold! text-neutral-700">Hora<input type="time" value={borrador.hora} onChange={(evento) => setBorrador((actual) => ({ ...actual, hora: evento.target.value }))} className="w-full border border-neutral-300 bg-white px-3 py-3 text-sm font-normal! text-neutral-900 outline-none focus:border-[#a51c1c] focus:ring-2 focus:ring-[#a51c1c]/15" /></label>
        {errorEdicion && <p className="m-0 text-sm text-[#a51c1c]" role="alert">{errorEdicion}</p>}<div className="mt-1 flex flex-wrap justify-end gap-3"><button className="border border-neutral-300 bg-white px-4 py-2.5 text-xs font-semibold! text-neutral-700" type="button" disabled={guardandoEdicion} onClick={() => setReservacionEditando(null)}>Cancelar</button><button className="border border-[#a51c1c] bg-[#a51c1c] px-4 py-2.5 text-xs font-semibold! text-white disabled:opacity-60" type="submit" disabled={guardandoEdicion}>{guardandoEdicion ? "Guardando…" : "Guardar cambios"}</button></div>
      </form></section></div>}
      {detalleAbierto && <div className="quote-detail-overlay" onMouseDown={(evento) => { if (evento.target === evento.currentTarget) cerrarDetalle(); }}><section ref={modalCotizacionRef} role="dialog" aria-modal="true" aria-labelledby="detalle-cotizacion-titulo" tabIndex={-1} className="quote-detail-panel"><header className="quote-detail-header"><h2 id="detalle-cotizacion-titulo">{detalleAbierto.tipoSesion === "Cotización personalizada" ? "Detalle de la cotización" : "Detalle de la reservación"}</h2><button type="button" aria-label="Cerrar detalle de la cotización" onClick={() => cerrarDetalle()}>×</button></header><div className="quote-detail-content"><section className="quote-detail-section"><h3>Datos del cliente</h3><dl><div><dt>Nombre</dt><dd>{detalleAbierto.cliente?.nombre || detalleAbierto.nombre || "—"}</dd></div><div><dt>Correo</dt><dd>{detalleAbierto.cliente?.email || detalleAbierto.email || "—"}</dd></div><div><dt>Teléfono</dt><dd>{detalleAbierto.cliente?.telefono || detalleAbierto.telefono || "—"}</dd></div></dl></section><section className="quote-detail-section"><h3>Datos de la reserva</h3><dl><div><dt>Categoría</dt><dd>{categoriasReservaciones.find((categoria) => categoria.id === detalleAbierto.categoriaServicio)?.nombre || "—"}</dd></div><div><dt>Tipo de sesión</dt><dd>{detalleAbierto.tipoSesion || "—"}</dd></div><div><dt>Fecha</dt><dd>{detalleAbierto.fechaHora ? fechaPeru(detalleAbierto.fechaHora) : detalleAbierto.fecha ? fechaPeru(detalleAbierto.fecha) : "\u2014"}</dd></div><div><dt>Hora</dt><dd>{detalleAbierto.fechaHora ? horaPeru(detalleAbierto.fechaHora) : detalleAbierto.hora || "\u2014"}</dd></div><div><dt>Campaña</dt><dd>{detalleAbierto.campania?.titulo || detalleAbierto.campaniaNombre || "\u2014"}</dd></div><div><dt>Paquete</dt><dd>{detalleAbierto.paquete?.nombre || "\u2014"}</dd></div><div><dt>Estado</dt><dd><span className={`quote-detail-badge ${detalleAbierto.estado === "CONFIRMADA" || detalleAbierto.estado === "COMPLETADA" ? "quote-detail-badge-success" : detalleAbierto.estado === "CANCELADA" || detalleAbierto.estado === "RECHAZADA" ? "quote-detail-badge-neutral" : "quote-detail-badge-pending"}`}>{({ PENDIENTE: "Pendiente", CONFIRMADA: "Confirmada", CANCELADA: "Cancelada", COMPLETADA: "Completada", RECHAZADA: "Rechazada" })[detalleAbierto.estado] || detalleAbierto.estado || "—"}</span></dd></div><div><dt>Estado de pago</dt><dd><span className={`quote-detail-badge ${detalleAbierto.estadoPago === "PAGADO" ? "quote-detail-badge-success" : "quote-detail-badge-pending"}`}>{detalleAbierto.estadoPago === "PAGADO" ? "Pagado" : "Pendiente de pago"}</span></dd></div></dl></section><section className="quote-detail-section"><h3>Solicitud del cliente</h3><div className="quote-detail-message">{detalleAbierto.mensaje?.trim() || "No hay un mensaje guardado en esta reservación."}</div></section></div><footer className="quote-detail-footer"><button type="button" onClick={() => cerrarDetalle()}>Cerrar</button></footer></section></div>}
    </main>
  );
}
