"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ChevronLeftIcon, ChevronRightIcon, NoSymbolIcon, PlusIcon, XMarkIcon } from "@heroicons/react/24/outline";
import Layout from "@/components/Layout";
import Card from "@/components/Card";
import { Skeleton } from "@/components/Skeleton";
import { useToast } from "@/components/Toast";
import { apiFetch } from "@/lib/api-client";
import { brazilianHolidays } from "@/lib/holidays";
import { addDays, formatBR, nowInBR, weekdayIndex, weekdayName } from "@/lib/scheduling/dates";
import { allTimes } from "@/lib/settings-shared";
import { APPOINTMENT_STATUS_COLOR, APPOINTMENT_STATUS_LABEL } from "@/lib/status";
import { useClinicSettings } from "@/lib/use-settings";

type View = "day" | "week" | "month";

interface Appointment {
  id: string;
  customerName: string;
  service: string;
  date: string;
  time: string;
  status: string;
  conversationId?: string | null;
}
interface BlockedSlot {
  id: string;
  date: string;
  startTime: string;
  endTime: string;
  reason?: string | null;
}
interface BlockedDate {
  id: string;
  date: string;
  reason?: string | null;
}

const MONTHS = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const WEEKDAY_SHORT = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

function mondayOf(day: string) {
  const wd = weekdayIndex(day);
  return addDays(day, wd === 0 ? -6 : 1 - wd);
}
function monthBounds(day: string): [string, string] {
  const [y, m] = day.split("-").map(Number);
  const first = `${y}-${String(m).padStart(2, "0")}-01`;
  const last = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
  return [first, last];
}
function rangeFor(view: View, day: string): [string, string] {
  if (view === "day") return [day, day];
  if (view === "week") {
    const mon = mondayOf(day);
    return [mon, addDays(mon, 6)];
  }
  return monthBounds(day);
}
function plusHour(time: string) {
  const [h, m] = time.split(":").map(Number);
  const total = Math.min(h * 60 + m + 60, 23 * 60 + 59);
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}
function capitalize(text: string) {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

// ---------------------------------------------------------------------------
// Janela de bloqueio
// ---------------------------------------------------------------------------

function BlockDialog({
  initialDate,
  times,
  onClose,
  onDone,
}: {
  initialDate: string;
  times: string[];
  onClose: () => void;
  onDone: () => void;
}) {
  const toast = useToast();
  const [mode, setMode] = useState<"day" | "slots" | "period">("day");
  const [date, setDate] = useState(initialDate);
  const [periodEnd, setPeriodEnd] = useState(addDays(initialDate, 6));
  const [selected, setSelected] = useState<string[]>([]);
  const [reason, setReason] = useState("");
  const [affected, setAffected] = useState<Appointment[] | null>(null);
  const [busy, setBusy] = useState(false);

  const days = () => {
    if (mode !== "period") return [date];
    const list: string[] = [];
    for (let d = date; d <= periodEnd && list.length < 120; d = addDays(d, 1)) list.push(d);
    return list;
  };

  const submit = async () => {
    if (mode === "slots" && selected.length === 0) return toast("Marque pelo menos um horário.", "error");
    if (mode === "period" && periodEnd < date) return toast("A data final deve ser igual ou depois da inicial.", "error");
    setBusy(true);

    // 1º clique: mostra as consultas que ficariam no período bloqueado
    if (affected === null) {
      const end = mode === "period" ? periodEnd : date;
      const res = await apiFetch(`/api/appointments?startDate=${date}&endDate=${end}&status=PENDING,CONFIRMED`);
      const list: Appointment[] = res.ok ? await res.json() : [];
      const hits = mode === "slots" ? list.filter((a) => selected.includes(a.time)) : list;
      if (hits.length > 0) {
        setAffected(hits);
        setBusy(false);
        return;
      }
    }

    let failed = 0;
    if (mode === "slots") {
      for (const t of selected) {
        const r = await apiFetch("/api/blocked-slots", {
          method: "POST",
          body: JSON.stringify({ date, startTime: t, endTime: plusHour(t), reason: reason || null }),
        });
        if (!r.ok) failed++;
      }
    } else {
      for (const d of days()) {
        const r = await apiFetch("/api/blocked-dates", { method: "POST", body: JSON.stringify({ date: d, reason: reason || null }) });
        if (!r.ok && r.status !== 400) failed++; // 400 = já estava bloqueado
      }
    }
    setBusy(false);
    if (failed > 0) toast(`${failed} bloqueio(s) não foram salvos.`, "error");
    else toast("Bloqueio salvo. O bot deixa de oferecer esses horários.");
    onDone();
  };

  return (
    <div className="fixed inset-0 bg-black/50 z-50 flex items-end sm:items-center justify-center p-4" onClick={onClose}>
      <div className="bg-white rounded-xl w-full max-w-md p-5 space-y-4 max-h-[90vh] overflow-y-auto" role="dialog" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between">
          <h3 className="text-lg font-bold text-gray-900">Bloquear agenda</h3>
          <button onClick={onClose} aria-label="Fechar" className="p-1 rounded hover:bg-gray-100">
            <XMarkIcon className="h-5 w-5 text-gray-500" />
          </button>
        </div>

        <div className="grid grid-cols-3 gap-2">
          {(
            [
              ["day", "Dia inteiro"],
              ["slots", "Horários"],
              ["period", "Período"],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              onClick={() => {
                setMode(value);
                setAffected(null);
              }}
              className={`px-3 py-2 rounded-lg text-sm border ${mode === value ? "bg-blue-600 text-white border-blue-600" : "bg-white border-gray-300 text-gray-700"}`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className={mode === "period" ? "grid grid-cols-2 gap-3" : ""}>
          <label className="block text-sm text-gray-700">
            {mode === "period" ? "De" : "Dia"}
            <input
              type="date"
              value={date}
              onChange={(e) => {
                setDate(e.target.value);
                setAffected(null);
              }}
              className="mt-1 w-full px-3 py-2 border border-gray-300 rounded-lg"
            />
          </label>
          {mode === "period" && (
            <label className="block text-sm text-gray-700">
              Até
              <input
                type="date"
                value={periodEnd}
                onChange={(e) => {
                  setPeriodEnd(e.target.value);
                  setAffected(null);
                }}
                className="mt-1 w-full px-3 py-2 border border-gray-300 rounded-lg"
              />
            </label>
          )}
        </div>

        {mode === "slots" && (
          <fieldset>
            <legend className="text-sm text-gray-700 mb-2">Horários a bloquear</legend>
            <div className="grid grid-cols-4 gap-2">
              {times.map((t) => {
                const on = selected.includes(t);
                return (
                  <button
                    key={t}
                    type="button"
                    aria-pressed={on}
                    onClick={() => {
                      setSelected(on ? selected.filter((x) => x !== t) : [...selected, t]);
                      setAffected(null);
                    }}
                    className={`px-2 py-2 rounded-lg text-sm border ${on ? "bg-red-600 text-white border-red-600" : "bg-white border-gray-300"}`}
                  >
                    {t}
                  </button>
                );
              })}
            </div>
          </fieldset>
        )}

        <label className="block text-sm text-gray-700">
          Motivo (opcional)
          <input
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder={mode === "slots" ? "Ex.: reunião, almoço" : "Ex.: feriado, férias"}
            className="mt-1 w-full px-3 py-2 border border-gray-300 rounded-lg"
          />
        </label>

        {affected && (
          <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 space-y-2">
            <p className="font-medium">
              {affected.length === 1 ? "Há 1 consulta marcada" : `Há ${affected.length} consultas marcadas`} nesse período. O bloqueio não
              cancela nem avisa os pacientes:
            </p>
            <ul className="list-disc pl-5">
              {affected.slice(0, 8).map((a) => (
                <li key={a.id}>
                  {formatBR(a.date.slice(0, 10)).slice(0, 5)} {a.time} — {a.customerName}
                </li>
              ))}
            </ul>
          </div>
        )}

        <button
          onClick={submit}
          disabled={busy}
          className="w-full px-4 py-3 rounded-lg bg-red-600 text-white font-medium disabled:opacity-60"
        >
          {busy ? "Salvando..." : affected ? "Bloquear mesmo assim" : "Bloquear"}
        </button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Importar feriados
// ---------------------------------------------------------------------------

function HolidaysDialog({ blocked, onClose, onDone }: { blocked: Set<string>; onClose: () => void; onDone: () => void }) {
  const toast = useToast();
  const today = nowInBR().date;
  const thisYear = Number(today.slice(0, 4));
  const [year, setYear] = useState(thisYear);
  const holidays = useMemo(() => brazilianHolidays(year).filter((h) => h.date >= today), [year, today]);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setPicked(new Set(holidays.filter((h) => !h.optional && !blocked.has(h.date)).map((h) => h.date)));
  }, [holidays, blocked]);

  const submit = async () => {
    setBusy(true);
    let ok = 0;
    for (const h of holidays.filter((x) => picked.has(x.date))) {
      const r = await apiFetch("/api/blocked-dates", { method: "POST", body: JSON.stringify({ date: h.date, reason: h.name }) });
      if (r.ok) ok++;
    }
    setBusy(false);
    toast(ok === 1 ? "1 feriado bloqueado." : `${ok} feriados bloqueados.`);
    onDone();
  };

  return (
    <div className="fixed inset-0 bg-black/50 z-50 flex items-end sm:items-center justify-center p-4" onClick={onClose}>
      <div className="bg-white rounded-xl w-full max-w-md p-5 space-y-4 max-h-[90vh] overflow-y-auto" role="dialog" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between">
          <h3 className="text-lg font-bold text-gray-900">Bloquear feriados</h3>
          <button onClick={onClose} aria-label="Fechar" className="p-1 rounded hover:bg-gray-100">
            <XMarkIcon className="h-5 w-5 text-gray-500" />
          </button>
        </div>
        <div className="flex gap-2">
          {[thisYear, thisYear + 1].map((y) => (
            <button
              key={y}
              onClick={() => setYear(y)}
              className={`px-3 py-1.5 rounded-lg text-sm border ${year === y ? "bg-blue-600 text-white border-blue-600" : "bg-white border-gray-300"}`}
            >
              {y}
            </button>
          ))}
        </div>
        <p className="text-xs text-gray-500">Feriados nacionais. Pontos facultativos vêm desmarcados. Feriados municipais: use “Bloquear”.</p>
        <ul className="divide-y divide-gray-100">
          {holidays.map((h) => {
            const already = blocked.has(h.date);
            return (
              <li key={h.date}>
                <label className={`flex items-center gap-3 py-2 text-sm ${already ? "opacity-50" : ""}`}>
                  <input
                    type="checkbox"
                    disabled={already}
                    checked={already || picked.has(h.date)}
                    onChange={(e) => {
                      const next = new Set(picked);
                      if (e.target.checked) next.add(h.date);
                      else next.delete(h.date);
                      setPicked(next);
                    }}
                    className="h-4 w-4"
                  />
                  <span className="w-24 text-gray-600">
                    {WEEKDAY_SHORT[weekdayIndex(h.date)]}, {formatBR(h.date).slice(0, 5)}
                  </span>
                  <span className="flex-1 text-gray-900">
                    {h.name}
                    {h.optional ? <span className="text-gray-500"> · facultativo</span> : null}
                  </span>
                  {already && <span className="text-xs text-gray-500">bloqueado</span>}
                </label>
              </li>
            );
          })}
        </ul>
        <button
          onClick={submit}
          disabled={busy || picked.size === 0}
          className="w-full px-4 py-3 rounded-lg bg-blue-600 text-white font-medium disabled:opacity-50"
        >
          {busy ? "Salvando..." : `Bloquear ${picked.size} ${picked.size === 1 ? "dia" : "dias"}`}
        </button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Página
// ---------------------------------------------------------------------------

export default function CalendarPage() {
  const toast = useToast();
  const settings = useClinicSettings();
  const times = allTimes(settings);
  const today = nowInBR().date;

  const [view, setView] = useState<View>("week");
  const [cursor, setCursor] = useState(today);
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [slots, setSlots] = useState<BlockedSlot[]>([]);
  const [blockedDates, setBlockedDates] = useState<BlockedDate[]>([]);
  const [loading, setLoading] = useState(true);
  const [blockOpen, setBlockOpen] = useState(false);
  const [holidaysOpen, setHolidaysOpen] = useState(false);

  // No celular começa no dia; no computador, na semana
  useEffect(() => {
    if (window.matchMedia("(max-width: 767px)").matches) setView("day");
  }, []);

  const [start, end] = rangeFor(view, cursor);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [a, s, d] = await Promise.all([
        apiFetch(`/api/appointments?startDate=${start}&endDate=${end}&status=active`),
        apiFetch(`/api/blocked-slots?startDate=${start}&endDate=${end}`),
        apiFetch("/api/blocked-dates"),
      ]);
      setAppointments(a.ok ? await a.json() : []);
      setSlots(s.ok ? await s.json() : []);
      setBlockedDates(d.ok ? (await d.json()).blockedDates ?? [] : []);
    } finally {
      setLoading(false);
    }
  }, [start, end]);

  useEffect(() => {
    load();
  }, [load]);

  const blockedDayMap = useMemo(() => new Map(blockedDates.map((b) => [b.date, b])), [blockedDates]);
  const blockedDaySet = useMemo(() => new Set(blockedDates.map((b) => b.date)), [blockedDates]);
  const aptsOn = (day: string) => appointments.filter((a) => a.date.slice(0, 10) === day).sort((x, y) => x.time.localeCompare(y.time));
  const slotBlock = (day: string, time: string) => slots.find((s) => s.date.slice(0, 10) === day && time >= s.startTime && time < s.endTime);

  const step = (dir: number) => {
    if (view === "day") {
      let d = addDays(cursor, dir);
      while ([0, 6].includes(weekdayIndex(d))) d = addDays(d, dir);
      setCursor(d);
    } else if (view === "week") setCursor(addDays(cursor, 7 * dir));
    else {
      const [y, m] = cursor.split("-").map(Number);
      setCursor(new Date(Date.UTC(y, m - 1 + dir, 1)).toISOString().slice(0, 10));
    }
  };

  const unblockDay = async (b: BlockedDate) => {
    if (!confirm(`Desbloquear ${formatBR(b.date)}${b.reason ? ` (${b.reason})` : ""}?`)) return;
    const r = await apiFetch(`/api/blocked-dates?id=${b.id}`, { method: "DELETE" });
    toast(r.ok ? "Dia desbloqueado." : "Não foi possível desbloquear.", r.ok ? "success" : "error");
    load();
  };
  const unblockSlot = async (s: BlockedSlot) => {
    const r = await apiFetch(`/api/blocked-slots/${s.id}`, { method: "DELETE" });
    toast(r.ok ? "Horário desbloqueado." : "Não foi possível desbloquear.", r.ok ? "success" : "error");
    load();
  };

  const title =
    view === "day"
      ? `${capitalize(weekdayName(cursor))}, ${formatBR(cursor)}`
      : view === "week"
      ? `${formatBR(start).slice(0, 5)} a ${formatBR(end)}`
      : `${capitalize(MONTHS[Number(cursor.slice(5, 7)) - 1])} de ${cursor.slice(0, 4)}`;

  // Semana: seg–sex, e sáb/dom só se tiverem consultas
  const weekDays = useMemo(() => {
    if (view !== "week") return [];
    const list: string[] = [];
    for (let d = start; d <= end; d = addDays(d, 1)) {
      const wd = weekdayIndex(d);
      if (wd >= 1 && wd <= 5) list.push(d);
      else if (appointments.some((a) => a.date.slice(0, 10) === d)) list.push(d);
    }
    return list;
  }, [view, start, end, appointments]);

  const rowTimes = Array.from(new Set([...times, ...appointments.map((a) => a.time)])).sort();

  return (
    <Layout wide>
      <div className="space-y-4">
        {/* Barra de controle */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1">
            <button onClick={() => step(-1)} className="p-2 rounded-lg border border-gray-300 bg-white" aria-label="Anterior">
              <ChevronLeftIcon className="h-5 w-5" />
            </button>
            <button onClick={() => setCursor(today)} className="px-3 py-2 rounded-lg border border-gray-300 bg-white text-sm">
              Hoje
            </button>
            <button onClick={() => step(1)} className="p-2 rounded-lg border border-gray-300 bg-white" aria-label="Próximo">
              <ChevronRightIcon className="h-5 w-5" />
            </button>
          </div>
          <h2 className="text-lg font-bold text-gray-900 mr-auto">{title}</h2>
          <div className="flex rounded-lg border border-gray-300 bg-white overflow-hidden" role="tablist">
            {(
              [
                ["day", "Dia"],
                ["week", "Semana"],
                ["month", "Mês"],
              ] as const
            ).map(([v, label]) => (
              <button
                key={v}
                role="tab"
                aria-selected={view === v}
                onClick={() => setView(v)}
                className={`px-3 py-2 text-sm ${view === v ? "bg-blue-600 text-white" : "text-gray-700"}`}
              >
                {label}
              </button>
            ))}
          </div>
          <button onClick={() => setBlockOpen(true)} className="flex items-center gap-1 px-3 py-2 rounded-lg bg-red-50 text-red-700 text-sm font-medium">
            <NoSymbolIcon className="h-4 w-4" /> Bloquear
          </button>
          <button onClick={() => setHolidaysOpen(true)} className="px-3 py-2 rounded-lg border border-gray-300 bg-white text-sm">
            Feriados
          </button>
        </div>

        {loading && appointments.length === 0 ? (
          <Skeleton className="h-96" />
        ) : view === "day" ? (
          // ------------------------------- DIA -------------------------------
          <div className="space-y-2 max-w-2xl">
            {blockedDayMap.get(cursor) && (
              <div className="flex items-center justify-between rounded-lg border border-red-200 bg-red-50 px-4 py-3">
                <p className="text-sm text-red-900">
                  <span className="font-semibold">Dia bloqueado</span>
                  {blockedDayMap.get(cursor)!.reason ? ` · ${blockedDayMap.get(cursor)!.reason}` : ""}
                </p>
                <button onClick={() => unblockDay(blockedDayMap.get(cursor)!)} className="text-sm text-red-700 underline">
                  Desbloquear
                </button>
              </div>
            )}
            {[0, 6].includes(weekdayIndex(cursor)) && <p className="text-sm text-gray-500">Fim de semana.</p>}
            {rowTimes.map((time) => {
              const apts = aptsOn(cursor).filter((a) => a.time === time);
              const block = slotBlock(cursor, time);
              const past = cursor < today || (cursor === today && time <= nowInBR().time);
              if (apts.length > 0)
                return apts.map((a) => (
                  <Link
                    key={a.id}
                    href={`/admin/appointments/${a.id}`}
                    className="flex items-center gap-3 px-4 py-3 rounded-lg bg-white border border-gray-200 shadow-sm hover:border-blue-400"
                  >
                    <span className="font-semibold w-12">{time}</span>
                    <div className="flex-1 min-w-0">
                      <p className="font-medium text-gray-900 truncate">{a.customerName}</p>
                      <p className="text-sm text-gray-600 truncate">{a.service}</p>
                    </div>
                    <span className={`px-2 py-0.5 rounded-full text-xs ${APPOINTMENT_STATUS_COLOR[a.status] ?? ""}`}>
                      {APPOINTMENT_STATUS_LABEL[a.status] ?? a.status}
                    </span>
                  </Link>
                ));
              if (block)
                return (
                  <div key={time} className="flex items-center gap-3 px-4 py-3 rounded-lg border border-red-200 bg-red-50">
                    <span className="font-semibold w-12 text-red-900">{time}</span>
                    <span className="flex-1 text-sm text-red-800">Bloqueado{block.reason ? ` · ${block.reason}` : ""}</span>
                    <button onClick={() => unblockSlot(block)} className="text-sm text-red-700 underline">
                      Desbloquear
                    </button>
                  </div>
                );
              return (
                <div
                  key={time}
                  className={`flex items-center gap-3 px-4 py-3 rounded-lg border border-dashed border-gray-300 ${past ? "opacity-50" : ""}`}
                >
                  <span className="font-semibold w-12 text-gray-700">{time}</span>
                  <span className="flex-1 text-sm text-gray-500">Livre</span>
                  {!past && !blockedDayMap.get(cursor) && (
                    <Link href={`/admin/appointments/new?date=${cursor}&time=${time}`} className="flex items-center gap-1 text-sm text-blue-600 font-medium">
                      <PlusIcon className="h-4 w-4" /> Agendar
                    </Link>
                  )}
                </div>
              );
            })}
          </div>
        ) : view === "week" ? (
          // ------------------------------ SEMANA ------------------------------
          <Card className="p-0 overflow-x-auto">
            <table className="w-full min-w-[640px] table-fixed text-sm">
              <thead>
                <tr className="border-b border-gray-200">
                  <th className="w-16" />
                  {weekDays.map((d) => {
                    const b = blockedDayMap.get(d);
                    return (
                      <th key={d} className={`py-2 px-1 font-medium text-center ${d === today ? "text-blue-700" : "text-gray-700"}`}>
                        <button onClick={() => { setCursor(d); setView("day"); }} className="hover:underline">
                          {WEEKDAY_SHORT[weekdayIndex(d)]} {formatBR(d).slice(0, 5)}
                        </button>
                        {b && <p className="text-[11px] text-red-600 font-normal truncate">{b.reason || "Bloqueado"}</p>}
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody>
                {rowTimes.map((time) => (
                  <tr key={time} className="border-b border-gray-100">
                    <td className="py-1 px-2 text-gray-500 font-medium align-top">{time}</td>
                    {weekDays.map((d) => {
                      const apts = aptsOn(d).filter((a) => a.time === time);
                      const dayBlocked = blockedDayMap.get(d);
                      const block = slotBlock(d, time);
                      const past = d < today || (d === today && time <= nowInBR().time);
                      const weekend = [0, 6].includes(weekdayIndex(d));
                      return (
                        <td key={d} className={`p-1 align-top h-14 ${d === today ? "bg-blue-50/40" : ""}`}>
                          {apts.length > 0 ? (
                            apts.map((a) => (
                              <Link
                                key={a.id}
                                href={`/admin/appointments/${a.id}`}
                                title={`${a.customerName} · ${a.service}`}
                                className={`block rounded-md px-2 py-1 text-xs border hover:ring-1 hover:ring-blue-400 ${
                                  a.status === "COMPLETED"
                                    ? "bg-blue-50 border-blue-200"
                                    : a.status === "NO_SHOW"
                                    ? "bg-orange-50 border-orange-200"
                                    : "bg-green-50 border-green-200"
                                }`}
                              >
                                <span className="block font-medium text-gray-900 truncate">{a.customerName}</span>
                                <span className="block text-gray-600 truncate">{a.service}</span>
                              </Link>
                            ))
                          ) : dayBlocked || block ? (
                            <div className="h-full rounded-md bg-red-50 border border-red-100 text-[11px] text-red-700 px-2 py-1 truncate">
                              {block?.reason || (block ? "Bloqueado" : "")}
                            </div>
                          ) : past || weekend ? (
                            <div className="h-full rounded-md bg-gray-50" />
                          ) : (
                            <Link
                              href={`/admin/appointments/new?date=${d}&time=${time}`}
                              className="flex h-full items-center justify-center rounded-md border border-dashed border-transparent text-gray-300 hover:border-blue-300 hover:text-blue-600"
                              aria-label={`Agendar ${formatBR(d)} às ${time}`}
                            >
                              <PlusIcon className="h-4 w-4" />
                            </Link>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        ) : (
          // ------------------------------- MÊS -------------------------------
          <Card className="p-3">
            <div className="grid grid-cols-7 gap-1 mb-1">
              {["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"].map((d) => (
                <div key={d} className="text-center text-xs font-semibold text-gray-500 py-1">
                  {d}
                </div>
              ))}
            </div>
            <div className="grid grid-cols-7 gap-1">
              {Array.from({ length: (weekdayIndex(start) + 6) % 7 }).map((_, i) => (
                <div key={`pad-${i}`} />
              ))}
              {(() => {
                const cells = [];
                for (let d = start; d <= end; d = addDays(d, 1)) {
                  const count = aptsOn(d).length;
                  const b = blockedDayMap.get(d);
                  const weekend = [0, 6].includes(weekdayIndex(d));
                  const day = d;
                  cells.push(
                    <button
                      key={d}
                      onClick={() => {
                        setCursor(day);
                        setView("day");
                      }}
                      className={`min-h-[4.5rem] rounded-lg border p-1.5 text-left align-top transition-colors ${
                        b ? "bg-red-50 border-red-200" : weekend ? "bg-gray-50 border-gray-100" : "bg-white border-gray-200 hover:border-blue-400"
                      } ${d === today ? "ring-2 ring-blue-500" : ""}`}
                    >
                      <span className={`text-sm font-medium ${d === today ? "text-blue-700" : weekend ? "text-gray-400" : "text-gray-800"}`}>
                        {Number(d.slice(8))}
                      </span>
                      {b ? (
                        <span className="block text-[11px] text-red-700 leading-tight mt-1 line-clamp-2">{b.reason || "Bloqueado"}</span>
                      ) : count > 0 ? (
                        <span className="block mt-1 text-xs font-medium text-green-700">
                          {count} {count === 1 ? "consulta" : "consultas"}
                        </span>
                      ) : null}
                    </button>
                  );
                }
                return cells;
              })()}
            </div>
          </Card>
        )}
      </div>

      {blockOpen && (
        <BlockDialog
          initialDate={cursor < today ? today : cursor}
          times={times}
          onClose={() => setBlockOpen(false)}
          onDone={() => {
            setBlockOpen(false);
            load();
          }}
        />
      )}
      {holidaysOpen && (
        <HolidaysDialog
          blocked={blockedDaySet}
          onClose={() => setHolidaysOpen(false)}
          onDone={() => {
            setHolidaysOpen(false);
            load();
          }}
        />
      )}
    </Layout>
  );
}
