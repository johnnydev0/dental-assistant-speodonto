import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { isAuthorized, unauthorized } from "@/lib/auth";
import { allTimes, getSettings } from "@/lib/settings";
import { addDays, dayRange, fromDbDate, nowInBR, weekdayIndex } from "@/lib/scheduling/dates";

export const dynamic = "force-dynamic";

/** Dados da tela Início: o dia de hoje, a fila do atendente e os indicadores da semana */
export async function GET(request: NextRequest) {
  if (!isAuthorized(request)) return unauthorized();

  const settings = await getSettings();
  const times = allTimes(settings);
  const now = nowInBR();
  const today = now.date;
  const weekEnd = addDays(today, 6);
  const week = dayRange(today, weekEnd);

  const [todayAppointments, weekAppointments, blockedDays, blockedSlots, waiting, botBooked, next] = await Promise.all([
    prisma.appointment.findMany({
      where: { date: dayRange(today), status: { not: "CANCELLED" } },
      orderBy: { time: "asc" },
    }),
    prisma.appointment.findMany({
      where: { date: week, status: { not: "CANCELLED" } },
      select: { date: true, time: true },
    }),
    prisma.blockedDate.findMany({ where: { date: week }, select: { date: true, reason: true } }),
    prisma.blockedTimeSlot.findMany({ where: { date: week } }),
    prisma.conversation.findMany({
      where: { status: "WAITING_AGENT" },
      orderBy: { updatedAt: "desc" },
      take: 10,
      include: { messages: { orderBy: { timestamp: "desc" }, take: 1 } },
    }),
    prisma.appointment.count({
      where: { conversationId: { not: null }, createdAt: { gte: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000) } },
    }),
    prisma.appointment.findMany({
      where: { date: dayRange(addDays(today, 1), addDays(today, 30)), status: { in: ["PENDING", "CONFIRMED"] } },
      orderBy: [{ date: "asc" }, { time: "asc" }],
      take: 5,
    }),
  ]);

  const blockedDaySet = new Map(blockedDays.map((b) => [fromDbDate(b.date), b.reason]));
  const slotsByDay = new Map<string, { startTime: string; endTime: string; reason: string | null }[]>();
  for (const s of blockedSlots) {
    const key = fromDbDate(s.date);
    slotsByDay.set(key, [...(slotsByDay.get(key) ?? []), s]);
  }
  const isBlocked = (day: string, time: string) =>
    (slotsByDay.get(day) ?? []).find((s) => time >= s.startTime && time < s.endTime);

  // Ocupação dos próximos 7 dias (dias úteis, sem dias/horários bloqueados)
  let capacity = 0;
  for (let d = today; d <= weekEnd; d = addDays(d, 1)) {
    const wd = weekdayIndex(d);
    if (wd === 0 || wd === 6 || blockedDaySet.has(d)) continue;
    capacity += times.filter((t) => !isBlocked(d, t)).length;
  }
  const occupancy = capacity > 0 ? Math.round((weekAppointments.length / capacity) * 100) : 0;

  // Linha do tempo de hoje
  const todayBlocked = blockedDaySet.has(today);
  const timeline = Array.from(new Set([...times, ...todayAppointments.map((a) => a.time)]))
    .sort()
    .map((time) => {
      const apts = todayAppointments.filter((a) => a.time === time);
      const block = isBlocked(today, time);
      return {
        time,
        past: time <= now.time,
        blocked: todayBlocked || !!block ? (todayBlocked ? blockedDaySet.get(today) || "Dia bloqueado" : block?.reason || "Bloqueado") : null,
        appointments: apts.map((a) => ({
          id: a.id,
          customerName: a.customerName,
          customerPhone: a.customerPhone,
          service: a.service,
          status: a.status,
          fromBot: !!a.conversationId,
        })),
      };
    });

  return NextResponse.json({
    today,
    now: now.time,
    weekend: [0, 6].includes(weekdayIndex(today)),
    timeline,
    indicators: {
      today: todayAppointments.length,
      week: weekAppointments.length,
      occupancy,
      botBookedWeek: botBooked,
    },
    waiting: waiting.map((c) => ({
      conversationId: c.id,
      phoneNumber: c.phoneNumber,
      name: (c.context as any)?.name ?? null,
      lastMessage: c.messages[0]?.content ?? "",
      since: c.messages[0]?.timestamp ?? c.updatedAt,
    })),
    next: next.map((a) => ({
      id: a.id,
      customerName: a.customerName,
      service: a.service,
      date: fromDbDate(a.date),
      time: a.time,
      status: a.status,
    })),
  });
}
