"use client";

import { useState } from "react";
import { ArrowDownTrayIcon, XMarkIcon } from "@heroicons/react/24/outline";
import { apiFetch } from "@/lib/api-client";
import { addDays, nowInBR } from "@/lib/scheduling/dates";

type Period = "this_month" | "next_month" | "next_30" | "last_30" | "custom";

function monthRange(offset: number): [string, string] {
  const today = nowInBR().date;
  const [y, m] = today.split("-").map(Number);
  const first = new Date(Date.UTC(y, m - 1 + offset, 1));
  const last = new Date(Date.UTC(y, m + offset, 0));
  return [first.toISOString().slice(0, 10), last.toISOString().slice(0, 10)];
}

function rangeFor(period: Period, custom: [string, string]): [string, string] {
  const today = nowInBR().date;
  switch (period) {
    case "this_month":
      return monthRange(0);
    case "next_month":
      return monthRange(1);
    case "next_30":
      return [today, addDays(today, 30)];
    case "last_30":
      return [addDays(today, -30), today];
    default:
      return custom;
  }
}

const PERIODS: { value: Period; label: string }[] = [
  { value: "this_month", label: "Este mês" },
  { value: "next_month", label: "Próximo mês" },
  { value: "next_30", label: "Próximos 30 dias" },
  { value: "last_30", label: "Últimos 30 dias" },
  { value: "custom", label: "Escolher datas" },
];

const STATUSES = [
  { value: "active", label: "Todas, exceto canceladas" },
  { value: "confirmed", label: "Só a realizar (confirmadas/pendentes)" },
  { value: "completed", label: "Só concluídas" },
  { value: "no_show", label: "Só faltas" },
  { value: "cancelled", label: "Só canceladas" },
  { value: "all", label: "Todas, inclusive canceladas" },
];

export default function ExportDialog({ onClose }: { onClose: () => void }) {
  const today = nowInBR().date;
  const [period, setPeriod] = useState<Period>("this_month");
  const [custom, setCustom] = useState<[string, string]>([today, addDays(today, 30)]);
  const [status, setStatus] = useState("active");
  const [format, setFormat] = useState<"xlsx" | "csv">("xlsx");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const download = async () => {
    const [start, end] = rangeFor(period, custom);
    if (!start || !end || end < start) {
      setError("Escolha uma data final igual ou depois da inicial.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const params = new URLSearchParams({ start, end, status, format });
      const response = await apiFetch(`/api/appointments/export?${params}`);
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data.error || "Não foi possível exportar.");
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `agendamentos_${start}_a_${end}.${format}`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível exportar.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/50 flex items-end sm:items-center justify-center z-50 p-4" onClick={onClose}>
      <div
        className="bg-white rounded-xl w-full max-w-md p-5 space-y-4"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-labelledby="export-title"
      >
        <div className="flex items-center justify-between">
          <h3 id="export-title" className="text-lg font-bold text-gray-900">
            Exportar agendamentos
          </h3>
          <button onClick={onClose} className="p-1 rounded hover:bg-gray-100" aria-label="Fechar">
            <XMarkIcon className="h-5 w-5 text-gray-500" />
          </button>
        </div>

        <fieldset>
          <legend className="text-sm font-medium text-gray-700 mb-2">Período</legend>
          <div className="flex flex-wrap gap-2">
            {PERIODS.map((p) => (
              <button
                key={p.value}
                type="button"
                onClick={() => setPeriod(p.value)}
                className={`px-3 py-1.5 rounded-lg text-sm border ${
                  period === p.value ? "bg-blue-600 text-white border-blue-600" : "bg-white text-gray-700 border-gray-300"
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
          {period === "custom" && (
            <div className="grid grid-cols-2 gap-3 mt-3">
              <label className="text-sm text-gray-600">
                De
                <input
                  type="date"
                  value={custom[0]}
                  onChange={(e) => setCustom([e.target.value, custom[1]])}
                  className="mt-1 w-full px-3 py-2 border border-gray-300 rounded-lg"
                />
              </label>
              <label className="text-sm text-gray-600">
                Até
                <input
                  type="date"
                  value={custom[1]}
                  onChange={(e) => setCustom([custom[0], e.target.value])}
                  className="mt-1 w-full px-3 py-2 border border-gray-300 rounded-lg"
                />
              </label>
            </div>
          )}
        </fieldset>

        <label className="block text-sm font-medium text-gray-700">
          Quais consultas
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            className="mt-2 w-full px-3 py-2 border border-gray-300 rounded-lg bg-white font-normal"
          >
            {STATUSES.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </select>
        </label>

        <fieldset>
          <legend className="text-sm font-medium text-gray-700 mb-2">Formato</legend>
          <div className="grid grid-cols-2 gap-2">
            {(["xlsx", "csv"] as const).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setFormat(f)}
                className={`px-3 py-2 rounded-lg text-sm border ${
                  format === f ? "bg-blue-600 text-white border-blue-600" : "bg-white text-gray-700 border-gray-300"
                }`}
              >
                {f === "xlsx" ? "Excel (.xlsx)" : "CSV"}
              </button>
            ))}
          </div>
        </fieldset>

        {error && <p className="text-sm text-red-600">{error}</p>}

        <button
          onClick={download}
          disabled={busy}
          className="w-full flex items-center justify-center gap-2 px-4 py-3 rounded-lg bg-blue-600 text-white font-medium disabled:opacity-60"
        >
          <ArrowDownTrayIcon className="h-5 w-5" />
          {busy ? "Gerando arquivo..." : "Baixar"}
        </button>
      </div>
    </div>
  );
}
