import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { isAuthorized, unauthorized } from "@/lib/auth";
import { allTimes, getSettings } from "@/lib/settings";
import { dayRange, isValidYmd, nowInBR, weekdayIndex } from "@/lib/scheduling/dates";

export const dynamic = "force-dynamic";

type SlotState = "free" | "busy" | "blocked" | "past";

/**
 * Situação de cada horário de um dia, para o painel escolher onde marcar.
 * GET /api/availability?date=YYYY-MM-DD[&exclude=<id do agendamento sendo editado>]
 */
export async function GET(request: NextRequest) {
  if (!isAuthorized(request)) return unauthorized();

  const date = request.nextUrl.searchParams.get("date") ?? "";
  const exclude = request.nextUrl.searchParams.get("exclude") ?? undefined;
  if (!isValidYmd(date)) return NextResponse.json({ error: "Data inválida" }, { status: 400 });

  const settings = await getSettings();
  const range = dayRange(date);
  const [blockedDay, blockedSlots, appointments] = await Promise.all([
    prisma.blockedDate.findFirst({ where: { date: range } }),
    prisma.blockedTimeSlot.findMany({ where: { date: range } }),
    prisma.appointment.findMany({
      where: { date: range, status: { not: "CANCELLED" }, ...(exclude ? { id: { not: exclude } } : {}) },
      select: { id: true, time: true, customerName: true },
    }),
  ]);

  const now = nowInBR();
  const wd = weekdayIndex(date);
  const times = Array.from(new Set([...allTimes(settings), ...appointments.map((a) => a.time)])).sort();

  const slots = times.map((time) => {
    const apt = appointments.find((a) => a.time === time);
    const block = blockedSlots.find((s) => time >= s.startTime && time < s.endTime);
    let state: SlotState = "free";
    if (apt) state = "busy";
    else if (block) state = "blocked";
    else if (date < now.date || (date === now.date && time <= now.time)) state = "past";
    return {
      time,
      state,
      patient: apt?.customerName,
      appointmentId: apt?.id,
      reason: block?.reason ?? undefined,
    };
  });

  return NextResponse.json({
    date,
    weekend: wd === 0 || wd === 6,
    dayBlocked: blockedDay ? blockedDay.reason || "Dia bloqueado" : null,
    slots,
  });
}
