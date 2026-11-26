import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { zapiService } from "@/lib/zapi-service";
import { runSchedulingAgent, type AgentAction, type HistoryMessage } from "@/lib/scheduling/agent";
import { isBotPaused } from "@/lib/paused-chats";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Uma conversa parada há mais que isso vira uma nova sessão (histórico limpo para a IA)
const SESSION_TIMEOUT_MS = 6 * 60 * 60 * 1000;
// Máximo de mensagens anteriores enviadas à IA
const HISTORY_LIMIT = 30;

// Tipos Z-API (estrutura real da Z-API)
interface ZApiWebhook {
  instanceId: string;
  phone: string;
  fromMe: boolean;
  momment: number;
  status: string;
  chatName: string;
  senderPhoto: string | null;
  senderName: string;
  participantPhone?: string;
  photo: string;
  broadcast: boolean;
  type: string;
  text?: {
    message: string;
  };
  image?: {
    caption?: string;
    imageUrl: string;
  };
  messageId: string;
  connectedPhone: string;
  waitingMessage: boolean;
  isStatusReply?: boolean;
  chatLid?: string;
  isEdit?: boolean;
  isGroup?: boolean;
  isNewsletter?: boolean;
  participantLid?: string | null;
  forwarded?: boolean;
  fromApi?: boolean;
}

/**
 * POST - Recebe mensagens do Z-API
 */
export async function POST(request: NextRequest) {
  try {
    const body: ZApiWebhook = await request.json();

    console.log("📱 Webhook Z-API recebido:", JSON.stringify(body, null, 2));

    // Validar client token (segurança)
    const clientToken = request.headers.get("client-token");
    if (clientToken && !zapiService.validateWebhook(clientToken)) {
      console.error("❌ Client token inválido");
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // Ignorar mensagens enviadas por nós
    if (body.fromMe) {
      console.log("⏭️ Mensagem enviada por nós, ignorando");
      return NextResponse.json({ status: "ignored", reason: "fromMe" });
    }

    // Ignorar se não for mensagem recebida (type: ReceivedCallback)
    if (body.type !== "ReceivedCallback") {
      console.log("⏭️ Tipo ignorado:", body.type);
      return NextResponse.json({
        status: "ignored",
        reason: "not_received_callback",
      });
    }

    // Ignorar mensagens que ainda estão sendo carregadas (waitingMessage)
    if (body.waitingMessage) {
      console.log(
        "⏭️ Mensagem ainda carregando (waitingMessage: true), aguardando..."
      );
      return NextResponse.json({
        status: "ignored",
        reason: "waiting_message",
      });
    }

    const messageData = body;

    // Log completo para debug
    console.log("🔍 Tipos de conteúdo disponíveis:", {
      hasText: !!messageData.text,
      hasImage: !!messageData.image,
      hasAudio: !!(messageData as any).audio,
      hasVideo: !!(messageData as any).video,
      hasDocument: !!(messageData as any).document,
      allKeys: Object.keys(messageData),
    });

    // Extrair texto da mensagem
    let messageText = "";
    if (messageData.text?.message) {
      messageText = messageData.text.message;
    } else if (messageData.image?.caption) {
      messageText = messageData.image.caption;
    } else {
      console.log(
        "⏭️ Mensagem sem texto, ignorando. Body completo:",
        JSON.stringify(body, null, 2)
      );
      return NextResponse.json({ status: "ignored", reason: "no_text" });
    }

    const phoneNumber = messageData.phone;
    const senderName =
      messageData.senderName || messageData.chatName || "Cliente";

    // Filtrar mensagens de grupos (números com "-" ou "@g.us")
    if (phoneNumber.includes("-") || phoneNumber.includes("@g.us")) {
      console.log(
        `⏭️ Mensagem de grupo ignorada: ${phoneNumber}`
      );
      return NextResponse.json({ status: "ignored", reason: "group_message" });
    }

    console.log(
      `💬 Mensagem de ${senderName} (${phoneNumber}): ${messageText}`
    );

    const conversation = await getOrCreateSession(phoneNumber, senderName);

    // Histórico da sessão atual (ordem cronológica)
    const previousMessages = await prisma.message.findMany({
      where: { conversationId: conversation.id, role: { in: ["USER", "ASSISTANT"] } },
      orderBy: { timestamp: "desc" },
      take: HISTORY_LIMIT,
    });
    const history: HistoryMessage[] = previousMessages.reverse().map((m) => ({
      role: m.role === "USER" ? "user" : "assistant",
      content: m.content,
    }));
    history.push({ role: "user", content: messageText });

    await prisma.message.create({
      data: { conversationId: conversation.id, role: "USER", content: messageText },
    });

    // Atendente humano assumiu este paciente: o bot só registra a mensagem
    if (await isBotPaused(phoneNumber)) {
      await prisma.conversation.update({ where: { id: conversation.id }, data: { status: "WAITING_AGENT" } });
      console.log("⏸️ Bot pausado para este paciente; mensagem registrada sem resposta");
      return NextResponse.json({ status: "paused", conversationId: conversation.id });
    }

    let reply: string;
    let actions: AgentAction[] = [];
    try {
      console.log("🤖 Processando com agente de agendamento...");
      const result = await runSchedulingAgent(history, {
        phoneNumber,
        senderName,
        conversationId: conversation.id,
      });
      reply = result.reply;
      actions = result.actions;
      console.log("🤖 Resposta:", reply, "| ações:", actions);
    } catch (error) {
      console.error("❌ Erro no agente de IA:", error);
      reply =
        "Desculpe, estamos com uma instabilidade no momento. " +
        "Por favor, tente novamente em instantes ou ligue (11) 4184-4602.";
    }

    await prisma.message.create({
      data: { conversationId: conversation.id, role: "ASSISTANT", content: reply },
    });

    // Agendou/remarcou/cancelou: encerra a sessão; a próxima mensagem começa uma nova
    if (actions.some((a) => a === "booked" || a === "rescheduled" || a === "cancelled")) {
      await prisma.conversation.update({
        where: { id: conversation.id },
        data: { status: "CLOSED" },
      });
    }

    await zapiService.sendText({ phone: phoneNumber, message: reply });
    console.log("✅ Resposta enviada com sucesso!");

    return NextResponse.json({
      status: "success",
      actions,
      conversationId: conversation.id,
    });
  } catch (error) {
    console.error("❌ Erro ao processar webhook Z-API:", error);
    return NextResponse.json(
      {
        error: "Internal server error",
        details: error instanceof Error ? error.message : "Unknown error",
      },
      { status: 500 }
    );
  }
}

/**
 * Retorna a sessão de conversa em andamento deste telefone, ou cria uma nova.
 * Sessões encerradas (CLOSED) ou inativas há mais de SESSION_TIMEOUT_MS não são reaproveitadas,
 * para que o histórico de atendimentos antigos não confunda a IA.
 */
async function getOrCreateSession(phoneNumber: string, senderName: string) {
  const open = await prisma.conversation.findFirst({
    where: { phoneNumber, status: { not: "CLOSED" } },
    orderBy: { createdAt: "desc" },
    include: { messages: { orderBy: { timestamp: "desc" }, take: 1, select: { timestamp: true } } },
  });

  if (open) {
    const lastActivity = open.messages[0]?.timestamp ?? open.createdAt;
    if (Date.now() - lastActivity.getTime() <= SESSION_TIMEOUT_MS) {
      return open;
    }
    await prisma.conversation.update({ where: { id: open.id }, data: { status: "CLOSED" } });
  }

  const created = await prisma.conversation.create({
    data: { phoneNumber, context: { name: senderName }, status: "ACTIVE" },
  });
  console.log("✅ Nova sessão de conversa:", created.id);
  return created;
}

/**
 * GET - Verificação de status (útil para testes)
 */
export async function GET() {
  try {
    const status = await zapiService.getStatus();
    return NextResponse.json({
      status: "webhook_active",
      zapiStatus: status,
    });
  } catch (error) {
    return NextResponse.json(
      { error: "Z-API service unavailable" },
      { status: 503 }
    );
  }
}
