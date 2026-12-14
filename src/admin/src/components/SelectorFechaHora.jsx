import { useEffect, useRef, useState } from "react";
import { API_BASE_URL } from "../pages/useAdminCollection.js";

const ZONA_HORARIA = "America/Lima";
const NOMBRES_MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const DIAS = ["L", "M", "M", "J", "V", "S", "D"];
const PASO_MINUTOS = 5;

function fechaLima() {
  const partes = new Intl.DateTimeFormat("en-CA", { timeZone: ZONA_HORARIA, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date());
  const valor = (tipo) => partes.find((parte) => parte.type === tipo)?.value;
  return `${valor("year")}-${valor("month")}-${valor("day")}`;
}

function fechaTexto(fecha) {
  if (!fecha) return "";
  const [anio, mes, dia] = fecha.split("-");
  return `${dia}/${mes}/${anio}`;
}

function partesLima(instante) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: ZONA_HORARIA, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(instante).reduce((resultado, parte) => ({ ...resultado, [parte.type]: parte.value }), {});
}

function fechaHoraLimaAInstante(fecha, hora, minuto) {
  const [anio, mes, dia] = fecha.split("-").map(Number);
  const objetivoUtc = Date.UTC(anio, mes - 1, dia, Number(hora), Number(minuto));
  let instante = objetivoUtc;
  for (let intento = 0; intento < 2; intento += 1) {
    const partes = partesLima(new Date(instante));
    instante += objetivoUtc - Date.UTC(Number(partes.year), Number(partes.month) - 1, Number(partes.day), Number(partes.hour), Number(partes.minute));
  }
  return instante;
}

function fechaEnLima(instante) {
  const partes = partesLima(instante);
  return `${partes.year}-${partes.month}-${partes.day}`;
}

function horaEnLima(instante) {
  const partes = partesLima(instante);
  return `${partes.hour}:${partes.minute}`;
}

function inicioDelDiaLima(fecha) {
  return fechaHoraLimaAInstante(fecha, 0, 0);
}

function horaDisponible(fecha, hora, disponibilidad, minDate, maxDate) {
  if (!disponibilidad.verificado || disponibilidad.error || !disponibilidad.intervalos) return false;
  const [hora24, minuto] = hora.split(":").map(Number);
  if (!Number.isInteger(hora24) || !Number.isInteger(minuto)) return false;
  const inicio = fechaHoraLimaAInstante(fecha, hora24, minuto);
  const fin = inicio + disponibilidad.duracionMinutos * 60_000;
  if (inicio <= Date.now() || (minDate && inicio < Date.parse(minDate)) || (maxDate && fin > Date.parse(maxDate))) return false;
  return !disponibilidad.intervalos.some((intervalo) => inicio < Date.parse(intervalo.fin) && fin > Date.parse(intervalo.inicio));
}

function diaTieneDisponibilidad(fecha, disponibilidad, minDate, maxDate) {
  if (!disponibilidad.verificado || disponibilidad.error) return false;
  const inicioDia = inicioDelDiaLima(fecha);
  const finDia = inicioDia + 24 * 60 * 60_000;
  let cursor = Math.max(inicioDia, Date.now(), minDate ? Date.parse(minDate) : inicioDia);
  const finPermitido = Math.min(finDia, maxDate ? Date.parse(maxDate) : finDia);
  const duracion = disponibilidad.duracionMinutos * 60_000;
  if (finPermitido - cursor < duracion) return false;
  for (const intervalo of disponibilidad.intervalos) {
    const inicioOcupado = Date.parse(intervalo.inicio);
    const finOcupado = Date.parse(intervalo.fin);
    if (finOcupado <= cursor || inicioOcupado >= finPermitido) continue;
    if (inicioOcupado - cursor >= duracion) return true;
    cursor = Math.max(cursor, finOcupado);
    if (finPermitido - cursor < duracion) return false;
  }
  return finPermitido - cursor >= duracion;
}

function primeraHoraDisponible(fecha, disponibilidad, minDate, maxDate) {
  if (!disponibilidad.verificado || disponibilidad.error) return "";
  const inicioDia = inicioDelDiaLima(fecha);
  const finDia = Math.min(inicioDia + 24 * 60 * 60_000, maxDate ? Date.parse(maxDate) : Infinity);
  const inicioJornada = inicioDia + 8 * 60 * 60_000;
  const duracion = disponibilidad.duracionMinutos * 60_000;
  const paso = PASO_MINUTOS * 60_000;
  let cursor = Math.max(inicioDia, inicioJornada, Date.now(), minDate ? Date.parse(minDate) : inicioDia);
  cursor = Math.ceil(cursor / paso) * paso;
  if (finDia - cursor < duracion) return "";
  for (const intervalo of [...disponibilidad.intervalos].sort((a, b) => Date.parse(a.inicio) - Date.parse(b.inicio))) {
    const inicioOcupado = Date.parse(intervalo.inicio);
    const finOcupado = Date.parse(intervalo.fin);
    if (finOcupado <= cursor || inicioOcupado >= finDia) continue;
    if (inicioOcupado - cursor >= duracion) return horaEnLima(cursor);
    cursor = Math.ceil(Math.max(cursor, finOcupado) / paso) * paso;
    if (finDia - cursor < duracion) return "";
  }
  return finDia - cursor >= duracion ? horaEnLima(cursor) : "";
}

export default function SelectorFechaHora({
  fecha = "",
  hora = "",
  onChange,
  verificarDisponibilidad = true,
  intervaloActual = null,
  minDate,
  maxDate,
  id = "fecha-hora-reservacion",
}) {
  const [abierto, setAbierto] = useState(false);
  const [disponibilidad, setDisponibilidad] = useState({ cargando: false, verificado: false, error: "", intervalos: [], duracionMinutos: 0 });
  const [aviso, setAviso] = useState("");
  const [mesVisible, setMesVisible] = useState(() => {
    const base = fecha || fechaLima();
    const [anio, mes] = base.split("-").map(Number);
    return new Date(anio, mes - 1, 1);
  });
  const contenedorRef = useRef(null);
  const botonRef = useRef(null);
  const panelRef = useRef(null);
  const [posicion, setPosicion] = useState(null);

  useEffect(() => {
    const cerrarFuera = (evento) => { if (!contenedorRef.current?.contains(evento.target) && !panelRef.current?.contains(evento.target)) setAbierto(false); };
    document.addEventListener("pointerdown", cerrarFuera);
    return () => document.removeEventListener("pointerdown", cerrarFuera);
  }, []);

  useEffect(() => {
    if (!abierto) return undefined;
    const posicionar = () => {
      const rect = botonRef.current?.getBoundingClientRect();
      if (!rect) return;
      const ancho = Math.min(340, window.innerWidth - 24);
      const alto = panelRef.current?.getBoundingClientRect().height || 0;
      const izquierda = Math.max(12, Math.min(rect.left, window.innerWidth - ancho - 12));
      let arriba = rect.bottom + 8;
      if (arriba + alto > window.innerHeight - 12 && rect.top - alto - 8 >= 12) arriba = rect.top - alto - 8;
      arriba = Math.max(12, Math.min(arriba, window.innerHeight - alto - 12));
      setPosicion({ izquierda, arriba, ancho });
    };
    const frame = requestAnimationFrame(posicionar);
    window.addEventListener("resize", posicionar);
    window.addEventListener("scroll", posicionar, true);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", posicionar);
      window.removeEventListener("scroll", posicionar, true);
    };
  }, [abierto]);

  const fechaDesdeDisponibilidad = `${mesVisible.getFullYear()}-${String(mesVisible.getMonth() + 1).padStart(2, "0")}-01`;
  const siguienteMes = new Date(mesVisible.getFullYear(), mesVisible.getMonth() + 1, 1);
  const fechaHastaDisponibilidad = `${siguienteMes.getFullYear()}-${String(siguienteMes.getMonth() + 1).padStart(2, "0")}-01`;

  useEffect(() => {
    if (!abierto || !verificarDisponibilidad) return undefined;
    const controller = new AbortController();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- marcar la consulta como en curso antes de llamar a la API
    setDisponibilidad({ cargando: true, verificado: false, error: "", intervalos: [], duracionMinutos: 0 });
    fetch(`${API_BASE_URL}/api/reservaciones/disponibilidad?desde=${fechaDesdeDisponibilidad}&hasta=${fechaHastaDisponibilidad}`, {
      signal: controller.signal,
      cache: "no-store",
    })
      .then(async (response) => {
        const body = await response.json().catch(() => null);
        if (!response.ok) throw new Error(body?.error || "Temporalmente no se puede consultar la disponibilidad.");
        if (!body?.verificado || !Array.isArray(body.intervalos) || !Number.isInteger(body.duracionMinutos) || body.duracionMinutos <= 0) {
          throw new Error("Temporalmente no se puede consultar la disponibilidad.");
        }
        return body;
      })
      .then((body) => {
        if (controller.signal.aborted) return;
        const inicioActual = intervaloActual?.fecha && intervaloActual?.hora
          ? fechaHoraLimaAInstante(intervaloActual.fecha, ...intervaloActual.hora.split(":").map(Number))
          : null;
        const intervalos = inicioActual === null
          ? body.intervalos
          : body.intervalos.filter((intervalo) => Math.abs(Date.parse(intervalo.inicio) - inicioActual) > 60_000);
        setDisponibilidad({ cargando: false, verificado: true, error: "", intervalos, duracionMinutos: body.duracionMinutos });
      })
      .catch((error) => {
        if (!controller.signal.aborted) {
          setDisponibilidad({ cargando: false, verificado: false, error: error instanceof TypeError ? "No se pudo contactar con el servidor." : error.message, intervalos: [], duracionMinutos: 0 });
        }
      });
    return () => controller.abort();
  }, [abierto, verificarDisponibilidad, fechaDesdeDisponibilidad, fechaHastaDisponibilidad, intervaloActual?.fecha, intervaloActual?.hora]);

  const hoy = fechaLima();
  const fechaMinima = minDate ? fechaEnLima(new Date(minDate)) : hoy;
  const fechaMaxima = maxDate ? fechaEnLima(new Date(maxDate)) : "9999-12-31";
  const desde = fechaMinima > hoy ? fechaMinima : hoy;
  const hasta = fechaMaxima;
  const primerDia = new Date(mesVisible.getFullYear(), mesVisible.getMonth(), 1);
  const mesVisibleNumero = mesVisible.getFullYear() * 12 + mesVisible.getMonth();
  const mesMinimoNumero = Number(desde.slice(0, 4)) * 12 + Number(desde.slice(5, 7)) - 1;
  const mesMaximoNumero = Number(hasta.slice(0, 4)) * 12 + Number(hasta.slice(5, 7)) - 1;
  const desfase = (primerDia.getDay() + 6) % 7;
  const cantidadDias = new Date(mesVisible.getFullYear(), mesVisible.getMonth() + 1, 0).getDate();
  const celdas = [...Array(desfase).fill(null), ...Array.from({ length: cantidadDias }, (_, indice) => indice + 1)];
  while (celdas.length % 7) celdas.push(null);
  const sinVerificar = Boolean(verificarDisponibilidad && (disponibilidad.cargando || !disponibilidad.verificado || disponibilidad.error));
  const mostrarValor = fecha ? `${fechaTexto(fecha)}${hora ? ` — ${hora}` : ""}` : "";

  const cambiarMes = (delta) => {
    setAviso("");
    setMesVisible(new Date(mesVisible.getFullYear(), mesVisible.getMonth() + delta, 1));
  };

  const seleccionarDia = (dia) => {
    const valor = `${mesVisible.getFullYear()}-${String(mesVisible.getMonth() + 1).padStart(2, "0")}-${String(dia).padStart(2, "0")}`;
    if (valor < desde || valor > hasta) return;
    if (verificarDisponibilidad && !diaTieneDisponibilidad(valor, disponibilidad, minDate, maxDate)) {
      setAviso("Esa fecha está ocupada. Elige otro día.");
      return;
    }
    let nuevaHora = hora;
    if (!verificarDisponibilidad) {
      nuevaHora = hora || "09:00";
    } else if (!nuevaHora || fecha !== valor || !horaDisponible(valor, nuevaHora, disponibilidad, minDate, maxDate)) {
      nuevaHora = primeraHoraDisponible(valor, disponibilidad, minDate, maxDate);
    }
    if (!nuevaHora) {
      setAviso("No hay horarios disponibles para esa fecha.");
      return;
    }
    setAviso("");
    onChange?.({ fecha: valor, hora: nuevaHora });
  };

  const cambiarHora = (evento) => {
    const valor = evento.target.value;
    if (!valor) {
      setAviso("");
      onChange?.({ fecha, hora: "" });
      return;
    }
    if (fecha && verificarDisponibilidad && !horaDisponible(fecha, valor, disponibilidad, minDate, maxDate)) {
      setAviso("Ese horario no está disponible. Elige otro.");
      return;
    }
    setAviso("");
    onChange?.({ fecha, hora: valor });
  };

  return (
    <div ref={contenedorRef} className="relative grid gap-2 text-xs font-semibold! text-neutral-700">
      <label htmlFor={id}>Fecha y hora</label>
      <div className="flex gap-2">
        <button ref={botonRef} id={id} type="button" aria-expanded={abierto} onClick={() => setAbierto((actual) => !actual)} className={`min-w-0 flex-1 border bg-white px-3 py-3 text-left text-sm font-normal! outline-none transition-colors focus:border-[#a51c1c] focus:ring-2 focus:ring-[#a51c1c]/15 ${mostrarValor ? "border-neutral-300 text-neutral-900" : "border-neutral-300 text-neutral-400"}`}>
          {mostrarValor || "Seleccionar fecha y hora…"}
        </button>
        <input aria-label="Hora de la reservación" type="time" step={PASO_MINUTOS * 60} value={hora} onChange={cambiarHora} disabled={sinVerificar} className="w-32 shrink-0 border border-neutral-300 bg-white px-3 py-3 text-sm font-normal! text-neutral-900 outline-none transition-colors focus:border-[#a51c1c] focus:ring-2 focus:ring-[#a51c1c]/15 disabled:bg-neutral-100 disabled:text-neutral-400" />
      </div>
      {aviso && <span className="text-xs font-normal! text-[#a51c1c]" role="alert">{aviso}</span>}
      {abierto && (
        <div ref={panelRef} role="dialog" aria-label="Seleccionar fecha" className="fixed z-[200] max-h-[calc(100dvh-24px)] overflow-y-auto border border-neutral-200 bg-white p-4 shadow-2xl" style={{ left: `${posicion?.izquierda ?? 12}px`, top: `${posicion?.arriba ?? 12}px`, width: `${posicion?.ancho ?? 340}px`, visibility: posicion ? "visible" : "hidden" }}>
          <div className="mb-3 flex items-center justify-between gap-2">
            <button type="button" aria-label="Mes anterior" onClick={() => cambiarMes(-1)} disabled={mesVisibleNumero <= mesMinimoNumero} className="shrink-0 px-2 py-1 text-lg text-neutral-800 disabled:opacity-30">‹</button>
            <p className="m-0 whitespace-nowrap font-[Georgia] text-sm capitalize text-neutral-900">{NOMBRES_MESES[mesVisible.getMonth()]} {mesVisible.getFullYear()}</p>
            <button type="button" aria-label="Mes siguiente" onClick={() => cambiarMes(1)} disabled={mesVisibleNumero >= mesMaximoNumero} className="shrink-0 px-2 py-1 text-lg text-neutral-800 disabled:opacity-30">›</button>
          </div>
          <div className="grid grid-cols-7 gap-y-1 text-center text-[0.65rem] text-neutral-500">
            {DIAS.map((dia, indice) => <span key={`${dia}-${indice}`} className="pb-1">{dia}</span>)}
            {celdas.map((dia, indice) => {
              const valor = dia ? `${mesVisible.getFullYear()}-${String(mesVisible.getMonth() + 1).padStart(2, "0")}-${String(dia).padStart(2, "0")}` : "";
              const fueraDeRango = Boolean(dia && (valor < desde || valor > hasta));
              const disponible = Boolean(dia && !fueraDeRango && !sinVerificar && (!verificarDisponibilidad || diaTieneDisponibilidad(valor, disponibilidad, minDate, maxDate)));
              const ocupado = Boolean(dia && !fueraDeRango && !sinVerificar && verificarDisponibilidad && !disponible);
              return (
                <span key={indice} className="flex aspect-square items-center justify-center">
                  {dia && <button type="button" disabled={!dia || fueraDeRango || sinVerificar || (verificarDisponibilidad && !disponible)} onClick={() => seleccionarDia(dia)} aria-pressed={fecha === valor} title={ocupado ? "Fecha ocupada" : undefined} aria-label={`${dia} de ${NOMBRES_MESES[mesVisible.getMonth()]}${disponible ? "" : ocupado ? ", fecha ocupada" : ", sin horarios disponibles"}`} className={`h-8 w-8 rounded-full text-xs disabled:cursor-not-allowed disabled:text-neutral-300 ${fecha === valor ? "bg-[#a51c1c] text-white" : ocupado ? "cursor-not-allowed text-neutral-300 line-through" : valor === hoy ? "border border-[#a51c1c] text-[#a51c1c]" : "text-neutral-800 hover:bg-neutral-100"}`}>{dia}</button>}
                </span>
              );
            })}
          </div>
          {disponibilidad.cargando && verificarDisponibilidad && <p className="m-0 mt-3 text-center text-xs font-normal! text-neutral-500" role="status">Consultando disponibilidad…</p>}
          {disponibilidad.error && <p className="m-0 mt-3 text-center text-xs font-normal! text-[#a51c1c]" role="alert">{disponibilidad.error}</p>}
          {!verificarDisponibilidad && <p className="m-0 mt-3 text-center text-xs font-normal! text-neutral-500">Este tipo de registro no requiere verificar disponibilidad.</p>}
        </div>
      )}
    </div>
  );
}
