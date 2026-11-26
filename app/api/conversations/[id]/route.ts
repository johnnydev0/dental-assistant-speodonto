import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { isAuthorized, unauthorized } from "@/lib/auth";
import { phoneVariants } from "@/lib/phone";
import { isBotPaused, setBotPaused } from "@/lib/paused-chats";

export const dynamic = "force-dynamic";

/** Histórico completo do paciente desta conversa (todas as sessões do mesmo telefone) */
export async function GET(request: NextRequest, { params }: { params: { id: string } }) {
  if (!isAuthorized(request)) return unauthorized();

  try {
    const conversation = await prisma.conversation.findUnique({ where: { id: params.id } });
    if (!conversation) {
      return NextResponse.json({ success: false, error: "Conversa não encontrada" }, { status: 404 });
    }

    const [sessions, appointments, botPaused] = await Promise.all([
      prisma.conversation.findMany({
        where: { phoneNumber: conversation.phoneNumber },
        orderBy: { createdAt: "asc" },
        include: { messages: { orderBy: { timestamp: "asc" } } },
      }),
      prisma.appointment.findMany({
        where: { customerPhone: { in: phoneVariants(conversation.phoneNumber) } },
        orderBy: [{ date: "desc" }, { time: "desc" }],
        take: 20,
      }),
      isBotPaused(conversation.phoneNumber),
    ]);

    const latest = sessions[sessions.length - 1] ?? conversation;
    const context = latest.context as any;

    return NextResponse.json({
      success: true,
      conversation: {
        id: conversation.id,
        latestId: latest.id,
        phoneNumber: conversation.phoneNumber,
        customerName: appointments[0]?.customerName || context?.customerName || context?.name || null,
        status: latest.status,
        botPaused,
        sessions: sessions.map((s) => ({
          id: s.id,
          status: s.status,
          createdAt: s.createdAt,
          messages: s.messages.map((m) => ({
            id: m.id,
            role: m.role.toLowerCase(),
            content: m.content,
            createdAt: m.timestamp,
          })),
        })),
        appointments: appointments.map((a) => ({
          id: a.id,
          date: a.date,
          time: a.time,
          service: a.service,
          status: a.status,
        })),
      },
    });
  } catch (error) {
    console.error("Erro ao buscar conversa:", error);
    return NextResponse.json({ success: false, error: "Erro ao buscar conversa" }, { status: 500 });
  }
}

const patchSchema = z.object({
  /** Encerrar o atendimento (a próxima mensagem do paciente abre uma sessão nova com o bot) */
  status: z.enum(["CLOSED"]).optional(),
  /** Pausar/retomar o bot para este paciente */
  botPaused: z.boolean().optional(),
});

export async function PATCH(request: NextRequest, { params }: { params: { id: string } }) {
  if (!isAuthorized(request)) return unauthorized();

  try {
    const body = patchSchema.parse(await request.json());
    const conversation = await prisma.conversation.findUnique({ where: { id: params.id } });
    if (!conversation) return NextResponse.json({ error: "Conversa não encontrada" }, { status: 404 });

    if (body.botPaused !== undefined) {
      try {
        await setBotPaused(conversation.phoneNumber, body.botPaused, "Atendente assumiu pelo painel");
      } catch (err) {
        console.error("Erro ao pausar bot:", err);
        return NextResponse.json(
          { error: "A pausa do bot ainda não está ativa no banco. Rode `npx prisma db push`." },
          { status: 503 }
        );
      }
    }

    if (body.status === "CLOSED") {
      // Encerra todas as sessões abertas deste telefone e devolve o paciente ao bot
      await prisma.conversation.updateMany({
        where: { phoneNumber: conversation.phoneNumber, status: { not: "CLOSED" } },
        data: { status: "CLOSED" },
      });
      if (body.botPaused === undefined) await setBotPaused(conversation.phoneNumber, false).catch(() => {});
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    if (error instanceof z.ZodError) return NextResponse.json({ error: "Dados inválidos" }, { status: 400 });
    console.error("Erro ao atualizar conversa:", error);
    return NextResponse.json({ error: "Erro ao atualizar conversa" }, { status: 500 });
  }
}
