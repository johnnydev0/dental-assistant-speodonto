// Utilitários de data/hora no fuso da clínica.
// Datas de agenda são tratadas como strings "YYYY-MM-DD" (dia civil em São Paulo)
// e gravadas no banco como meio-dia UTC (mesma convenção do painel admin).

export const TIMEZONE = "America/Sao_Paulo";

export const MORNING_TIMES = ["09:30", "10:30", "11:30"];
export const AFTERNOON_TIMES = ["13:00", "14:00", "15:00", "16:00"];
export const VALID_TIMES = [...MORNING_TIMES, ...AFTERNOON_TIMES];

// Até quantos dias à frente a agenda aceita marcações
export const MAX_DAYS_AHEAD = 30;

const WEEKDAY_NAMES = [
  "domingo",
  "segunda-feira",
  "terça-feira",
  "quarta-feira",
  "quinta-feira",
  "sexta-feira",
  "sábado",
];

/** Data e hora atuais em São Paulo */
export function nowInBR(): { date: string; time: string } {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date());
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "00";
  return {
    date: `${get("year")}-${get("month")}-${get("day")}`,
    time: `${get("hour")}:${get("minute")}`,
  };
}

export function isValidYmd(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(value + "T12:00:00Z");
  return !isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

export function addDays(ymd: string, days: number): string {
  const d = new Date(ymd + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** 0 = domingo ... 6 = sábado */
export function weekdayIndex(ymd: string): number {
  return new Date(ymd + "T12:00:00Z").getUTCDay();
}

export function weekdayName(ymd: string): string {
  return WEEKDAY_NAMES[weekdayIndex(ymd)];
}

/** "2026-12-09" -> "09/12/2026" */
export function formatBR(ymd: string): string {
  const [y, m, d] = ymd.split("-");
  return `${d}/${m}/${y}`;
}

/** Valor gravado na coluna `date` do agendamento */
export function toDbDate(ymd: string): Date {
  return new Date(ymd + "T12:00:00Z");
}

/** Dia civil de uma coluna `date` do banco */
export function fromDbDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/** Intervalo que cobre o dia inteiro (em UTC, como o restante do sistema grava) */
export function dayRange(fromYmd: string, toYmd: string = fromYmd) {
  return {
    gte: new Date(fromYmd + "T00:00:00.000Z"),
    lte: new Date(toYmd + "T23:59:59.999Z"),
  };
}

/**
 * Datas com ano explícito citadas num texto ("09/12/2026", "9/1/26", "2026-01-09"),
 * normalizadas para YYYY-MM-DD. Datas sem ano são ignoradas (ambíguas).
 */
export function extractExplicitDates(text: string): string[] {
  const found = new Set<string>();
  for (const m of Array.from(text.matchAll(/\b(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})\b/g))) {
    const year = m[3].length === 2 ? `20${m[3]}` : m[3];
    const ymd = `${year}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
    if (isValidYmd(ymd)) found.add(ymd);
  }
  for (const m of Array.from(text.matchAll(/\b(\d{4})-(\d{2})-(\d{2})\b/g))) {
    const ymd = `${m[1]}-${m[2]}-${m[3]}`;
    if (isValidYmd(ymd)) found.add(ymd);
  }
  return Array.from(found);
}

/** Aceita "9:30", "09h30", "9h", "14:00" e devolve "HH:MM" (ou null) */
export function normalizeTime(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const match = raw.trim().toLowerCase().match(/^(\d{1,2})\s*(?:[:h]\s*(\d{2})?)?$/);
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2] ?? "0");
  if (hours > 23 || minutes > 59) return null;
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
}
