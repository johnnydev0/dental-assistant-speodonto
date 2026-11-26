"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";
import { ArrowLeftIcon, ChatBubbleLeftIcon, CheckCircleIcon, PauseCircleIcon, PlayCircleIcon } from "@heroicons/react/24/outline";
import Layout from "@/components/Layout";
import Card from "@/components/Card";
import { CardListSkeleton } from "@/components/Skeleton";
import { useToast } from "@/components/Toast";
import { apiFetch } from "@/lib/api-client";
import { formatPhone, whatsappLink } from "@/lib/phone";
import { formatBR } from "@/lib/scheduling/dates";
import { APPOINTMENT_STATUS_COLOR, APPOINTMENT_STATUS_LABEL, CONVERSATION_STATUS_COLOR, CONVERSATION_STATUS_LABEL } from "@/lib/status";

interface Message {
  id: string;
  role: string;
  content: string;
  createdAt: string;
}

interface Detail {
  id: string;
  latestId: string;
  phoneNumber: string;
  customerName: string | null;
  status: string;
  botPaused: boolean;
  sessions: { id: string; status: string; createdAt: string; messages: Message[] }[];
  appointments: { id: string; date: string; time: string; service: string; status: string }[];
}

export default function ConversationDetailPage() {
  const { id } = useParams() as { id: string };
  const router = useRouter();
  const toast = useToast();
  const [data, setData] = useState<Detail | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    const res = await apiFetch(`/api/conversations/${id}`);
    const json = await res.json().catch(() => ({}));
    setData(json.success ? json.conversation : null);
    setLoading(false);
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" });
  }, [data?.sessions.length]);

  const patch = async (body: Record<string, unknown>, success: string) => {
    setBusy(true);
    const res = await apiFetch(`/api/conversations/${id}`, { method: "PATCH", body: JSON.stringify(body) });
    const json = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) return toast(json.error || "Não foi possível atualizar.", "error");
    toast(success);
    load();
  };

  if (loading) {
    return (
      <Layout>
        <CardListSkeleton rows={4} />
      </Layout>
    );
  }

  if (!data) {
    return (
      <Layout>
        <Card>
          <p className="text-center text-gray-600 py-8">Conversa não encontrada.</p>
        </Card>
      </Layout>
    );
  }

  return (
    <Layout>
      <div className="grid gap-6 lg:grid-cols-[1fr_300px]">
        <div className="space-y-4 min-w-0">
          <div className="flex items-center gap-3">
            <button onClick={() => router.push("/admin/conversations")} className="p-2 rounded-lg hover:bg-gray-100" aria-label="Voltar">
              <ArrowLeftIcon className="h-5 w-5" />
            </button>
            <div className="min-w-0 flex-1">
              <h2 className="text-xl font-bold text-gray-900 truncate">{data.customerName || "Paciente sem nome"}</h2>
              <p className="text-sm text-gray-500">{formatPhone(data.phoneNumber)}</p>
            </div>
            <span className={`text-xs px-2 py-1 rounded-full ${CONVERSATION_STATUS_COLOR[data.status] ?? ""}`}>
              {CONVERSATION_STATUS_LABEL[data.status] ?? data.status}
            </span>
          </div>

          {data.botPaused && (
            <p className="rounded-lg bg-gray-800 text-white text-sm px-4 py-3">
              O bot está pausado para este paciente: as mensagens chegam aqui, mas ninguém responde automaticamente.
            </p>
          )}

          <div className="space-y-6">
            {data.sessions.map((session) => (
              <section key={session.id} className="space-y-3">
                <div className="flex items-center gap-3 text-xs text-gray-500">
                  <span className="h-px flex-1 bg-gray-200" />
                  Atendimento de {format(new Date(session.createdAt), "dd/MM/yyyy 'às' HH:mm", { locale: ptBR })}
                  <span className="h-px flex-1 bg-gray-200" />
                </div>
                {session.messages.map((m) => {
                  const isUser = m.role === "user";
                  return (
                    <div key={m.id} className={`flex ${isUser ? "justify-end" : "justify-start"}`}>
                      <div className="max-w-[85%]">
                        <div
                          className={`rounded-2xl px-4 py-2 ${
                            isUser ? "bg-green-100 text-gray-900 rounded-br-sm" : "bg-white text-gray-900 border border-gray-200 rounded-bl-sm"
                          }`}
                        >
                          <p className="whitespace-pre-wrap break-words text-sm">{m.content}</p>
                        </div>
                        <p className={`text-[11px] text-gray-400 mt-1 ${isUser ? "text-right" : ""}`}>
                          {isUser ? "Paciente" : "Bot"} · {format(new Date(m.createdAt), "HH:mm", { locale: ptBR })}
                        </p>
                      </div>
                    </div>
                  );
                })}
                {session.messages.length === 0 && <p className="text-center text-sm text-gray-400">Sem mensagens</p>}
              </section>
            ))}
            <div ref={endRef} />
          </div>
        </div>

        <aside className="space-y-4 lg:sticky lg:top-8 self-start">
          <Card>
            <div className="space-y-2">
              <a
                href={whatsappLink(data.phoneNumber)}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center justify-center gap-2 w-full px-4 py-2.5 rounded-lg bg-green-600 text-white font-medium"
              >
                <ChatBubbleLeftIcon className="h-5 w-5" /> Responder no WhatsApp
              </a>
              {data.botPaused ? (
                <button
                  disabled={busy}
                  onClick={() => patch({ botPaused: false }, "Bot retomado para este paciente.")}
                  className="flex items-center justify-center gap-2 w-full px-4 py-2.5 rounded-lg border border-gray-300 bg-white font-medium"
                >
                  <PlayCircleIcon className="h-5 w-5" /> Retomar o bot
                </button>
              ) : (
                <button
                  disabled={busy}
                  onClick={() => patch({ botPaused: true }, "Bot pausado. Você assume a conversa.")}
                  className="flex items-center justify-center gap-2 w-full px-4 py-2.5 rounded-lg border border-gray-300 bg-white font-medium"
                >
                  <PauseCircleIcon className="h-5 w-5" /> Pausar o bot (vou atender)
                </button>
              )}
              {data.status !== "CLOSED" && (
                <button
                  disabled={busy}
                  onClick={() => patch({ status: "CLOSED" }, "Atendimento encerrado. O paciente volta para o bot.")}
                  className="flex items-center justify-center gap-2 w-full px-4 py-2.5 rounded-lg border border-gray-300 bg-white font-medium"
                >
                  <CheckCircleIcon className="h-5 w-5" /> Encerrar atendimento
                </button>
              )}
            </div>
          </Card>

          <Card>
            <h3 className="font-semibold text-gray-900 mb-2">Consultas</h3>
            {data.appointments.length === 0 ? (
              <p className="text-sm text-gray-500">Nenhuma consulta.</p>
            ) : (
              <ul className="divide-y divide-gray-100">
                {data.appointments.map((a) => (
                  <li key={a.id}>
                    <Link href={`/admin/appointments/${a.id}`} className="flex items-center justify-between gap-2 py-2 text-sm hover:bg-gray-50 -mx-2 px-2 rounded">
                      <span>
                        {formatBR(a.date.slice(0, 10)).slice(0, 5)} {a.time} · {a.service}
                      </span>
                      <span className={`px-2 py-0.5 rounded-full text-xs ${APPOINTMENT_STATUS_COLOR[a.status] ?? ""}`}>
                        {APPOINTMENT_STATUS_LABEL[a.status] ?? a.status}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
            <Link
              href={`/admin/appointments/new?${new URLSearchParams({ phone: data.phoneNumber, ...(data.customerName ? { name: data.customerName } : {}) })}`}
              className="block mt-3 text-sm text-blue-600 font-medium"
            >
              + Agendar para este paciente
            </Link>
          </Card>
        </aside>
      </div>
    </Layout>
  );
}
