"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  ChatBubbleLeftEllipsisIcon,
  ChevronRightIcon,
  DocumentPlusIcon,
  PlusIcon,
  PrinterIcon,
} from "@heroicons/react/24/outline";
import Layout from "@/components/Layout";
import Card from "@/components/Card";
import { Skeleton } from "@/components/Skeleton";
import { apiFetch } from "@/lib/api-client";
import { formatPhone } from "@/lib/phone";
import { formatBR, weekdayName } from "@/lib/scheduling/dates";
import { APPOINTMENT_STATUS_COLOR, APPOINTMENT_STATUS_LABEL } from "@/lib/status";

interface TodayData {
  today: string;
  now: string;
  weekend: boolean;
  timeline: {
    time: string;
    past: boolean;
    blocked: string | null;
    appointments: { id: string; customerName: string; service: string; status: string; fromBot: boolean }[];
  }[];
  indicators: { today: number; week: number; occupancy: number; botBookedWeek: number };
  waiting: { conversationId: string; phoneNumber: string; name: string | null; lastMessage: string; since: string }[];
  next: { id: string; customerName: string; service: string; date: string; time: string; status: string }[];
}

function greeting(time: string) {
  const hour = Number(time.slice(0, 2));
  return hour < 12 ? "Bom dia" : hour < 18 ? "Boa tarde" : "Boa noite";
}

function Indicator({ value, label, hint }: { value: string | number; label: string; hint?: string }) {
  return (
    <Card>
      <p className="text-2xl font-bold text-gray-900">{value}</p>
      <p className="text-sm text-gray-600">{label}</p>
      {hint && <p className="text-xs text-gray-400 mt-0.5">{hint}</p>}
    </Card>
  );
}

export default function AdminDashboard() {
  const [data, setData] = useState<TodayData | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    const load = () =>
      apiFetch("/api/dashboard/today")
        .then((r) => (r.ok ? r.json() : Promise.reject()))
        .then(setData)
        .catch(() => setError(true));
    load();
    const timer = setInterval(load, 60_000);
    return () => clearInterval(timer);
  }, []);

  if (error && !data) {
    return (
      <Layout>
        <Card>
          <p className="text-center text-gray-600 py-8">Não foi possível carregar o painel. Recarregue a página.</p>
        </Card>
      </Layout>
    );
  }

  if (!data) {
    return (
      <Layout>
        <div className="space-y-4" aria-busy="true">
          <Skeleton className="h-8 w-64" />
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            {[0, 1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-20" />
            ))}
          </div>
          <Skeleton className="h-72" />
        </div>
      </Layout>
    );
  }

  const weekday = weekdayName(data.today);
  const nextSlot = data.timeline.find((s) => !s.past && s.appointments.length > 0);

  return (
    <Layout>
      <div className="space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-2xl font-bold text-gray-900">{greeting(data.now)}!</h2>
            <p className="text-gray-600">
              {weekday.charAt(0).toUpperCase() + weekday.slice(1)}, {formatBR(data.today)}
            </p>
          </div>
          <div className="flex gap-2">
            <Link
              href="/admin/print/day"
              className="flex items-center gap-1 px-3 py-2 rounded-lg border border-gray-300 bg-white text-sm text-gray-700"
            >
              <PrinterIcon className="h-5 w-5" /> Imprimir dia
            </Link>
            <Link
              href="/admin/appointments/new"
              className="flex items-center gap-1 px-3 py-2 rounded-lg bg-blue-600 text-white text-sm font-medium"
            >
              <PlusIcon className="h-5 w-5" /> Nova consulta
            </Link>
          </div>
        </div>

        {data.waiting.length > 0 && (
          <section className="rounded-lg border border-amber-300 bg-amber-50 p-4">
            <div className="flex items-center gap-2 mb-3">
              <ChatBubbleLeftEllipsisIcon className="h-5 w-5 text-amber-700" />
              <h3 className="font-semibold text-amber-900">
                {data.waiting.length === 1 ? "1 paciente aguardando atendente" : `${data.waiting.length} pacientes aguardando atendente`}
              </h3>
            </div>
            <ul className="space-y-2">
              {data.waiting.map((w) => (
                <li key={w.conversationId}>
                  <Link
                    href={`/admin/conversations/${w.conversationId}`}
                    className="flex items-center justify-between gap-3 rounded-lg bg-white border border-amber-200 px-3 py-2 hover:border-amber-400"
                  >
                    <div className="min-w-0">
                      <p className="font-medium text-gray-900 truncate">{w.name || formatPhone(w.phoneNumber)}</p>
                      <p className="text-sm text-gray-600 truncate">{w.lastMessage}</p>
                    </div>
                    <ChevronRightIcon className="h-5 w-5 text-gray-400 shrink-0" />
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}

        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <Indicator value={data.indicators.today} label="Consultas hoje" />
          <Indicator value={data.indicators.week} label="Próximos 7 dias" />
          <Indicator value={`${data.indicators.occupancy}%`} label="Ocupação" hint="horários dos próximos 7 dias" />
          <Indicator value={data.indicators.botBookedWeek} label="Agendadas pelo bot" hint="últimos 7 dias" />
        </div>

        <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
          <section>
            <h3 className="text-lg font-semibold text-gray-900 mb-3">Agenda de hoje</h3>
            {data.weekend ? (
              <Card>
                <p className="text-gray-600 text-center py-6">Fim de semana — sem atendimento.</p>
              </Card>
            ) : (
              <ol className="relative border-l-2 border-gray-200 ml-3 space-y-3">
                {data.timeline.map((slot) => {
                  const isNext = nextSlot?.time === slot.time;
                  return (
                    <li key={slot.time} className="ml-5">
                      <span
                        className={`absolute -left-[9px] mt-3 h-4 w-4 rounded-full border-2 border-white ${
                          slot.appointments.length > 0 ? (slot.past ? "bg-gray-400" : "bg-blue-600") : slot.blocked ? "bg-red-300" : "bg-gray-200"
                        }`}
                        aria-hidden
                      />
                      {slot.appointments.length === 0 ? (
                        <div className={`flex items-center gap-3 px-4 py-3 rounded-lg border border-dashed ${slot.past ? "opacity-50" : ""} ${slot.blocked ? "border-red-200 bg-red-50" : "border-gray-300"}`}>
                          <span className="font-semibold text-gray-700 w-12">{slot.time}</span>
                          <span className={`text-sm ${slot.blocked ? "text-red-700" : "text-gray-500"}`}>
                            {slot.blocked ? `Bloqueado · ${slot.blocked}` : slot.past ? "Livre" : "Livre"}
                          </span>
                          {!slot.blocked && !slot.past && (
                            <Link href={`/admin/appointments/new?date=${data.today}&time=${slot.time}`} className="ml-auto text-sm text-blue-600 font-medium">
                              Agendar
                            </Link>
                          )}
                        </div>
                      ) : (
                        slot.appointments.map((a) => (
                          <Link
                            key={a.id}
                            href={`/admin/appointments/${a.id}`}
                            className={`flex items-center gap-3 px-4 py-3 rounded-lg bg-white border shadow-sm hover:border-blue-400 ${
                              isNext ? "border-blue-500 ring-1 ring-blue-500" : "border-gray-200"
                            } ${slot.past ? "opacity-70" : ""}`}
                          >
                            <span className="font-semibold text-gray-900 w-12">{slot.time}</span>
                            <div className="min-w-0 flex-1">
                              <p className="font-medium text-gray-900 truncate">{a.customerName}</p>
                              <p className="text-sm text-gray-600 truncate">
                                {a.service}
                                {a.fromBot ? " · via bot" : ""}
                              </p>
                            </div>
                            <span className={`px-2 py-0.5 rounded-full text-xs font-medium shrink-0 ${APPOINTMENT_STATUS_COLOR[a.status] ?? ""}`}>
                              {isNext ? "Próxima" : APPOINTMENT_STATUS_LABEL[a.status] ?? a.status}
                            </span>
                          </Link>
                        ))
                      )}
                    </li>
                  );
                })}
              </ol>
            )}
          </section>

          <aside className="space-y-6">
            <section>
              <h3 className="text-lg font-semibold text-gray-900 mb-3">Próximos dias</h3>
              {data.next.length === 0 ? (
                <Card>
                  <p className="text-sm text-gray-500 text-center py-4">Nenhuma consulta marcada.</p>
                </Card>
              ) : (
                <Card className="p-0 divide-y divide-gray-100">
                  {data.next.map((a) => (
                    <Link key={a.id} href={`/admin/appointments/${a.id}`} className="block px-4 py-3 hover:bg-gray-50">
                      <p className="text-xs text-gray-500">
                        {weekdayName(a.date).slice(0, 3)}, {formatBR(a.date).slice(0, 5)} às {a.time}
                      </p>
                      <p className="font-medium text-gray-900">{a.customerName}</p>
                      <p className="text-sm text-gray-600">{a.service}</p>
                    </Link>
                  ))}
                  <Link href="/admin/appointments" className="block px-4 py-3 text-sm text-blue-600 font-medium">
                    Ver agenda completa →
                  </Link>
                </Card>
              )}
            </section>
            <Link href="/admin/prescriptions/new" className="flex items-center gap-3 rounded-lg border border-gray-200 bg-white px-4 py-3 hover:border-blue-400">
              <DocumentPlusIcon className="h-6 w-6 text-green-600" />
              <span className="font-medium text-gray-900">Nova receita</span>
            </Link>
          </aside>
        </div>
      </div>
    </Layout>
  );
}
