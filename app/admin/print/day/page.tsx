"use client";

import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { apiFetch } from "@/lib/api-client";
import { formatPhone } from "@/lib/phone";
import { addDays, formatBR, isValidYmd, nowInBR, weekdayName } from "@/lib/scheduling/dates";
import { allTimes } from "@/lib/settings-shared";
import { useClinicSettings } from "@/lib/use-settings";

interface Appointment {
  id: string;
  customerName: string;
  customerPhone: string;
  service: string;
  date: string;
  time: string;
  status: string;
  notes?: string | null;
}

interface BlockedSlot {
  startTime: string;
  endTime: string;
  reason?: string | null;
}

const STATUS_LABEL: Record<string, string> = {
  PENDING: "Pendente",
  CONFIRMED: "Confirmado",
  COMPLETED: "Concluído",
};

function PrintDay() {
  const router = useRouter();
  const params = useSearchParams();
  const requested = params.get("date") ?? "";
  const date = isValidYmd(requested) ? requested : nowInBR().date;
  const settings = useClinicSettings();

  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [blocked, setBlocked] = useState<BlockedSlot[]>([]);
  const [dayBlocked, setDayBlocked] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    Promise.all([
      apiFetch(`/api/appointments?startDate=${date}&endDate=${date}`).then((r) => (r.ok ? r.json() : [])),
      apiFetch(`/api/blocked-slots?startDate=${date}&endDate=${date}`).then((r) => (r.ok ? r.json() : [])),
      apiFetch(`/api/blocked-dates`).then((r) => (r.ok ? r.json() : { blockedDates: [] })),
    ])
      .then(([apts, slots, days]) => {
        setAppointments((apts as Appointment[]).filter((a) => a.status !== "CANCELLED"));
        setBlocked(slots as BlockedSlot[]);
        const match = (days.blockedDates ?? []).find((d: { date: string }) => d.date === date);
        setDayBlocked(match ? match.reason || "Dia bloqueado" : null);
      })
      .finally(() => setLoading(false));
  }, [date]);

  // Os 7 horários fixos + qualquer horário fora do padrão marcado pelo painel
  const times = Array.from(new Set([...allTimes(settings), ...appointments.map((a) => a.time)])).sort();
  const blockedReason = (time: string) => {
    const slot = blocked.find((s) => time >= s.startTime && time < s.endTime);
    return slot ? slot.reason || "Bloqueado" : null;
  };

  const weekday = weekdayName(date);
  const go = (days: number) => router.replace(`/admin/print/day?date=${addDays(date, days)}`);

  return (
    <div className="min-h-screen bg-white text-gray-900 p-6 print:p-0">
      <div className="max-w-3xl mx-auto">
        <div className="flex items-center justify-between gap-2 mb-6 print:hidden">
          <button onClick={() => router.push("/admin/appointments")} className="text-blue-600 font-medium">
            ← Voltar
          </button>
          <div className="flex gap-2">
            <button onClick={() => go(-1)} className="px-3 py-2 border border-gray-300 rounded-lg text-sm">
              Dia anterior
            </button>
            <button onClick={() => go(1)} className="px-3 py-2 border border-gray-300 rounded-lg text-sm">
              Próximo dia
            </button>
            <button onClick={() => window.print()} className="px-4 py-2 bg-blue-600 text-white rounded-lg text-sm font-medium">
              Imprimir
            </button>
          </div>
        </div>

        <header className="border-b border-gray-300 pb-3 mb-4">
          <p className="text-sm text-gray-600">Clínica Speodonto — Agenda do dia</p>
          <h1 className="text-2xl font-bold">
            {weekday.charAt(0).toUpperCase() + weekday.slice(1)}, {formatBR(date)}
          </h1>
          {!loading && (
            <p className="text-sm text-gray-600 mt-1">
              {appointments.length === 1 ? "1 consulta" : `${appointments.length} consultas`}
            </p>
          )}
        </header>

        {loading ? (
          <p className="text-gray-500">Carregando...</p>
        ) : dayBlocked ? (
          <p className="text-lg font-medium">Sem atendimento: {dayBlocked}</p>
        ) : (
          <table className="w-full text-sm border-collapse">
            <thead>
              <tr className="border-b-2 border-gray-400 text-left">
                <th className="py-2 pr-3 w-16">Horário</th>
                <th className="py-2 pr-3">Paciente</th>
                <th className="py-2 pr-3">Telefone</th>
                <th className="py-2 pr-3">Serviço</th>
                <th className="py-2 pr-3">Atendimento</th>
                <th className="py-2 w-24">Status</th>
              </tr>
            </thead>
            <tbody>
              {times.map((time) => {
                const slotApts = appointments.filter((a) => a.time === time);
                const reason = blockedReason(time);
                if (slotApts.length === 0) {
                  return (
                    <tr key={time} className="border-b border-gray-200">
                      <td className="py-3 pr-3 font-semibold">{time}</td>
                      <td colSpan={5} className="py-3 text-gray-400">
                        {reason ? `Bloqueado — ${reason}` : "Livre"}
                      </td>
                    </tr>
                  );
                }
                return slotApts.map((a) => (
                  <tr key={a.id} className="border-b border-gray-200 align-top">
                    <td className="py-3 pr-3 font-semibold">{time}</td>
                    <td className="py-3 pr-3 font-medium">{a.customerName}</td>
                    <td className="py-3 pr-3 whitespace-nowrap">{formatPhone(a.customerPhone)}</td>
                    <td className="py-3 pr-3">{a.service}</td>
                    <td className="py-3 pr-3">{a.notes?.split("\n")[0] || "—"}</td>
                    <td className="py-3">{STATUS_LABEL[a.status] ?? a.status}</td>
                  </tr>
                ));
              })}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}

export default function PrintDayPage() {
  return (
    <Suspense fallback={null}>
      <PrintDay />
    </Suspense>
  );
}
