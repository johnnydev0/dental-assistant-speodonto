"use client";

import { useEffect, useState } from "react";
import { apiFetch } from "@/lib/api-client";

interface Slot {
  time: string;
  state: "free" | "busy" | "blocked" | "past";
  patient?: string;
  reason?: string;
}

interface DayInfo {
  weekend: boolean;
  dayBlocked: string | null;
  slots: Slot[];
}

/** Horários do dia em botões: livres para escolher; ocupados, bloqueados e passados desabilitados */
export default function SlotPicker({
  date,
  value,
  onChange,
  excludeId,
}: {
  date: string;
  value: string;
  onChange: (time: string) => void;
  excludeId?: string;
}) {
  const [info, setInfo] = useState<DayInfo | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!date) {
      setInfo(null);
      return;
    }
    let alive = true;
    setLoading(true);
    const params = new URLSearchParams({ date, ...(excludeId ? { exclude: excludeId } : {}) });
    apiFetch(`/api/availability?${params}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => alive && setInfo(d))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [date, excludeId]);

  if (!date) return <p className="text-sm text-gray-500">Escolha a data para ver os horários.</p>;
  if (loading || !info) return <p className="text-sm text-gray-500">Carregando horários...</p>;

  return (
    <div className="space-y-2">
      {info.dayBlocked && (
        <p className="text-sm rounded-lg bg-red-50 border border-red-200 text-red-800 px-3 py-2">
          Dia bloqueado: {info.dayBlocked}
        </p>
      )}
      {info.weekend && (
        <p className="text-sm rounded-lg bg-amber-50 border border-amber-200 text-amber-800 px-3 py-2">
          Fim de semana: normalmente não há atendimento.
        </p>
      )}
      <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
        {info.slots.map((slot) => {
          const selected = slot.time === value;
          const disabled = slot.state !== "free" && !selected;
          const hint =
            slot.state === "busy" ? slot.patient : slot.state === "blocked" ? slot.reason || "Bloqueado" : slot.state === "past" ? "Já passou" : "Livre";
          return (
            <button
              key={slot.time}
              type="button"
              disabled={disabled}
              onClick={() => onChange(slot.time)}
              title={hint}
              aria-pressed={selected}
              className={`rounded-lg border px-2 py-2 text-left transition-colors ${
                selected
                  ? "bg-blue-600 border-blue-600 text-white"
                  : disabled
                  ? "bg-gray-50 border-gray-200 text-gray-400 cursor-not-allowed"
                  : "bg-white border-gray-300 text-gray-900 hover:border-blue-500"
              }`}
            >
              <span className="block font-semibold text-sm">{slot.time}</span>
              <span className={`block text-[11px] truncate ${selected ? "text-blue-100" : ""}`}>{hint}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
