import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { isAuthorized, unauthorized } from "@/lib/auth";
import { allTimes, getSettings } from "@/lib/settings";
import { addDays, dayRange, formatBR, fromDbDate, isValidYmd, nowInBR, weekdayIndex } from "@/lib/scheduling/dates";
import { splitNotes } from "@/lib/status";

export const dynamic = "force-dynamic";

const WEEKDAYS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

function mondayOf(day: string) {
  const wd = weekdayIndex(day);
  return addDays(day, wd === 0 ? -6 : 1 - wd);
}

function top(map: Map<string, number>, limit: number) {
  const sorted = Array.from(map.entries()).sort((a, b) => b[1] - a[1]);
  const head = sorted.slice(0, limit).map(([name, count]) => ({ name, count }));
  const rest = sorted.slice(limit).reduce((n, [, c]) => n + c, 0);
  return rest > 0 ? [...head, { name: "Outros", count: rest }] : head;
}

/** GET /api/stats?start=YYYY-MM-DD&end=YYYY-MM-DD (data da consulta) */
export async function GET(request: NextRequest) {
  if (!isAuthorized(request)) return unauthorized();

  const today = nowInBR().date;
  const params = request.nextUrl.searchParams;
  const start = isValidYmd(params.get("start")) ? params.get("start")! : addDays(today, -29);
  const end = isValidYmd(params.get("end")) ? params.get("end")! : today;
  if (end < start) return NextResponse.json({ error: "Período inválido" }, { status: 400 });

  const settings = await getSettings();
  const times = allTimes(settings);
  const range = dayRange(start, end);

  const [appointments, blockedDates, blockedSlots, conversations] = await Promise.all([
    prisma.appointment.findMany({
      where: { date: range },
      select: { date: true, time: true, status: true, service: true, notes: true, conversationId: true, customerPhone: true },
    }),
    prisma.blockedDate.findMany({ where: { date: range }, select: { date: true } }),
    prisma.blockedTimeSlot.findMany({ where: { date: range } }),
    prisma.conversation.findMany({
      where: { createdAt: { gte: range.gte, lte: range.lte } },
      distinct: ["phoneNumber"],
      select: { phoneNumber: true },
    }),
  ]);

  const active = appointments.filter((a) => a.status !== "CANCELLED");
  const count = (status: string) => appointments.filter((a) => a.status === status).length;
  const completed = count("COMPLETED");
  const noShow = count("NO_SHOW");

  // Por semana (segunda-feira), bot x painel
  const weeks = new Map<string, { bot: number; panel: number }>();
  for (let w = mondayOf(start); w <= end; w = addDays(w, 7)) weeks.set(w, { bot: 0, panel: 0 });
  for (const a of active) {
    const w = mondayOf(fromDbDate(a.date));
    const bucket = weeks.get(w);
    if (bucket) a.conversationId ? bucket.bot++ : bucket.panel++;
  }

  // Ocupação por dia da semana: consultas / horários disponíveis (sem dias e horários bloqueados)
  const blockedDays = new Set(blockedDates.map((b) => fromDbDate(b.date)));
  const capacity = new Array(7).fill(0);
  const booked = new Array(7).fill(0);
  for (let d = start; d <= end; d = addDays(d, 1)) {
    const wd = weekdayIndex(d);
    if (wd === 0 || wd === 6 || blockedDays.has(d)) continue;
    const slots = blockedSlots.filter((s) => fromDbDate(s.date) === d);
    capacity[wd] += times.filter((t) => !slots.some((s) => t >= s.startTime && t < s.endTime)).length;
  }
  for (const a of active) booked[weekdayIndex(fromDbDate(a.date))]++;
  const weekdayOccupancy = [1, 2, 3, 4, 5].map((wd) => ({
    name: WEEKDAYS[wd],
    occupancy: capacity[wd] > 0 ? Math.round((booked[wd] / capacity[wd]) * 100) : 0,
    booked: booked[wd],
    capacity: capacity[wd],
  }));

  const services = new Map<string, number>();
  const plans = new Map<string, number>();
  const timesCount = new Map<string, number>(times.map((t) => [t, 0]));
  for (const a of active) {
    services.set(a.service, (services.get(a.service) ?? 0) + 1);
    const { convenio } = splitNotes(a.notes);
    const plan = convenio || "Não informado";
    plans.set(plan, (plans.get(plan) ?? 0) + 1);
    timesCount.set(a.time, (timesCount.get(a.time) ?? 0) + 1);
  }

  const patientsTalked = conversations.length;
  const patientsBooked = new Set(active.filter((a) => a.conversationId).map((a) => a.customerPhone)).size;

  return NextResponse.json({
    period: { start, end, label: `${formatBR(start)} a ${formatBR(end)}` },
    totals: {
      appointments: active.length,
      bot: active.filter((a) => a.conversationId).length,
      completed,
      noShow,
      cancelled: count("CANCELLED"),
      attendanceRate: completed + noShow > 0 ? Math.round((completed / (completed + noShow)) * 100) : null,
      conversionRate: patientsTalked > 0 ? Math.min(100, Math.round((patientsBooked / patientsTalked) * 100)) : null,
      patientsTalked,
      patientsBooked,
    },
    weekly: Array.from(weeks.entries()).map(([week, v]) => ({ week: formatBR(week).slice(0, 5), bot: v.bot, panel: v.panel })),
    weekdayOccupancy,
    services: top(services, 8),
    plans: top(plans, 8),
    times: Array.from(timesCount.entries())
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([time, n]) => ({ name: time, count: n })),
  });
}
