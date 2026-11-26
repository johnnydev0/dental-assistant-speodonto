"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { formatDistanceToNow } from "date-fns";
import { ptBR } from "date-fns/locale";
import { MagnifyingGlassIcon, PauseCircleIcon } from "@heroicons/react/24/outline";
import Layout from "@/components/Layout";
import Card from "@/components/Card";
import { CardListSkeleton } from "@/components/Skeleton";
import { apiFetch } from "@/lib/api-client";
import { formatPhone } from "@/lib/phone";
import { CONVERSATION_STATUS_COLOR, CONVERSATION_STATUS_LABEL } from "@/lib/status";

interface PatientConversation {
  id: string;
  phoneNumber: string;
  customerName: string | null;
  status: string;
  botPaused: boolean;
  lastMessage: string;
  lastMessageRole: string | null;
  lastMessageAt: string;
  sessions: number;
  messageCount: number;
  appointmentCount: number;
  problemFlags: string[];
}

type Filter = "waiting" | "recent" | "all";

export default function ConversationsPage() {
  const [filter, setFilter] = useState<Filter>("recent");
  const [hours, setHours] = useState("48");
  const [items, setItems] = useState<PatientConversation[]>([]);
  const [waitingCount, setWaitingCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ filter, hours });
      const [list, waiting] = await Promise.all([
        apiFetch(`/api/conversations?${params}`).then((r) => r.json()),
        apiFetch("/api/dashboard/badges").then((r) => r.json()),
      ]);
      setItems(list.conversations ?? []);
      setWaitingCount(waiting.waitingAgent ?? 0);
    } finally {
      setLoading(false);
    }
  }, [filter, hours]);

  useEffect(() => {
    load();
  }, [load]);

  const visible = useMemo(() => {
    const q = search.toLowerCase().trim();
    if (!q) return items;
    const digits = q.replace(/\D/g, "");
    return items.filter(
      (c) =>
        c.customerName?.toLowerCase().includes(q) ||
        c.lastMessage.toLowerCase().includes(q) ||
        (digits.length >= 3 && c.phoneNumber.includes(digits))
    );
  }, [items, search]);

  const tabs: { value: Filter; label: string }[] = [
    { value: "waiting", label: `Aguardando atendente${waitingCount ? ` (${waitingCount})` : ""}` },
    { value: "recent", label: "Recentes" },
    { value: "all", label: "Todas" },
  ];

  return (
    <Layout>
      <div className="space-y-4">
        <h2 className="text-2xl font-bold text-gray-900">Conversas</h2>

        <div className="flex flex-wrap gap-2">
          {tabs.map((t) => (
            <button
              key={t.value}
              onClick={() => setFilter(t.value)}
              className={`px-3 py-2 rounded-lg text-sm font-medium border ${
                filter === t.value
                  ? t.value === "waiting"
                    ? "bg-amber-500 text-white border-amber-500"
                    : "bg-blue-600 text-white border-blue-600"
                  : t.value === "waiting" && waitingCount > 0
                  ? "bg-amber-50 text-amber-800 border-amber-300"
                  : "bg-white text-gray-700 border-gray-300"
              }`}
            >
              {t.label}
            </button>
          ))}
          {filter === "recent" && (
            <select
              value={hours}
              onChange={(e) => setHours(e.target.value)}
              className="px-3 py-2 border border-gray-300 rounded-lg bg-white text-sm"
              aria-label="Período"
            >
              <option value="24">Últimas 24h</option>
              <option value="48">Últimas 48h</option>
              <option value="168">Última semana</option>
              <option value="720">Último mês</option>
            </select>
          )}
        </div>

        <div className="relative">
          <MagnifyingGlassIcon className="absolute left-3 top-1/2 -translate-y-1/2 h-5 w-5 text-gray-400 pointer-events-none" />
          <input
            type="search"
            placeholder="Buscar por nome, telefone ou mensagem..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-10 pr-4 py-2 border border-gray-300 rounded-lg text-sm bg-white"
          />
        </div>

        {loading ? (
          <CardListSkeleton rows={5} />
        ) : visible.length === 0 ? (
          <Card>
            <p className="text-center text-gray-500 py-10">
              {search ? "Nenhuma conversa encontrada." : filter === "waiting" ? "Ninguém aguardando atendente. 🎉" : "Nenhuma conversa neste período."}
            </p>
          </Card>
        ) : (
          <ul className="space-y-3">
            {visible.map((c) => (
              <li key={c.phoneNumber}>
                <Link
                  href={`/admin/conversations/${c.id}`}
                  className={`block bg-white rounded-lg border shadow-sm hover:shadow-md transition-shadow border-l-4 ${
                    c.status === "WAITING_AGENT" ? "border-l-amber-500" : c.appointmentCount > 0 ? "border-l-green-500" : "border-l-gray-300"
                  } border-gray-200`}
                >
                  <div className="p-4 space-y-2">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="font-semibold text-gray-900 truncate">{c.customerName || "Paciente sem nome"}</p>
                        <p className="text-sm text-gray-500">{formatPhone(c.phoneNumber)}</p>
                      </div>
                      <div className="flex flex-col items-end gap-1 shrink-0">
                        <span className={`text-xs px-2 py-0.5 rounded-full ${CONVERSATION_STATUS_COLOR[c.status] ?? ""}`}>
                          {CONVERSATION_STATUS_LABEL[c.status] ?? c.status}
                        </span>
                        {c.botPaused && (
                          <span className="flex items-center gap-1 text-xs px-2 py-0.5 rounded-full bg-gray-800 text-white">
                            <PauseCircleIcon className="h-3.5 w-3.5" /> Bot pausado
                          </span>
                        )}
                      </div>
                    </div>
                    <p className="text-sm text-gray-700 line-clamp-2">
                      <span className="text-gray-400">{c.lastMessageRole === "USER" ? "Paciente: " : "Bot: "}</span>
                      {c.lastMessage}
                    </p>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-gray-500">
                      <span>{formatDistanceToNow(new Date(c.lastMessageAt), { addSuffix: true, locale: ptBR })}</span>
                      {c.appointmentCount > 0 && (
                        <span className="px-2 py-0.5 rounded bg-green-100 text-green-800">
                          {c.appointmentCount} {c.appointmentCount === 1 ? "agendamento" : "agendamentos"}
                        </span>
                      )}
                      {c.sessions > 1 && <span>{c.sessions} atendimentos</span>}
                      {c.problemFlags.includes("noAppointment") && (
                        <span className="px-2 py-0.5 rounded bg-red-100 text-red-800">Conversa longa sem agendamento</span>
                      )}
                    </div>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Layout>
  );
}
