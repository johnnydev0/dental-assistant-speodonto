"use client";

import { useEffect, useMemo, useState } from "react";
import { PlusIcon, XMarkIcon } from "@heroicons/react/24/outline";
import Layout from "@/components/Layout";
import Card from "@/components/Card";
import { apiFetch } from "@/lib/api-client";
import { formatPhone, normalizePhone } from "@/lib/phone";
import { DEFAULT_SETTINGS, type ClinicSettings } from "@/lib/settings-shared";

function ListEditor({
  items,
  onChange,
  placeholder,
  inputType = "text",
  searchable = false,
  sort = false,
}: {
  items: string[];
  onChange: (items: string[]) => void;
  placeholder: string;
  inputType?: "text" | "time";
  searchable?: boolean;
  sort?: boolean;
}) {
  const [draft, setDraft] = useState("");
  const [query, setQuery] = useState("");

  const add = () => {
    const value = draft.trim();
    if (!value) return;
    if (items.some((i) => i.toLowerCase() === value.toLowerCase())) {
      setDraft("");
      return;
    }
    const next = [...items, value];
    onChange(sort ? next.sort() : next);
    setDraft("");
  };

  const visible = query ? items.filter((i) => i.toLowerCase().includes(query.toLowerCase())) : items;

  return (
    <div className="space-y-3">
      <div className="flex gap-2">
        <input
          type={inputType}
          value={draft}
          onChange={(e) => setDraft(inputType === "text" ? e.target.value : e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              add();
            }
          }}
          placeholder={placeholder}
          className="flex-1 min-w-0 px-3 py-2 border border-gray-300 rounded-lg text-sm"
        />
        <button
          type="button"
          onClick={add}
          className="flex items-center gap-1 px-3 py-2 rounded-lg bg-blue-600 text-white text-sm font-medium"
        >
          <PlusIcon className="h-4 w-4" />
          Adicionar
        </button>
      </div>
      {searchable && items.length > 8 && (
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Filtrar..."
          className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm bg-gray-50"
        />
      )}
      {visible.length === 0 ? (
        <p className="text-sm text-gray-500">{items.length === 0 ? "Nenhum item." : "Nada encontrado."}</p>
      ) : (
        <ul className="flex flex-wrap gap-2">
          {visible.map((item) => (
            <li key={item} className="flex items-center gap-1 pl-3 pr-1 py-1 rounded-full bg-gray-100 text-sm text-gray-800">
              <span>{item}</span>
              <button
                type="button"
                onClick={() => onChange(items.filter((i) => i !== item))}
                className="p-0.5 rounded-full hover:bg-gray-200"
                aria-label={`Remover ${item}`}
              >
                <XMarkIcon className="h-4 w-4 text-gray-500" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default function SettingsPage() {
  const [saved, setSaved] = useState<ClinicSettings | null>(null);
  const [form, setForm] = useState<ClinicSettings>(DEFAULT_SETTINGS);
  const [phoneDraft, setPhoneDraft] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ kind: "ok" | "error"; text: string } | null>(null);

  useEffect(() => {
    apiFetch("/api/settings")
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((data: ClinicSettings) => {
        setSaved(data);
        setForm(data);
        setPhoneDraft(formatPhone(data.attendantPhone));
      })
      .catch(() => setMessage({ kind: "error", text: "Não foi possível carregar as configurações." }))
      .finally(() => setLoading(false));
  }, []);

  const dirty = useMemo(() => saved !== null && JSON.stringify(saved) !== JSON.stringify(form), [saved, form]);
  const set = <K extends keyof ClinicSettings>(key: K, value: ClinicSettings[K]) => {
    setForm((f) => ({ ...f, [key]: value }));
    setMessage(null);
  };

  const save = async () => {
    setSaving(true);
    setMessage(null);
    try {
      const response = await apiFetch("/api/settings", { method: "PUT", body: JSON.stringify(form) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Erro ao salvar");
      setSaved(data);
      setForm(data);
      setPhoneDraft(formatPhone(data.attendantPhone));
      setMessage({ kind: "ok", text: "Configurações salvas. O bot passa a usar em até 30 segundos." });
    } catch (err) {
      setMessage({ kind: "error", text: err instanceof Error ? err.message : "Erro ao salvar" });
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <Layout>
        <div className="flex items-center justify-center py-20">
          <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-blue-600" />
        </div>
      </Layout>
    );
  }

  return (
    <Layout>
      <div className="space-y-4 pb-24">
        <div>
          <h2 className="text-2xl font-bold text-gray-900">Configurações</h2>
          <p className="text-sm text-gray-600 mt-1">Valem para o bot do WhatsApp e para o painel.</p>
        </div>

        <Card>
          <h3 className="font-semibold text-gray-900">Convênios aceitos</h3>
          <p className="text-sm text-gray-500 mb-3">
            {form.convenios.length} convênios. O bot compara sem diferenciar maiúsculas e acentos.
          </p>
          <ListEditor
            items={form.convenios}
            onChange={(v) => set("convenios", v)}
            placeholder="Nome do convênio"
            searchable
            sort
          />
        </Card>

        <Card>
          <h3 className="font-semibold text-gray-900 mb-3">Serviços</h3>
          <ListEditor items={form.services} onChange={(v) => set("services", v)} placeholder="Nome do serviço" />
        </Card>

        <Card>
          <h3 className="font-semibold text-gray-900">Horários das consultas</h3>
          <p className="text-sm text-gray-500 mb-3">De segunda a sexta. Cada horário é uma consulta de 1 hora.</p>
          <div className="space-y-4">
            <div>
              <p className="text-sm font-medium text-gray-700 mb-2">Manhã</p>
              <ListEditor
                items={form.morningTimes}
                onChange={(v) => set("morningTimes", v)}
                placeholder="HH:MM"
                inputType="time"
                sort
              />
            </div>
            <div>
              <p className="text-sm font-medium text-gray-700 mb-2">Tarde</p>
              <ListEditor
                items={form.afternoonTimes}
                onChange={(v) => set("afternoonTimes", v)}
                placeholder="HH:MM"
                inputType="time"
                sort
              />
            </div>
          </div>
        </Card>

        <Card>
          <h3 className="font-semibold text-gray-900 mb-3">Agenda e atendimento</h3>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block text-sm font-medium text-gray-700">
              Agendar com até quantos dias de antecedência
              <input
                type="number"
                min={1}
                max={180}
                value={form.maxDaysAhead}
                onChange={(e) => set("maxDaysAhead", Number(e.target.value))}
                className="mt-2 w-full px-3 py-2 border border-gray-300 rounded-lg font-normal"
              />
            </label>
            <label className="block text-sm font-medium text-gray-700">
              WhatsApp do atendente (recebe os transbordos)
              <input
                type="tel"
                value={phoneDraft}
                onChange={(e) => {
                  setPhoneDraft(e.target.value);
                  set("attendantPhone", normalizePhone(e.target.value));
                }}
                onBlur={() => setPhoneDraft(formatPhone(form.attendantPhone))}
                placeholder="(11) 99999-9999"
                className="mt-2 w-full px-3 py-2 border border-gray-300 rounded-lg font-normal"
              />
            </label>
          </div>
        </Card>
      </div>

      <div className="fixed bottom-16 left-0 right-0 z-10 px-4 pb-3 pointer-events-none">
        <div className="max-w-3xl mx-auto pointer-events-auto">
          {message && (
            <p
              role="status"
              className={`mb-2 px-4 py-2 rounded-lg text-sm shadow ${
                message.kind === "ok" ? "bg-green-50 text-green-800 border border-green-200" : "bg-red-50 text-red-800 border border-red-200"
              }`}
            >
              {message.text}
            </p>
          )}
          {dirty && (
            <div className="flex gap-2">
              <button
                onClick={() => {
                  if (saved) {
                    setForm(saved);
                    setPhoneDraft(formatPhone(saved.attendantPhone));
                  }
                }}
                className="flex-1 px-4 py-3 rounded-lg bg-white border border-gray-300 text-gray-700 font-medium shadow"
              >
                Descartar
              </button>
              <button
                onClick={save}
                disabled={saving}
                className="flex-[2] px-4 py-3 rounded-lg bg-blue-600 text-white font-medium shadow disabled:opacity-60"
              >
                {saving ? "Salvando..." : "Salvar alterações"}
              </button>
            </div>
          )}
        </div>
      </div>
    </Layout>
  );
}
