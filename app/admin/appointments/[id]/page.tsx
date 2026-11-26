"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  CalendarIcon,
  ChatBubbleLeftIcon,
  ChatBubbleLeftRightIcon,
  ClockIcon,
  PhoneIcon,
} from "@heroicons/react/24/outline";
import Layout from "@/components/Layout";
import Card from "@/components/Card";
import Button from "@/components/Button";
import AppointmentForm, { type AppointmentFormValues } from "@/components/AppointmentForm";
import CancelDialog from "@/components/CancelDialog";
import { CardListSkeleton } from "@/components/Skeleton";
import { useToast } from "@/components/Toast";
import { apiFetch } from "@/lib/api-client";
import { DEFAULT_DURATION_MINUTES } from "@/lib/catalog";
import { formatPhone, telLink, whatsappLink } from "@/lib/phone";
import { formatBR, nowInBR, weekdayName } from "@/lib/scheduling/dates";
import { APPOINTMENT_STATUS_COLOR, APPOINTMENT_STATUS_LABEL, splitNotes } from "@/lib/status";

interface Appointment {
  id: string;
  customerName: string;
  customerPhone: string;
  service: string;
  date: string;
  time: string;
  duration: number;
  status: string;
  notes: string | null;
  conversationId: string | null;
  createdAt: string;
}

function StatusBadge({ status }: { status: string }) {
  return (
    <span className={`inline-block px-3 py-1 rounded-full text-sm font-medium ${APPOINTMENT_STATUS_COLOR[status] ?? "bg-gray-100"}`}>
      {APPOINTMENT_STATUS_LABEL[status] ?? status}
    </span>
  );
}

export default function AppointmentDetailPage() {
  const router = useRouter();
  const { id } = useParams() as { id: string };
  const toast = useToast();

  const [appointment, setAppointment] = useState<Appointment | null>(null);
  const [history, setHistory] = useState<Appointment[]>([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);

  const load = useCallback(async () => {
    const response = await apiFetch(`/api/appointments/${id}`);
    if (!response.ok) {
      setLoading(false);
      return;
    }
    const data: Appointment = await response.json();
    setAppointment(data);
    setLoading(false);
    const others = await apiFetch(`/api/appointments?phone=${encodeURIComponent(data.customerPhone)}&order=desc`);
    if (others.ok) setHistory(((await others.json()) as Appointment[]).filter((a) => a.id !== data.id));
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  const patch = async (body: Record<string, unknown>, success: string) => {
    const response = await apiFetch(`/api/appointments/${id}`, { method: "PATCH", body: JSON.stringify(body) });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      toast(data.message || data.error || "Não foi possível salvar.", "error");
      return null;
    }
    toast(success);
    await load();
    return data;
  };

  const remove = async () => {
    if (!confirm("Excluir definitivamente? A consulta some do histórico e das estatísticas. Para desmarcar, prefira Cancelar.")) return;
    const response = await apiFetch(`/api/appointments/${id}`, { method: "DELETE" });
    if (response.ok) {
      toast("Agendamento excluído.");
      router.push("/admin/appointments");
    } else toast("Não foi possível excluir.", "error");
  };

  if (loading) {
    return (
      <Layout>
        <CardListSkeleton rows={2} />
      </Layout>
    );
  }

  if (!appointment) {
    return (
      <Layout>
        <Card>
          <p className="text-center text-gray-600 py-8">Agendamento não encontrado.</p>
        </Card>
      </Layout>
    );
  }

  const day = appointment.date.slice(0, 10);
  const { convenio, rest } = splitNotes(appointment.notes);
  const isPast = day < nowInBR().date;
  const isOpen = appointment.status === "CONFIRMED" || appointment.status === "PENDING";

  if (editing) {
    const initial: AppointmentFormValues = {
      customerName: appointment.customerName,
      customerPhone: appointment.customerPhone,
      service: appointment.service,
      date: day,
      time: appointment.time,
      duration: appointment.duration || DEFAULT_DURATION_MINUTES,
      notes: appointment.notes ?? "",
      status: appointment.status,
    };
    return (
      <Layout>
        <div className="max-w-2xl space-y-4">
          <h2 className="text-2xl font-bold text-gray-900">Editar agendamento</h2>
          <AppointmentForm
            initial={initial}
            appointmentId={appointment.id}
            submitLabel="Salvar alterações"
            statusOptions={["CONFIRMED", "PENDING", "COMPLETED", "NO_SHOW", "CANCELLED"]}
            onCancel={() => setEditing(false)}
            onSubmit={async (values) => {
              const response = await apiFetch(`/api/appointments/${id}`, { method: "PATCH", body: JSON.stringify(values) });
              if (!response.ok) {
                const data = await response.json().catch(() => ({}));
                return data.message || data.error || "Não foi possível salvar.";
              }
              toast("Alterações salvas.");
              setEditing(false);
              await load();
              return null;
            }}
          />
        </div>
      </Layout>
    );
  }

  const weekday = weekdayName(day);

  return (
    <Layout>
      <div className="max-w-2xl space-y-4">
        <button onClick={() => router.back()} className="text-blue-600 font-medium">
          ← Voltar
        </button>

        <Card>
          <div className="space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-sm text-gray-500">Paciente</p>
                <h2 className="text-xl font-bold text-gray-900">{appointment.customerName}</h2>
              </div>
              <StatusBadge status={appointment.status} />
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <p className="text-sm text-gray-500 mb-1">Data</p>
                <p className="flex items-center gap-2 font-medium">
                  <CalendarIcon className="h-5 w-5 text-gray-400" />
                  {weekday.charAt(0).toUpperCase() + weekday.slice(1, 3)}, {formatBR(day)}
                </p>
              </div>
              <div>
                <p className="text-sm text-gray-500 mb-1">Horário</p>
                <p className="flex items-center gap-2 font-medium">
                  <ClockIcon className="h-5 w-5 text-gray-400" />
                  {appointment.time}
                </p>
              </div>
              <div>
                <p className="text-sm text-gray-500 mb-1">Serviço</p>
                <p className="font-medium">{appointment.service}</p>
              </div>
              <div>
                <p className="text-sm text-gray-500 mb-1">Atendimento</p>
                <p className="font-medium">{convenio ? (convenio === "Particular" ? "Particular" : `Convênio ${convenio}`) : "—"}</p>
              </div>
            </div>

            {rest && (
              <div>
                <p className="text-sm text-gray-500 mb-1">Observações</p>
                <p className="text-gray-900 bg-gray-50 p-3 rounded whitespace-pre-wrap">{rest}</p>
              </div>
            )}

            <div className="flex flex-wrap gap-2">
              <a href={telLink(appointment.customerPhone)} className="flex items-center gap-2 px-3 py-2 rounded-lg border border-gray-300 text-sm">
                <PhoneIcon className="h-4 w-4" />
                {formatPhone(appointment.customerPhone)}
              </a>
              <a
                href={whatsappLink(appointment.customerPhone)}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-2 px-3 py-2 rounded-lg bg-green-600 text-white text-sm font-medium"
              >
                <ChatBubbleLeftIcon className="h-4 w-4" />
                WhatsApp
              </a>
              {appointment.conversationId && (
                <Link
                  href={`/admin/conversations/${appointment.conversationId}`}
                  className="flex items-center gap-2 px-3 py-2 rounded-lg border border-gray-300 text-sm"
                >
                  <ChatBubbleLeftRightIcon className="h-4 w-4" />
                  Ver conversa com o bot
                </Link>
              )}
            </div>
            <p className="text-xs text-gray-500">
              {appointment.conversationId ? "Agendado pelo bot do WhatsApp" : "Agendado pelo painel"} em{" "}
              {new Date(appointment.createdAt).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" })}
            </p>
          </div>
        </Card>

        {appointment.status !== "CANCELLED" && (
          <Card>
            <p className="text-sm font-medium text-gray-700 mb-3">Marcar como</p>
            <div className="grid grid-cols-3 gap-2">
              {(["CONFIRMED", "COMPLETED", "NO_SHOW"] as const).map((s) => (
                <button
                  key={s}
                  onClick={() => patch({ status: s }, `Marcado como ${APPOINTMENT_STATUS_LABEL[s].toLowerCase()}.`)}
                  disabled={appointment.status === s || (s !== "CONFIRMED" && !isPast && day !== nowInBR().date)}
                  className={`px-3 py-2 rounded-lg text-sm font-medium border disabled:opacity-40 ${
                    appointment.status === s ? APPOINTMENT_STATUS_COLOR[s] + " border-transparent" : "bg-white border-gray-300"
                  }`}
                >
                  {APPOINTMENT_STATUS_LABEL[s]}
                </button>
              ))}
            </div>
            {!isPast && day !== nowInBR().date && (
              <p className="text-xs text-gray-500 mt-2">Concluído e Faltou ficam disponíveis no dia da consulta.</p>
            )}
          </Card>
        )}

        <div className="grid gap-3 sm:grid-cols-2">
          <Button onClick={() => setEditing(true)} fullWidth>
            {isOpen ? "Editar ou remarcar" : "Editar"}
          </Button>
          {isOpen && (
            <Button variant="danger" fullWidth onClick={() => setCancelOpen(true)}>
              Cancelar consulta
            </Button>
          )}
        </div>

        {history.length > 0 && (
          <Card>
            <h3 className="font-semibold text-gray-900 mb-3">Outras consultas deste paciente</h3>
            <ul className="divide-y divide-gray-100">
              {history.slice(0, 10).map((h) => (
                <li key={h.id}>
                  <Link href={`/admin/appointments/${h.id}`} className="flex items-center justify-between py-2 text-sm hover:bg-gray-50 -mx-2 px-2 rounded">
                    <span>
                      {formatBR(h.date.slice(0, 10))} às {h.time} · {h.service}
                    </span>
                    <span className={`px-2 py-0.5 rounded-full text-xs ${APPOINTMENT_STATUS_COLOR[h.status] ?? ""}`}>
                      {APPOINTMENT_STATUS_LABEL[h.status] ?? h.status}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </Card>
        )}

        <button onClick={remove} className="text-sm text-gray-500 hover:text-red-600 underline">
          Excluir definitivamente
        </button>
      </div>

      {cancelOpen && (
        <CancelDialog
          onClose={() => setCancelOpen(false)}
          onConfirm={async (notify) => {
            const result = await patch({ status: "CANCELLED", notifyPatient: notify }, "Consulta cancelada.");
            if (result && notify && result.notified === false) toast("Não foi possível avisar o paciente pelo WhatsApp.", "error");
            setCancelOpen(false);
          }}
        />
      )}
    </Layout>
  );
}
