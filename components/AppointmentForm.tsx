"use client";

import { useState } from "react";
import Card from "@/components/Card";
import Button from "@/components/Button";
import Input from "@/components/Input";
import Select from "@/components/Select";
import SlotPicker from "@/components/SlotPicker";
import { optionsWithCurrent } from "@/lib/catalog";
import { formatPhone } from "@/lib/phone";
import { joinNotes, splitNotes, APPOINTMENT_STATUS_LABEL } from "@/lib/status";
import { useClinicSettings } from "@/lib/use-settings";
import { nowInBR } from "@/lib/scheduling/dates";

export interface AppointmentFormValues {
  customerName: string;
  customerPhone: string;
  service: string;
  date: string; // YYYY-MM-DD
  time: string;
  duration: number;
  notes: string;
  status: string;
}

export default function AppointmentForm({
  initial,
  appointmentId,
  submitLabel,
  onSubmit,
  onCancel,
  statusOptions = ["CONFIRMED", "PENDING"],
}: {
  initial: AppointmentFormValues;
  appointmentId?: string;
  submitLabel: string;
  onSubmit: (values: AppointmentFormValues) => Promise<string | null>;
  onCancel: () => void;
  statusOptions?: string[];
}) {
  const settings = useClinicSettings();
  const initialNotes = splitNotes(initial.notes);
  const [values, setValues] = useState<AppointmentFormValues>(initial);
  const [phoneDisplay, setPhoneDisplay] = useState(initial.customerPhone ? formatPhone(initial.customerPhone) : "");
  const [convenio, setConvenio] = useState(initialNotes.convenio || "Particular");
  const [notes, setNotes] = useState(initialNotes.rest);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const set = <K extends keyof AppointmentFormValues>(key: K, value: AppointmentFormValues[K]) =>
    setValues((v) => ({ ...v, [key]: value }));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!values.time) {
      setError("Escolha um horário.");
      return;
    }
    setSaving(true);
    setError("");
    const message = await onSubmit({ ...values, notes: joinNotes(convenio, notes) });
    if (message) setError(message);
    setSaving(false);
  };

  const convenioOptions = [
    { value: "Particular", label: "Particular" },
    ...optionsWithCurrent(settings.convenios, convenio === "Particular" ? undefined : convenio).map((o) => ({
      value: o.value,
      label: `Convênio ${o.label}`,
    })),
  ];

  return (
    <form onSubmit={submit} className="space-y-4">
      <Card>
        <div className="space-y-4">
          <Input
            label="Nome do paciente"
            value={values.customerName}
            onChange={(e) => set("customerName", e.target.value)}
            required
            placeholder="Ex.: Maria da Silva"
          />
          <Input
            label="Telefone (WhatsApp)"
            type="tel"
            value={phoneDisplay}
            onChange={(e) => {
              const digits = e.target.value.replace(/\D/g, "").replace(/^55(?=\d{10,11}$)/, "").slice(0, 11);
              setPhoneDisplay(digits.length >= 10 ? formatPhone(digits) : digits);
              set("customerPhone", digits);
            }}
            required
            placeholder="(11) 99999-9999"
          />
          <div className="grid gap-4 sm:grid-cols-2">
            <Select
              label="Serviço"
              value={values.service}
              onChange={(e) => set("service", e.target.value)}
              options={[{ value: "", label: "Selecione" }, ...optionsWithCurrent(settings.services, values.service)]}
              required
            />
            <Select label="Atendimento" value={convenio} onChange={(e) => setConvenio(e.target.value)} options={convenioOptions} />
          </div>
        </div>
      </Card>

      <Card>
        <div className="space-y-4">
          <Input
            label="Data"
            type="date"
            value={values.date}
            min={appointmentId ? undefined : nowInBR().date}
            onChange={(e) => {
              set("date", e.target.value);
              set("time", "");
            }}
            required
          />
          <div>
            <p className="block text-sm font-medium text-gray-700 mb-2">Horário</p>
            <SlotPicker date={values.date} value={values.time} onChange={(t) => set("time", t)} excludeId={appointmentId} />
          </div>
        </div>
      </Card>

      <Card>
        <div className="space-y-4">
          <Select
            label="Status"
            value={values.status}
            onChange={(e) => set("status", e.target.value)}
            options={statusOptions.map((s) => ({ value: s, label: APPOINTMENT_STATUS_LABEL[s] ?? s }))}
          />
          <label className="block">
            <span className="block text-sm font-medium text-gray-700 mb-2">Observações (opcional)</span>
            <textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={3}
              className="w-full px-4 py-3 text-base border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
              placeholder="Ex.: prefere ser lembrado por ligação"
            />
          </label>
        </div>
      </Card>

      {error && (
        <p role="alert" className="text-sm rounded-lg bg-red-50 border border-red-200 text-red-800 px-4 py-3">
          {error}
        </p>
      )}

      <div className="flex flex-col-reverse sm:flex-row gap-3">
        <Button type="button" variant="secondary" fullWidth onClick={onCancel}>
          Voltar
        </Button>
        <Button type="submit" fullWidth disabled={saving}>
          {saving ? "Salvando..." : submitLabel}
        </Button>
      </div>
    </form>
  );
}
