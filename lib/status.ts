// Rótulos e cores dos status, em um só lugar.

export const APPOINTMENT_STATUSES = ["PENDING", "CONFIRMED", "COMPLETED", "NO_SHOW", "CANCELLED"] as const;
export type AppointmentStatusValue = (typeof APPOINTMENT_STATUSES)[number];

export const APPOINTMENT_STATUS_LABEL: Record<string, string> = {
  PENDING: "Pendente",
  CONFIRMED: "Confirmado",
  COMPLETED: "Concluído",
  NO_SHOW: "Faltou",
  CANCELLED: "Cancelado",
};

export const APPOINTMENT_STATUS_COLOR: Record<string, string> = {
  PENDING: "bg-yellow-100 text-yellow-800",
  CONFIRMED: "bg-green-100 text-green-800",
  COMPLETED: "bg-blue-100 text-blue-800",
  NO_SHOW: "bg-orange-100 text-orange-800",
  CANCELLED: "bg-red-100 text-red-800",
};

export const CONVERSATION_STATUS_LABEL: Record<string, string> = {
  ACTIVE: "Em andamento",
  WAITING_AGENT: "Aguardando atendente",
  CLOSED: "Encerrada",
};

export const CONVERSATION_STATUS_COLOR: Record<string, string> = {
  ACTIVE: "bg-green-100 text-green-700",
  WAITING_AGENT: "bg-amber-100 text-amber-800",
  CLOSED: "bg-gray-100 text-gray-700",
};

/** O bot grava "Particular" ou "Convênio: X" na primeira linha das observações */
export function splitNotes(notes: string | null | undefined): { convenio: string; rest: string } {
  const text = (notes ?? "").trim();
  const match = text.match(/^(Particular|Conv[eê]nio:\s*[^\n]+)\s*\n?([\s\S]*)$/i);
  if (!match) return { convenio: "", rest: text };
  return { convenio: match[1].replace(/^Conv[eê]nio:\s*/i, ""), rest: match[2].trim() };
}

export function joinNotes(convenio: string, rest: string): string {
  const head = !convenio ? "" : convenio === "Particular" ? "Particular" : `Convênio: ${convenio}`;
  return [head, rest.trim()].filter(Boolean).join("\n");
}
