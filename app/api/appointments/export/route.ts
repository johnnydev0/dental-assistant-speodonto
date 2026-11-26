import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { isAuthorized, unauthorized } from "@/lib/auth";
import { formatPhone } from "@/lib/phone";
import { dayRange, formatBR, fromDbDate, isValidYmd, weekdayName, TIMEZONE } from "@/lib/scheduling/dates";
import { buildCsv, buildXlsx } from "@/lib/export/xlsx";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const STATUS_LABEL: Record<string, string> = {
  PENDING: "Pendente",
  CONFIRMED: "Confirmado",
  COMPLETED: "Concluído",
  CANCELLED: "Cancelado",
};

// Filtros de status aceitos em ?status=
const STATUS_FILTERS: Record<string, string[] | null> = {
  active: ["PENDING", "CONFIRMED", "COMPLETED"],
  all: null,
  confirmed: ["PENDING", "CONFIRMED"],
  completed: ["COMPLETED"],
  cancelled: ["CANCELLED"],
};

const HEADER = [
  "Data",
  "Dia da semana",
  "Horário",
  "Paciente",
  "Telefone",
  "Serviço",
  "Convênio",
  "Status",
  "Origem",
  "Observações",
  "Criado em",
];
const WIDTHS = [12, 15, 9, 30, 17, 28, 22, 12, 9, 40, 17];

/** O bot grava "Particular" ou "Convênio: X" nas observações; separa isso do resto do texto */
function splitNotes(notes: string | null): { convenio: string; rest: string } {
  const text = (notes ?? "").trim();
  const match = text.match(/^(Particular|Conv[eê]nio:\s*[^\n]+)\s*\n?([\s\S]*)$/i);
  if (!match) return { convenio: "", rest: text };
  return { convenio: match[1].replace(/^Conv[eê]nio:\s*/i, ""), rest: match[2].trim() };
}

const createdAtFormat = new Intl.DateTimeFormat("pt-BR", {
  timeZone: TIMEZONE,
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

/**
 * GET /api/appointments/export?start=YYYY-MM-DD&end=YYYY-MM-DD&status=active&format=xlsx
 */
export async function GET(request: NextRequest) {
  if (!isAuthorized(request)) return unauthorized();

  const params = request.nextUrl.searchParams;
  const start = params.get("start") ?? "";
  const end = params.get("end") ?? "";
  const statusKey = params.get("status") ?? "active";
  const format = params.get("format") === "csv" ? "csv" : "xlsx";

  if (!isValidYmd(start) || !isValidYmd(end) || end < start) {
    return NextResponse.json({ error: "Período inválido (use start e end no formato YYYY-MM-DD)" }, { status: 400 });
  }
  if (!(statusKey in STATUS_FILTERS)) {
    return NextResponse.json({ error: "Status inválido" }, { status: 400 });
  }

  const statuses = STATUS_FILTERS[statusKey];
  const appointments = await prisma.appointment.findMany({
    where: {
      date: dayRange(start, end),
      ...(statuses ? { status: { in: statuses as any } } : {}),
    },
    orderBy: [{ date: "asc" }, { time: "asc" }],
  });

  const rows = appointments.map((a) => {
    const day = fromDbDate(a.date);
    const { convenio, rest } = splitNotes(a.notes);
    const weekday = weekdayName(day);
    return [
      formatBR(day),
      weekday.charAt(0).toUpperCase() + weekday.slice(1),
      a.time,
      a.customerName,
      formatPhone(a.customerPhone),
      a.service,
      convenio,
      STATUS_LABEL[a.status] ?? a.status,
      a.conversationId ? "IA" : "Manual",
      rest,
      createdAtFormat.format(a.createdAt).replace(",", ""),
    ];
  });

  const baseName = `agendamentos_${start}_a_${end}`;
  const body =
    format === "csv" ? buildCsv(HEADER, rows) : buildXlsx("Agendamentos", HEADER, rows, WIDTHS);

  return new NextResponse(new Uint8Array(body), {
    headers: {
      "Content-Type":
        format === "csv"
          ? "text/csv; charset=utf-8"
          : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${baseName}.${format}"`,
      "Cache-Control": "no-store",
    },
  });
}
