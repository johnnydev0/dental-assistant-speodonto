"use client";

import { Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Layout from "@/components/Layout";
import AppointmentForm, { type AppointmentFormValues } from "@/components/AppointmentForm";
import { useToast } from "@/components/Toast";
import { apiFetch } from "@/lib/api-client";
import { DEFAULT_DURATION_MINUTES } from "@/lib/catalog";
import { isValidYmd } from "@/lib/scheduling/dates";

function NewAppointment() {
  const router = useRouter();
  const params = useSearchParams();
  const toast = useToast();

  // ?date=YYYY-MM-DD&time=HH:MM (vindo do calendário)
  const date = params.get("date") ?? "";
  const initial: AppointmentFormValues = {
    // ?name=&phone= (vindo da conversa do paciente)
    customerName: params.get("name") ?? "",
    customerPhone: (params.get("phone") ?? "").replace(/\D/g, "").replace(/^55(?=\d{10,11}$)/, ""),
    service: "",
    date: isValidYmd(date) ? date : "",
    time: params.get("time") ?? "",
    duration: DEFAULT_DURATION_MINUTES,
    notes: "",
    status: "CONFIRMED",
  };

  const create = async (values: AppointmentFormValues) => {
    const response = await apiFetch("/api/appointments", { method: "POST", body: JSON.stringify(values) });
    if (!response.ok) {
      const data = await response.json().catch(() => ({}));
      return data.message || data.error || "Não foi possível criar o agendamento.";
    }
    const created = await response.json();
    toast("Agendamento criado.");
    router.push(`/admin/appointments/${created.id}`);
    return null;
  };

  return (
    <Layout>
      <div className="max-w-2xl space-y-4">
        <h2 className="text-2xl font-bold text-gray-900">Novo agendamento</h2>
        <AppointmentForm initial={initial} submitLabel="Criar agendamento" onSubmit={create} onCancel={() => router.back()} />
      </div>
    </Layout>
  );
}

export default function NewAppointmentPage() {
  return (
    <Suspense fallback={null}>
      <NewAppointment />
    </Suspense>
  );
}
