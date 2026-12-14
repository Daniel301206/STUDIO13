import { useEffect, useRef, useState } from "react";
import { API_BASE_URL } from "../config/api.js";

const ZONA_HORARIA = "America/Lima";
const NOMBRES_MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const DIAS = ["L", "M", "M", "J", "V", "S", "D"];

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

function fechaHoraLimaAInstante(fecha, hora, minuto, periodo) {
  const [anio, mes, dia] = fecha.split("-").map(Number);
  const hora24 = Number(hora) % 12 + (periodo === "PM" ? 12 : 0);
  const objetivoUtc = Date.UTC(anio, mes - 1, dia, hora24, Number(minuto));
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

function horaInicial(minDate) {
  const ahora = Math.ceil((Date.now() + 1) / 60_000) * 60_000;
  const inicio = minDate ? Date.parse(minDate) : NaN;
  const base = Number.isFinite(inicio) && inicio > ahora ? inicio : ahora;
  const partes = partesLima(new Date(base + 60_000));
  const hora24 = Number(partes.hour);
  return { hora: String(hora24 % 12 || 12).padStart(2, "0"), minuto: partes.minute, periodo: hora24 >= 12 ? "PM" : "AM" };
}

function inicioDelDiaLima(fecha) {
  return fechaHoraLimaAInstante(fecha, "12", "00", "AM");
}

function intervaloDisponible(fecha, hora, minuto, periodo, disponibilidad, minDate, maxDate) {
  if (!disponibilidad.verificado || disponibilidad.error || !disponibilidad.intervalos) return false;
  const inicio = fechaHoraLimaAInstante(fecha, hora, minuto, periodo);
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

export default function SelectorFechaHora({ value, onChange, minDate, maxDate }) {
  const inicial = horaInicial(minDate);
  const [abierto, setAbierto] = useState(false);
  const [fecha, setFecha] = useState("");
  const [hora, setHora] = useState(inicial.hora);
  const [minuto, setMinuto] = useState(inicial.minuto);
  const [periodo, setPeriodo] = useState(inicial.periodo);
  const [disponibilidad, setDisponibilidad] = useState({ cargando: false, verificado: false, error: "", intervalos: [], duracionMinutos: 0 });
  const [avisoHora, setAvisoHora] = useState("");
  const [avisoDia, setAvisoDia] = useState("");
  const [mesVisible, setMesVisible] = useState(() => {
    const hoy = fechaLima();
    const fechaInicial = minDate && fechaEnLima(new Date(minDate)) > hoy ? fechaEnLima(new Date(minDate)) : hoy;
    const [anio, mes] = fechaInicial.split("-").map(Number);
    return new Date(anio, mes - 1, 1);
  });
  const contenedorRef = useRef(null);
  const desplegableRef = useRef(null);
  const [posicionDesplegable, setPosicionDesplegable] = useState(null);

  useEffect(() => {
    const cerrarFuera = (evento) => { if (!contenedorRef.current?.contains(evento.target)) setAbierto(false); };
    document.addEventListener("pointerdown", cerrarFuera);
    return () => document.removeEventListener("pointerdown", cerrarFuera);
  }, []);

  useEffect(() => {
    if (!abierto) {
      setPosicionDesplegable(null);
      return undefined;
    }
    const posicionar = () => {
      const activador = contenedorRef.current?.querySelector('button[aria-expanded="true"]');
      if (!activador || !desplegableRef.current) return;
      const rect = activador.getBoundingClientRect();
      const ancho = Math.min(640, window.innerWidth - 24);
      const alto = desplegableRef.current.getBoundingClientRect().height;
      const izquierda = Math.max(12, Math.min(rect.left + (rect.width - ancho) / 2, window.innerWidth - ancho - 12));
      let arriba = rect.bottom + 8;
      if (arriba + alto > window.innerHeight - 12 && rect.top - alto - 8 >= 12) arriba = rect.top - alto - 8;
      arriba = Math.max(12, Math.min(arriba, window.innerHeight - alto - 12));
      setPosicionDesplegable({ izquierda, arriba, ancho });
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
    if (!abierto) return undefined;
    const controller = new AbortController();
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
        setDisponibilidad({ cargando: false, verificado: true, error: "", intervalos: body.intervalos, duracionMinutos: body.duracionMinutos });
      })
      .catch((error) => {
        if (!controller.signal.aborted) {
          setDisponibilidad({ cargando: false, verificado: false, error: error instanceof TypeError ? "Temporalmente no se puede consultar la disponibilidad." : error.message, intervalos: [], duracionMinutos: 0 });
        }
      });
    return () => controller.abort();
  }, [abierto, fechaDesdeDisponibilidad, fechaHastaDisponibilidad]);

  useEffect(() => {
    if (!fecha) return;
    if (disponibilidad.cargando) return;
    if (!disponibilidad.verificado || disponibilidad.error) {
      if (value) onChange("");
      return;
    }
    if (!intervaloDisponible(fecha, hora, minuto, periodo, disponibilidad, minDate, maxDate)) {
      if (value) onChange("");
      setAvisoHora("Ese horario no está disponible. Elige otra hora o minuto.");
      return;
    }
    setAvisoHora("");
    const hora24 = Number(hora) % 12 + (periodo === "PM" ? 12 : 0);
    const nuevoValor = `${fecha}T${String(hora24).padStart(2, "0")}:${minuto}`;
    if (value !== nuevoValor) onChange(nuevoValor);
  }, [fecha, hora, minuto, periodo, minDate, maxDate, disponibilidad, onChange, value]);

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
  const ajustar = (campo, delta) => {
    const actual = Number(campo === "hora" ? hora : minuto);
    const nuevo = campo === "hora" ? (actual - 1 + delta + 12) % 12 + 1 : (actual + delta + 60) % 60;
    actualizarHora(campo === "hora" ? String(nuevo).padStart(2, "0") : hora, campo === "minuto" ? String(nuevo).padStart(2, "0") : minuto, periodo);
  };
  const actualizarHora = (nuevaHora, nuevoMinuto, nuevoPeriodo) => {
    if (!fecha) {
      setHora(nuevaHora); setMinuto(nuevoMinuto); setPeriodo(nuevoPeriodo);
      return;
    }
    if (!intervaloDisponible(fecha, nuevaHora, nuevoMinuto, nuevoPeriodo, disponibilidad, minDate, maxDate)) {
      setAvisoHora("Ese horario no está disponible. Elige otra hora o minuto.");
      return;
    }
    setAvisoHora("");
    setHora(nuevaHora); setMinuto(nuevoMinuto); setPeriodo(nuevoPeriodo);
  };
  const seleccionarDia = (dia) => {
    const valor = `${mesVisible.getFullYear()}-${String(mesVisible.getMonth() + 1).padStart(2, "0")}-${String(dia).padStart(2, "0")}`;
    if (valor < desde || valor > hasta) return;
    if (!diaTieneDisponibilidad(valor, disponibilidad, minDate, maxDate)) {
      setAvisoDia("Esa fecha está ocupada. Elige otro día.");
      return;
    }
    setAvisoDia("");
    setFecha(valor);
    setAvisoHora("");
  };
  const cambiarMes = (delta) => {
    setAvisoDia("");
    setMesVisible(new Date(mesVisible.getFullYear(), mesVisible.getMonth() + delta, 1));
  };
  const mostrarValor = value ? `${fechaTexto(value.slice(0, 10))} — ${(() => { const [h, m] = value.slice(11, 16).split(":"); const h24 = Number(h); return `${String(h24 % 12 || 12).padStart(2, "0")}:${m} ${h24 >= 12 ? "PM" : "AM"}`; })()}` : "";

  return (
    <div ref={contenedorRef} className="relative">
      <label className="t-label block mb-2">FECHA Y HORA</label>
      <button type="button" aria-expanded={abierto} onClick={() => setAbierto((actual) => !actual)} className={`flex w-full items-center justify-between border-0 border-b border-[rgba(26,24,24,0.2)] bg-transparent py-3 text-left font-['Inter'] font-light text-sm outline-none transition-colors duration-200 focus:border-[#1a1818] ${mostrarValor ? "text-[#1a1818]" : "text-[#9a9490]"}`}>
        <span>{mostrarValor || "Seleccionar fecha y hora..."}</span>
        <svg aria-hidden="true" viewBox="0 0 24 24" className="ml-3 h-4 w-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.5"><rect x="3.5" y="5" width="17" height="15" rx="1"/><path d="M7.5 3v4M16.5 3v4M4 9h16"/></svg>
      </button>
      {abierto && <div ref={desplegableRef} className="fixed z-[150] w-[min(640px,calc(100vw-24px))] max-w-[calc(100vw-24px)] max-h-[calc(100dvh-24px)] overflow-y-auto border border-[rgba(26,24,24,0.15)] bg-white p-4 shadow-xl" style={{ left: `${posicionDesplegable?.izquierda ?? 12}px`, top: `${posicionDesplegable?.arriba ?? 12}px`, width: `${posicionDesplegable?.ancho ?? 640}px`, visibility: posicionDesplegable ? "visible" : "hidden" }} role="dialog" aria-label="Seleccionar fecha y hora">
        <div className="grid grid-cols-1 gap-4 min-[600px]:grid-cols-[minmax(350px,380px)_minmax(0,1fr)] min-[600px]:items-stretch">
          <div className="min-w-0">
          <div className="mb-4 flex items-center justify-between gap-2">
          <button type="button" aria-label="Mes anterior" onClick={() => cambiarMes(-1)} disabled={mesVisibleNumero <= mesMinimoNumero} className="shrink-0 px-2 py-1 text-lg text-[#1a1818] disabled:opacity-30">‹</button>
          <p className="m-0 whitespace-nowrap font-[Fraunces,Georgia,serif] text-base capitalize text-[#1a1818]">{NOMBRES_MESES[mesVisible.getMonth()]} {mesVisible.getFullYear()}</p>
          <button type="button" aria-label="Mes siguiente" onClick={() => cambiarMes(1)} disabled={mesVisibleNumero >= mesMaximoNumero} className="shrink-0 px-2 py-1 text-lg text-[#1a1818] disabled:opacity-30">›</button>
        </div>
        <div className="grid grid-cols-7 gap-y-1 text-center font-['Inter'] text-[0.68rem] text-[#8a8880]">{DIAS.map((dia, indice) => <span key={`${dia}-${indice}`} className="pb-2">{dia}</span>)}
          {celdas.map((dia, indice) => {
            const valor = dia ? `${mesVisible.getFullYear()}-${String(mesVisible.getMonth() + 1).padStart(2, "0")}-${String(dia).padStart(2, "0")}` : "";
            const fueraDeRango = Boolean(dia && (valor < desde || valor > hasta));
            const sinVerificar = disponibilidad.cargando || !disponibilidad.verificado || Boolean(disponibilidad.error);
            const disponible = Boolean(dia && !fueraDeRango && !sinVerificar && diaTieneDisponibilidad(valor, disponibilidad, minDate, maxDate));
            const ocupado = Boolean(dia && !fueraDeRango && !sinVerificar && !disponible);
            return <span key={indice} className="flex aspect-square items-center justify-center">{dia && <button type="button" disabled={!dia || fueraDeRango || sinVerificar || !disponible} onClick={() => seleccionarDia(dia)} aria-pressed={fecha === valor} aria-disabled={!disponible} title={ocupado ? "Fecha ocupada" : undefined} aria-label={`${dia} de ${NOMBRES_MESES[mesVisible.getMonth()]}${disponible ? "" : ocupado ? ", fecha ocupada" : ", sin horarios disponibles"}`} className={`h-8 w-8 rounded-full font-['Inter'] text-xs disabled:cursor-not-allowed disabled:text-[#c8c5c0] ${fecha === valor ? "bg-[#a51c1c] text-white" : ocupado ? "cursor-not-allowed text-[#c8c5c0] line-through" : valor === hoy ? "border border-[#a51c1c] text-[#a51c1c]" : "text-[#1a1818] hover:bg-[#f3f1ee]"}`}>{dia}</button>}</span>;
          })}
        </div>
        {disponibilidad.cargando && <p className="mb-0 mt-3 text-center font-['Inter'] text-xs text-[#77716b]" role="status">Consultando disponibilidad…</p>}
        {disponibilidad.error && <p className="mb-0 mt-3 text-center font-['Inter'] text-xs text-[#a51c1c]" role="alert">{disponibilidad.error}</p>}
        {avisoDia && !disponibilidad.error && <p className="mb-0 mt-3 text-center font-['Inter'] text-xs text-[#a51c1c]" role="alert">{avisoDia}</p>}
          </div>
          <div className="min-[600px]:flex min-[600px]:items-center min-[600px]:border-l min-[600px]:border-[rgba(26,24,24,0.1)] min-[600px]:pl-4">
          <div className="w-full">
          <p className="t-label mb-3">Hora</p>
          <div className="flex items-center justify-center gap-2 font-['Inter'] text-[#1a1818]">
            {[ [hora, "hora"], [minuto, "minuto"] ].map(([valor, campo], indice) => <div key={campo} className="contents">
              {indice === 1 && <span className="-mt-1 text-xl">:</span>}
              <div className="flex flex-col items-center">
                <button type="button" aria-label={`Aumentar ${campo}`} disabled={!disponibilidad.verificado || disponibilidad.cargando || !fecha} onClick={() => ajustar(campo, 1)} className="h-8 w-10 touch-manipulation text-base disabled:cursor-not-allowed disabled:opacity-40">⌃</button>
                <input aria-label={campo} inputMode="numeric" maxLength={2} disabled={!disponibilidad.verificado || disponibilidad.cargando || !fecha} value={valor} onChange={(evento) => { const raw = evento.target.value.replace(/\D/g, "").slice(-2); if (!raw) return; const numero = Number(raw); if ((campo === "hora" && numero >= 1 && numero <= 12) || (campo === "minuto" && numero <= 59)) actualizarHora(campo === "hora" ? raw.padStart(2, "0") : hora, campo === "minuto" ? raw.padStart(2, "0") : minuto, periodo); }} className="w-11 border-0 bg-transparent p-0 text-center text-xl outline-none focus:ring-1 focus:ring-[#a51c1c] disabled:opacity-40" />
                <button type="button" aria-label={`Disminuir ${campo}`} disabled={!disponibilidad.verificado || disponibilidad.cargando || !fecha} onClick={() => ajustar(campo, -1)} className="h-8 w-10 touch-manipulation text-base disabled:cursor-not-allowed disabled:opacity-40">⌄</button>
              </div>
            </div>)}
            <button type="button" disabled={!disponibilidad.verificado || disponibilidad.cargando || !fecha} onClick={() => actualizarHora(hora, minuto, periodo === "AM" ? "PM" : "AM")} aria-label="Cambiar AM o PM" className="h-10 touch-manipulation px-2 text-sm">{periodo}</button>
          </div>
          {avisoHora && <p className="mb-0 mt-3 text-center font-['Inter'] text-xs text-[#a51c1c]" role="status">{avisoHora}</p>}
          </div>
          </div>
        </div>
      </div>}
    </div>
  );
}
