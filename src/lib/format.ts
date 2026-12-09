export function mxn(cents: number): string {
  const v = cents / 100;
  return new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN", minimumFractionDigits: Number.isInteger(v) ? 0 : 2 }).format(v);
}

/** '16:00:00' -> '4 pm' ; '10:30:00' -> '10:30 am' */
export function hora(t: string): string {
  const [h, m] = t.split(":").map(Number);
  const suf = h < 12 ? "am" : "pm";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return m ? `${h12}:${String(m).padStart(2, "0")} ${suf}` : `${h12} ${suf}`;
}

export function ventana(start: string, end: string): string {
  return `${hora(start)} a ${hora(end)}`;
}

const DIAS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];

/** '2026-12-10' -> 'jueves 10 de diciembre' */
export function fechaLarga(date: string): string {
  const [y, m, d] = date.split("-").map(Number);
  const wd = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return `${DIAS[wd]} ${d} de ${MESES[m - 1]}`;
}

/** Hoy / Mañana / fecha larga, relativo a 'today' (fecha local del comercio). */
export function fechaRelativa(date: string, today: string): string {
  if (date === today) return "Hoy, " + fechaLarga(date);
  if (date === addDays(today, 1)) return "Mañana, " + fechaLarga(date);
  const s = fechaLarga(date);
  return s[0].toUpperCase() + s.slice(1);
}

export function addDays(date: string, n: number): string {
  const [y, m, d] = date.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + n));
  return dt.toISOString().slice(0, 10);
}

export function weekday(date: string): number {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

/** Fecha y minuto local en la zona del comercio. */
export function localNow(timezone: string, now: Date = new Date()): { date: string; minutes: number } {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)!.value;
  return { date: `${get("year")}-${get("month")}-${get("day")}`, minutes: Number(get("hour")) * 60 + Number(get("minute")) };
}

export function timeToMinutes(t: string): number {
  const [h, m] = t.split(":").map(Number);
  return h * 60 + m;
}

export const PAGO: Record<string, string> = { cash: "Efectivo", transfer: "Transferencia" };
export const ESTADO_ENTREGA: Record<string, string> = {
  scheduled: "Programado", assigned: "Asignado", out_for_delivery: "En camino", delivered: "Entregado",
  partial: "Entrega parcial", failed: "Visita fallida", cancelled: "Cancelado",
};
export const ESTADO_PAGO: Record<string, string> = {
  pending: "Por cobrar", cash_received: "Efectivo recibido", transfer_pending: "Transferencia por verificar",
  transfer_confirmed: "Transferencia confirmada", refunded: "Reembolsado",
};
export const CANAL: Record<string, string> = { web: "Web", counter: "Mostrador", phone: "Teléfono", whatsapp: "WhatsApp" };
