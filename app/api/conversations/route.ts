import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { isAuthorized, unauthorized } from "@/lib/auth";
import { pausedPhones } from "@/lib/paused-chats";

export const dynamic = "force-dynamic";

// Conversa com esse número de mensagens sem virar agendamento merece atenção
const LONG_CONVERSATION = 8;

/**
 * Lista de pacientes que conversaram com o bot (uma linha por telefone, com a sessão mais recente).
 * ?filter=recent&hours=48 | waiting | all
 */
export async function GET(request: NextRequest) {
  if (!isAuthorized(request)) return unauthorized();

  try {
    const params = request.nextUrl.searchParams;
    const filter = params.get("filter") ?? "recent";
    const hours = Math.min(Math.max(parseInt(params.get("hours") || "48", 10) || 48, 1), 24 * 90);

    const where: any = {};
    if (filter === "recent") where.updatedAt = { gte: new Date(Date.now() - hours * 60 * 60 * 1000) };
    if (filter === "waiting") where.status = "WAITING_AGENT";

    const conversations = await prisma.conversation.findMany({
      where,
      orderBy: { updatedAt: "desc" },
      take: 500,
      include: {
        messages: { orderBy: { timestamp: "desc" }, take: 1 },
        appointments: { orderBy: { createdAt: "desc" }, take: 1, select: { customerName: true } },
        _count: { select: { messages: true, appointments: true } },
      },
    });

    // Agrupa por telefone: a sessão mais recente representa o paciente
    const byPhone = new Map<string, typeof conversations>();
    for (const c of conversations) byPhone.set(c.phoneNumber, [...(byPhone.get(c.phoneNumber) ?? []), c]);

    const paused = await pausedPhones(Array.from(byPhone.keys()));

    const patients = Array.from(byPhone.entries()).map(([phoneNumber, sessions]) => {
      const latest = sessions[0];
      const context = latest.context as any;
      const name =
        sessions.map((s) => s.appointments[0]?.customerName).find(Boolean) || context?.customerName || context?.name || null;
      const lastMessage = latest.messages[0];
      const appointmentCount = sessions.reduce((n, s) => n + s._count.appointments, 0);
      const flags: string[] = [];
      if (latest.status === "WAITING_AGENT") flags.push("waitingAgent");
      if (latest._count.appointments === 0 && latest._count.messages >= LONG_CONVERSATION) flags.push("noAppointment");
      return {
        id: latest.id,
        phoneNumber,
        customerName: name,
        status: latest.status,
        botPaused: paused.has(phoneNumber),
        lastMessage: lastMessage?.content ?? "",
        lastMessageRole: lastMessage?.role ?? null,
        lastMessageAt: lastMessage?.timestamp ?? latest.updatedAt,
        sessions: sessions.length,
        messageCount: sessions.reduce((n, s) => n + s._count.messages, 0),
        appointmentCount,
        problemFlags: flags,
      };
    });

    patients.sort((a, b) => new Date(b.lastMessageAt).getTime() - new Date(a.lastMessageAt).getTime());

    return NextResponse.json({ success: true, conversations: patients });
  } catch (error) {
    console.error("Erro ao buscar conversas:", error);
    return NextResponse.json({ success: false, error: "Erro ao buscar conversas" }, { status: 500 });
  }
}
