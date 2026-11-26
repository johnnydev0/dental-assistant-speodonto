"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowDownTrayIcon,
  CalendarIcon,
  ChatBubbleLeftIcon,
  CheckIcon,
  MagnifyingGlassIcon,
  NoSymbolIcon,
  PlusIcon,
  PrinterIcon,
  UserMinusIcon,
  XMarkIcon,
} from "@heroicons/react/24/outline";
import Layout from "@/components/Layout";
import Card from "@/components/Card";
import Button from "@/components/Button";
import ExportDialog from "@/components/ExportDialog";
import CancelDialog from "@/components/CancelDialog";
import { CardListSkeleton } from "@/components/Skeleton";
import { useToast } from "@/components/Toast";
import { apiFetch } from "@/lib/api-client";
import { formatPhone, telLink, whatsappLink } from "@/lib/phone";
import { addDays, nowInBR } from "@/lib/scheduling/dates";
import { APPOINTMENT_STATUS_COLOR, APPOINTMENT_STATUS_LABEL, splitNotes } from "@/lib/status";

interface Appointment {
  id: string;
  customerName: string;
  customerPhone: string;
  service: string;
  date: string;
  time: string;
  status: string;
  notes?: string | null;
  conversationId?: string | null;
}

interface BlockedTimeSlot {
  id: string;
  date: string;
  startTime: string;
  endTime: string;
  reason?: string;
}

type Period = "today" | "tomorrow" | "week" | "upcoming" | "past" | "custom";
type StatusFilter = "open" | "active" | "COMPLETED" | "NO_SHOW" | "CANCELLED" | "all";

const PERIODS: { value: Period; label: string }[] = [
  { value: "today", label: "Hoje" },
  { value: "tomorrow", label: "Amanhã" },
  { value: "week", label: "7 dias" },
  { value: "upcoming", label: "Próximos 30 dias" },
  { value: "past", label: "Últimos 30 dias" },
  { value: "custom", label: "Datas" },
];

const STATUS_FILTERS: { value: StatusFilter; label: string; query: string }[] = [
  { value: "active", label: "Todas, exceto canceladas", query: "active" },
  { value: "open", label: "A realizar", query: "PENDING,CONFIRMED" },
  { value: "COMPLETED", label: "Concluídas", query: "COMPLETED" },
  { value: "NO_SHOW", label: "Faltas", query: "NO_SHOW" },
  { value: "CANCELLED", label: "Canceladas", query: "CANCELLED" },
  { value: "all", label: "Todas", query: "" },
];

function rangeFor(period: Period, custom: [string, string]): [string, string] {
  const today = nowInBR().date;
  switch (period) {
    case "today":
      return [today, today];
    case "tomorrow":
      return [addDays(today, 1), addDays(today, 1)];
    case "week":
      return [today, addDays(today, 6)];
    case "upcoming":
      return [today, addDays(today, 30)];
    case "past":
      return [addDays(today, -30), addDays(today, -1)];
    default:
      return custom;
  }
}

function dayLabel(key: string, today: string): string {
  const base = new Date(key + "T12:00:00Z").toLocaleDateString("pt-BR", {
    weekday: "long",
    day: "2-digit",
    month: "long",
    timeZone: "UTC",
  });
  if (key === today) return `Hoje · ${base}`;
  if (key === addDays(today, 1)) return `Amanhã · ${base}`;
  return base;
}

export default function AppointmentsPage() {
  const router = useRouter();
  const toast = useToast();
  const today = nowInBR().date;

  const [period, setPeriod] = useState<Period>("upcoming");
  const [custom, setCustom] = useState<[string, string]>([today, addDays(today, 30)]);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("active");
  const [search, setSearch] = useState("");
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [blockedSlots, setBlockedSlots] = useState<BlockedTimeSlot[]>([]);
  const [loading, setLoading] = useState(true);
  const [showExport, setShowExport] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [start, end] = rangeFor(period, custom);
  const descending = period === "past";

  const load = useCallback(async () => {
    if (!start || !end || end < start) return;
    setLoading(true);
    const query = STATUS_FILTERS.find((s) => s.value === statusFilter)?.query ?? "";
    const params = new URLSearchParams({ startDate: start, endDate: end, ...(query ? { status: query } : {}) });
    if (descending) params.set("order", "desc");
    try {
      const [aptRes, slotRes] = await Promise.all([
        apiFetch(`/api/appointments?${params}`),
        apiFetch(`/api/blocked-slots?startDate=${start}&endDate=${end}`),
      ]);
      setAppointments(aptRes.ok ? await aptRes.json() : []);
      setBlockedSlots(slotRes.ok ? await slotRes.json() : []);
    } catch {
      toast("Não foi possível carregar a agenda.", "error");
    } finally {
      setLoading(false);
    }
  }, [start, end, statusFilter, descending, toast]);

  useEffect(() => {
    load();
  }, [load]);

  const [cancelTarget, setCancelTarget] = useState<Appointment | null>(null);

  const setStatus = async (apt: Appointment, status: string, notifyPatient = false) => {
    setBusyId(apt.id);
    const response = await apiFetch(`/api/appointments/${apt.id}`, {
      method: "PATCH",
      body: JSON.stringify({ status, ...(status === "CANCELLED" ? { notifyPatient } : {}) }),
    });
    setBusyId(null);
    if (!response.ok) {
      toast("Não foi possível atualizar.", "error");
      return;
    }
    const data = await response.json();
    toast(`${apt.customerName}: ${APPOINTMENT_STATUS_LABEL[status].toLowerCase()}.`);
    if (data.notified === false) toast("Não foi possível avisar o paciente pelo WhatsApp.", "error");
    load();
  };

  const groups = useMemo(() => {
    const q = search.toLowerCase().trim();
    const digits = q.replace(/\D/g, "");
    const filtered = q
      ? appointments.filter(
          (a) =>
            a.customerName.toLowerCase().includes(q) ||
            a.service.toLowerCase().includes(q) ||
            (digits.length >= 3 && a.customerPhone.includes(digits))
        )
      : appointments;

    const byDay = new Map<string, { appointments: Appointment[]; blocked: BlockedTimeSlot[] }>();
    const bucket = (key: string) => {
      if (!byDay.has(key)) byDay.set(key, { appointments: [], blocked: [] });
      return byDay.get(key)!;
    };
    filtered.forEach((a) => bucket(a.date.slice(0, 10)).appointments.push(a));
    if (!q) blockedSlots.forEach((s) => bucket(s.date.slice(0, 10)).blocked.push(s));

    const keys = Array.from(byDay.keys()).sort();
    if (descending) keys.reverse();
    return keys.map((key) => {
      const day = byDay.get(key)!;
      day.appointments.sort((a, b) => a.time.localeCompare(b.time));
      day.blocked.sort((a, b) => a.startTime.localeCompare(b.startTime));
      return { key, ...day };
    });
  }, [appointments, blockedSlots, search, descending]);

  const total = groups.reduce((n, g) => n + g.appointments.length, 0);

  return (
    <Layout>
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-2xl font-bold text-gray-900">Agenda</h2>
          <div className="flex items-center gap-2">
            <button
              onClick={() => router.push(`/admin/print/day?date=${period === "tomorrow" ? addDays(today, 1) : today}`)}
              className="p-2 rounded-lg border border-gray-300 bg-white text-gray-700"
              title="Imprimir agenda do dia"
              aria-label="Imprimir agenda do dia"
            >
              <PrinterIcon className="h-5 w-5" />
            </button>
            <button
              onClick={() => setShowExport(true)}
              className="flex items-center gap-1 px-3 py-2 rounded-lg border border-gray-300 bg-white text-gray-700 text-sm font-medium"
            >
              <ArrowDownTrayIcon className="h-5 w-5" />
              <span>Exportar</span>
            </button>
            <Button onClick={() => router.push("/admin/appointments/new")} size="sm" className="flex items-center gap-1">
              <PlusIcon className="h-5 w-5" />
              <span>Novo</span>
            </Button>
          </div>
        </div>

        {/* Filtros */}
        <div className="space-y-3">
          <div className="flex gap-2 overflow-x-auto pb-1 -mx-4 px-4 md:mx-0 md:px-0">
            {PERIODS.map((p) => (
              <button
                key={p.value}
                onClick={() => setPeriod(p.value)}
                className={`px-3 py-2 rounded-lg text-sm font-medium whitespace-nowrap border ${
                  period === p.value ? "bg-blue-600 text-white border-blue-600" : "bg-white text-gray-700 border-gray-300"
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
          {period === "custom" && (
            <div className="grid grid-cols-2 gap-3 max-w-md">
              <label className="text-sm text-gray-600">
                De
                <input
                  type="date"
                  value={custom[0]}
                  onChange={(e) => setCustom([e.target.value, custom[1]])}
                  className="mt-1 w-full px-3 py-2 border border-gray-300 rounded-lg bg-white"
                />
              </label>
              <label className="text-sm text-gray-600">
                Até
                <input
                  type="date"
                  value={custom[1]}
                  onChange={(e) => setCustom([custom[0], e.target.value])}
                  className="mt-1 w-full px-3 py-2 border border-gray-300 rounded-lg bg-white"
                />
              </label>
            </div>
          )}
          <div className="grid gap-2 sm:grid-cols-[1fr_auto]">
            <div className="relative">
              <MagnifyingGlassIcon className="absolute left-3 top-1/2 -translate-y-1/2 h-5 w-5 text-gray-400 pointer-events-none" />
              <input
                type="search"
                placeholder="Buscar por nome, telefone ou serviço..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full pl-10 pr-10 py-2 border border-gray-300 rounded-lg text-sm bg-white"
              />
              {search && (
                <button
                  onClick={() => setSearch("")}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400"
                  aria-label="Limpar busca"
                >
                  <XMarkIcon className="h-5 w-5" />
                </button>
              )}
            </div>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
              className="px-3 py-2 border border-gray-300 rounded-lg text-sm bg-white"
              aria-label="Filtrar por status"
            >
              {STATUS_FILTERS.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </select>
          </div>
          {!loading && <p className="text-sm text-gray-500">{total === 1 ? "1 consulta" : `${total} consultas`}</p>}
        </div>

        {/* Lista */}
        {loading ? (
          <CardListSkeleton rows={4} />
        ) : groups.length === 0 ? (
          <Card>
            <div className="text-center py-12">
              <CalendarIcon className="h-14 w-14 text-gray-300 mx-auto mb-3" />
              <p className="text-gray-700 font-medium mb-1">Nenhuma consulta neste período</p>
              <p className="text-sm text-gray-500 mb-5">Mude o período ou o filtro de status.</p>
              <Button onClick={() => router.push("/admin/appointments/new")}>Novo agendamento</Button>
            </div>
          </Card>
        ) : (
          <div className="space-y-6">
            {groups.map((group) => (
              <section key={group.key}>
                <h3 className="text-sm font-semibold text-gray-700 uppercase mb-3 sticky top-14 md:top-0 bg-gray-50 py-2 z-[5]">
                  {dayLabel(group.key, today)}
                </h3>
                <div className="space-y-3">
                  {group.blocked.map((slot) => (
                    <div key={slot.id} className="flex items-center gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3">
                      <NoSymbolIcon className="h-5 w-5 text-red-600" />
                      <p className="text-sm text-red-900">
                        <span className="font-semibold">
                          Bloqueado {slot.startTime}–{slot.endTime}
                        </span>
                        {slot.reason ? ` · ${slot.reason}` : ""}
                      </p>
                    </div>
                  ))}

                  {group.appointments.map((apt) => {
                    const { convenio } = splitNotes(apt.notes);
                    const open = apt.status === "CONFIRMED" || apt.status === "PENDING";
                    const canClose = open && apt.date.slice(0, 10) <= today;
                    return (
                      <Card key={apt.id} className={apt.status === "CANCELLED" ? "opacity-60" : ""}>
                        <Link href={`/admin/appointments/${apt.id}`} className="block space-y-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-lg font-bold text-gray-900">{apt.time}</span>
                            <span className={`px-2 py-1 rounded-full text-xs font-medium ${APPOINTMENT_STATUS_COLOR[apt.status] ?? ""}`}>
                              {APPOINTMENT_STATUS_LABEL[apt.status] ?? apt.status}
                            </span>
                          </div>
                          <p className="font-semibold text-gray-900">{apt.customerName}</p>
                          <p className="text-sm text-gray-600">{apt.service}</p>
                          <div className="flex flex-wrap gap-1.5 pt-1">
                            <span
                              className={`px-2 py-0.5 rounded text-[11px] font-medium ${
                                apt.conversationId ? "bg-purple-100 text-purple-800" : "bg-gray-100 text-gray-700"
                              }`}
                            >
                              {apt.conversationId ? "Bot" : "Painel"}
                            </span>
                            {convenio && (
                              <span className="px-2 py-0.5 rounded text-[11px] font-medium bg-sky-100 text-sky-800">
                                {convenio === "Particular" ? "Particular" : convenio}
                              </span>
                            )}
                          </div>
                        </Link>

                        <div className="flex flex-wrap items-center gap-2 pt-3 mt-3 border-t border-gray-100">
                          <a href={telLink(apt.customerPhone)} className="text-sm text-blue-600 mr-auto">
                            {formatPhone(apt.customerPhone)}
                          </a>
                          <a
                            href={whatsappLink(apt.customerPhone)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="p-2 rounded-lg bg-green-50 text-green-700"
                            title="WhatsApp"
                            aria-label={`WhatsApp de ${apt.customerName}`}
                          >
                            <ChatBubbleLeftIcon className="h-5 w-5" />
                          </a>
                          {canClose && (
                            <>
                              <button
                                onClick={() => setStatus(apt, "COMPLETED")}
                                disabled={busyId === apt.id}
                                className="flex items-center gap-1 px-2.5 py-2 rounded-lg bg-blue-50 text-blue-700 text-xs font-medium"
                              >
                                <CheckIcon className="h-4 w-4" /> Concluído
                              </button>
                              <button
                                onClick={() => setStatus(apt, "NO_SHOW")}
                                disabled={busyId === apt.id}
                                className="flex items-center gap-1 px-2.5 py-2 rounded-lg bg-orange-50 text-orange-700 text-xs font-medium"
                              >
                                <UserMinusIcon className="h-4 w-4" /> Faltou
                              </button>
                            </>
                          )}
                          {open && (
                            <button
                              onClick={() => setCancelTarget(apt)}
                              disabled={busyId === apt.id}
                              className="flex items-center gap-1 px-2.5 py-2 rounded-lg bg-red-50 text-red-700 text-xs font-medium"
                            >
                              <XMarkIcon className="h-4 w-4" /> Cancelar
                            </button>
                          )}
                        </div>
                      </Card>
                    );
                  })}
                </div>
              </section>
            ))}
          </div>
        )}
      </div>
      {showExport && <ExportDialog onClose={() => setShowExport(false)} />}
      {cancelTarget && (
        <CancelDialog
          patient={cancelTarget.customerName}
          onClose={() => setCancelTarget(null)}
          onConfirm={async (notify) => {
            await setStatus(cancelTarget, "CANCELLED", notify);
            setCancelTarget(null);
          }}
        />
      )}
    </Layout>
  );
}
