import { prisma } from "@/lib/prisma";

// Pausa do bot por paciente (um atendente humano assumiu a conversa).
// Se a tabela ainda não existir (db push pendente), nada fica pausado.

export async function isBotPaused(phoneNumber: string): Promise<boolean> {
  try {
    return !!(await prisma.pausedChat.findUnique({ where: { phoneNumber } }));
  } catch {
    return false;
  }
}

export async function pausedPhones(phones: string[]): Promise<Set<string>> {
  if (phones.length === 0) return new Set();
  try {
    const rows = await prisma.pausedChat.findMany({ where: { phoneNumber: { in: phones } }, select: { phoneNumber: true } });
    return new Set(rows.map((r) => r.phoneNumber));
  } catch {
    return new Set();
  }
}

export async function setBotPaused(phoneNumber: string, paused: boolean, reason?: string) {
  if (paused) {
    await prisma.pausedChat.upsert({
      where: { phoneNumber },
      create: { phoneNumber, reason: reason ?? null },
      update: { reason: reason ?? null },
    });
  } else {
    await prisma.pausedChat.deleteMany({ where: { phoneNumber } });
  }
}
