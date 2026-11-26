import { prisma } from "@/lib/prisma";
import { phoneVariants } from "@/lib/phone";
import {
  MAX_DAYS_AHEAD,
  VALID_TIMES,
  addDays,
  dayRange,
  formatBR,
  fromDbDate,
  isValidYmd,
  nowInBR,
  weekdayIndex,
} from "./dates";

type TimeRange = { startTime: string; endTime: string };

/** Horários de atendimento e janela de agendamento (vêm das Configurações) */
export interface ScheduleConfig {
  times: string[];
  maxDaysAhead: number;
}

export const DEFAULT_SCHEDULE: ScheduleConfig = { times: VALID_TIMES, maxDaysAhead: MAX_DAYS_AHEAD };

function isInBlockedRange(time: string, ranges: TimeRange[]): boolean {
  return ranges.some((r) => time >= r.startTime && time < r.endTime);
}

/** Último dia em que a agenda aceita marcações */
export function lastBookableDate(cfg: ScheduleConfig = DEFAULT_SCHEDULE): string {
  return addDays(nowInBR().date, cfg.maxDaysAhead);
}

/**
 * Horários livres por dia entre `from` e `to` (inclusive).
 * Desconsidera fins de semana, dias bloqueados, faixas bloqueadas,
 * horários já ocupados e horários que já passaram hoje.
 */
export async function getAvailability(
  from: string,
  to: string,
  excludeAppointmentId?: string,
  cfg: ScheduleConfig = DEFAULT_SCHEDULE
): Promise<Map<string, string[]>> {
  const now = nowInBR();
  const start = from < now.date ? now.date : from;
  const limit = lastBookableDate(cfg);
  const end = to > limit ? limit : to;
  const result = new Map<string, string[]>();
  if (start > end) return result;

  const range = dayRange(start, end);
  const [blockedDates, blockedSlots, appointments] = await Promise.all([
    prisma.blockedDate.findMany({ where: { date: range }, select: { date: true } }),
    prisma.blockedTimeSlot.findMany({
      where: { date: range },
      select: { date: true, startTime: true, endTime: true },
    }),
    prisma.appointment.findMany({
      where: {
        date: range,
        status: { not: "CANCELLED" },
        ...(excludeAppointmentId ? { id: { not: excludeAppointmentId } } : {}),
      },
      select: { date: true, time: true },
    }),
  ]);

  const blockedDays = new Set(blockedDates.map((b) => fromDbDate(b.date)));

  const blockedByDay = new Map<string, TimeRange[]>();
  for (const s of blockedSlots) {
    const key = fromDbDate(s.date);
    blockedByDay.set(key, [...(blockedByDay.get(key) ?? []), s]);
  }

  const occupiedByDay = new Map<string, Set<string>>();
  for (const a of appointments) {
    const key = fromDbDate(a.date);
    if (!occupiedByDay.has(key)) occupiedByDay.set(key, new Set());
    occupiedByDay.get(key)!.add(a.time);
  }

  for (let day = start; day <= end; day = addDays(day, 1)) {
    const wd = weekdayIndex(day);
    if (wd === 0 || wd === 6 || blockedDays.has(day)) continue;

    const occupied = occupiedByDay.get(day) ?? new Set<string>();
    const blocked = blockedByDay.get(day) ?? [];
    const times = cfg.times.filter(
      (t) =>
        !occupied.has(t) &&
        !isInBlockedRange(t, blocked) &&
        !(day === now.date && t <= now.time)
    );
    if (times.length > 0) result.set(day, times);
  }

  return result;
}

/**
 * Verifica se um horário específico pode ser marcado.
 * Retorna um motivo legível quando não pode (usado pela IA para explicar ao paciente).
 */
export async function checkSlot(
  date: string,
  time: string,
  excludeAppointmentId?: string,
  cfg: ScheduleConfig = DEFAULT_SCHEDULE
): Promise<{ ok: true } | { ok: false; reason: string }> {
  if (!isValidYmd(date)) {
    return { ok: false, reason: "Data inválida. Use o formato YYYY-MM-DD." };
  }
  if (!cfg.times.includes(time)) {
    return { ok: false, reason: `Horário inválido. Horários de atendimento: ${cfg.times.join(", ")}.` };
  }

  const now = nowInBR();
  if (date < now.date || (date === now.date && time <= now.time)) {
    return { ok: false, reason: `A data ${formatBR(date)} às ${time} já passou.` };
  }
  if (date > lastBookableDate(cfg)) {
    return {
      ok: false,
      reason: `A agenda está aberta somente até ${formatBR(lastBookableDate(cfg))}.`,
    };
  }

  const wd = weekdayIndex(date);
  if (wd === 0 || wd === 6) {
    return { ok: false, reason: `Não há atendimento aos fins de semana (${formatBR(date)}).` };
  }

  const range = dayRange(date);
  const blockedDay = await prisma.blockedDate.findFirst({ where: { date: range } });
  if (blockedDay) {
    return {
      ok: false,
      reason:
        `Não há atendimento em ${formatBR(date)}` +
        (blockedDay.reason ? ` (${blockedDay.reason})` : "") +
        ".",
    };
  }

  const blockedSlots = await prisma.blockedTimeSlot.findMany({
    where: { date: range },
    select: { startTime: true, endTime: true },
  });
  if (isInBlockedRange(time, blockedSlots)) {
    return { ok: false, reason: `O horário ${time} de ${formatBR(date)} está bloqueado.` };
  }

  const conflict = await prisma.appointment.findFirst({
    where: {
      date: range,
      time,
      status: { not: "CANCELLED" },
      ...(excludeAppointmentId ? { id: { not: excludeAppointmentId } } : {}),
    },
  });
  if (conflict) {
    return { ok: false, reason: `O horário ${time} de ${formatBR(date)} já está ocupado.` };
  }

  return { ok: true };
}

/** Agendamentos futuros e ativos de um telefone */
export async function getUpcomingAppointments(phoneNumber: string) {
  return prisma.appointment.findMany({
    where: {
      customerPhone: { in: phoneVariants(phoneNumber) },
      status: { in: ["PENDING", "CONFIRMED"] },
      date: { gte: dayRange(nowInBR().date).gte },
    },
    orderBy: [{ date: "asc" }, { time: "asc" }],
  });
}
