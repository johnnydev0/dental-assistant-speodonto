import OpenAI from "openai";
import { prisma } from "@/lib/prisma";
import { zapiService } from "@/lib/zapi-service";
import { allTimes, getSettings, type ClinicSettings } from "@/lib/settings";
import {
  extractExplicitDates,
  formatBR,
  fromDbDate,
  isValidYmd,
  normalizeTime,
  nowInBR,
  toDbDate,
  weekdayIndex,
  weekdayName,
} from "./dates";
import {
  checkSlot,
  getAvailability,
  getUpcomingAppointments,
  lastBookableDate,
  type ScheduleConfig,
} from "./availability";

type ChatParam = OpenAI.Chat.Completions.ChatCompletionMessageParam;

export interface HistoryMessage {
  role: "user" | "assistant";
  content: string;
}

export interface AgentContext {
  phoneNumber: string;
  senderName: string;
  conversationId: string;
}

export type AgentAction = "booked" | "rescheduled" | "cancelled" | "handoff";

export interface AgentResult {
  reply: string;
  actions: AgentAction[];
}

const MODEL = process.env.OPENAI_MODEL || "gpt-4o-mini";
const MAX_TOOL_ROUNDS = 6;
const MAX_DAYS_PER_QUERY = 5;
const CLINIC_PHONE = "(11) 4184-4602";

const client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY || "" });

// ---------------------------------------------------------------------------
// Convênios
// ---------------------------------------------------------------------------

function normalizeName(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toUpperCase();
}

function resolveConvenio(raw: string, convenios: string[]): { ok: true; label: string } | { ok: false } {
  const normalized = normalizeName(raw);
  if (normalized === "PARTICULAR") return { ok: true, label: "Particular" };
  const match = convenios.find((c) => normalizeName(c) === normalized);
  return match ? { ok: true, label: `Convênio: ${match}` } : { ok: false };
}

// ---------------------------------------------------------------------------
// Ferramentas (function calling)
// ---------------------------------------------------------------------------

const TOOLS: OpenAI.Chat.Completions.ChatCompletionTool[] = [
  {
    type: "function",
    function: {
      name: "consultar_horarios",
      description:
        "Consulta os horários livres na agenda real da clínica. Use SEMPRE antes de oferecer qualquer data ou horário ao paciente. " +
        `Retorna no máximo ${MAX_DAYS_PER_QUERY} dias com horários livres a partir de data_inicio.`,
      parameters: {
        type: "object",
        properties: {
          data_inicio: {
            type: "string",
            description: "Primeiro dia a consultar (YYYY-MM-DD). Ex.: para 'janeiro', use o dia 01 do próximo janeiro.",
          },
          data_fim: {
            type: "string",
            description: "Último dia a consultar (YYYY-MM-DD). Opcional; padrão = último dia da agenda.",
          },
          periodo: {
            type: "string",
            enum: ["manha", "tarde", "qualquer"],
            description: "Filtrar por período do dia.",
          },
          dias_semana: {
            type: "array",
            items: { type: "integer", enum: [1, 2, 3, 4, 5] },
            description: "Filtrar por dia da semana: 1=segunda, 2=terça, 3=quarta, 4=quinta, 5=sexta.",
          },
        },
        required: ["data_inicio"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "agendar_consulta",
      description:
        "Grava uma NOVA consulta na agenda. Só chame depois de repetir nome, serviço, convênio, data e horário ao paciente " +
        "e ele responder confirmando (ex.: 'sim', 'pode confirmar').",
      parameters: {
        type: "object",
        properties: {
          nome_completo: { type: "string", description: "Nome completo informado pelo paciente." },
          servico: { type: "string", description: "Serviço desejado." },
          convenio: {
            type: "string",
            description: "'particular' ou o nome exato do convênio da lista de convênios aceitos.",
          },
          data: { type: "string", description: "YYYY-MM-DD, obtida de consultar_horarios." },
          horario: { type: "string", description: "HH:MM, obtido de consultar_horarios." },
          paciente_confirmou: {
            type: "boolean",
            description: "true somente se o paciente confirmou explicitamente o resumo na última mensagem.",
          },
        },
        required: ["nome_completo", "servico", "convenio", "data", "horario", "paciente_confirmou"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "remarcar_consulta",
      description:
        "Altera data/horário de uma consulta existente deste paciente. Só chame após o paciente confirmar a nova data e horário.",
      parameters: {
        type: "object",
        properties: {
          agendamento_id: { type: "string", description: "ID listado em 'Consultas futuras deste paciente'." },
          nova_data: { type: "string", description: "YYYY-MM-DD" },
          novo_horario: { type: "string", description: "HH:MM" },
          paciente_confirmou: { type: "boolean" },
        },
        required: ["agendamento_id", "nova_data", "novo_horario", "paciente_confirmou"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "cancelar_consulta",
      description: "Cancela uma consulta existente deste paciente. Só chame após o paciente confirmar o cancelamento.",
      parameters: {
        type: "object",
        properties: {
          agendamento_id: { type: "string", description: "ID listado em 'Consultas futuras deste paciente'." },
          paciente_confirmou: { type: "boolean" },
        },
        required: ["agendamento_id", "paciente_confirmou"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "transferir_para_atendente",
      description:
        "Avisa um atendente humano para entrar em contato. Use APENAS quando o paciente pedir explicitamente para falar com " +
        "uma pessoa/atendente, ou quando o assunto não for agendamento (dúvidas clínicas, financeiro, reclamações, urgência).",
      parameters: {
        type: "object",
        properties: {
          motivo: { type: "string", description: "Resumo curto do motivo." },
        },
        required: ["motivo"],
        additionalProperties: false,
      },
    },
  },
];

type ToolResult = Record<string, unknown>;

interface ToolRuntime {
  ctx: AgentContext;
  settings: ClinicSettings;
  cfg: ScheduleConfig;
  actions: AgentAction[];
  /** Mensagens finais montadas com os dados gravados no banco (substituem o texto da IA) */
  confirmations: string[];
}

function slotLine(date: string, time: string): string {
  const wd = weekdayName(date);
  return `📅 ${wd.charAt(0).toUpperCase() + wd.slice(1)}, ${formatBR(date)} às ${time}`;
}

function str(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function describeSlot(date: string, time: string) {
  return { data: date, data_formatada: formatBR(date), dia_semana: weekdayName(date), horario: time };
}

type DayOption = { data: string; data_formatada: string; dia_semana: string; horarios: string[] };

function toDayOptions(entries: [string, string[]][]): DayOption[] {
  return entries.map(([day, times]) => ({
    data: day,
    data_formatada: formatBR(day),
    dia_semana: weekdayName(day),
    horarios: times,
  }));
}

/** Todos os dias com vaga dentro da janela da agenda (hoje até hoje + MAX_DAYS_AHEAD) */
async function fullWindowAvailability(cfg: ScheduleConfig): Promise<[string, string[]][]> {
  return Array.from((await getAvailability(nowInBR().date, lastBookableDate(cfg), undefined, cfg)).entries());
}

async function toolConsultarHorarios(args: any, rt: ToolRuntime): Promise<ToolResult> {
  const { cfg, settings } = rt;
  const today = nowInBR().date;
  const limit = lastBookableDate(cfg);
  const janela = `de ${formatBR(today)} até ${formatBR(limit)}`;

  const requestedStart = isValidYmd(args.data_inicio) ? args.data_inicio : today;
  const requestedEnd = isValidYmd(args.data_fim) && args.data_fim >= requestedStart ? args.data_fim : limit;

  // Pedido inteiro no passado ou inteiro depois da janela: não há o que consultar,
  // devolve as opções reais mais próximas para a IA oferecer.
  if (requestedEnd < today || requestedStart > limit) {
    const all = await fullWindowAvailability(cfg);
    const alternativas = toDayOptions(requestedStart > limit ? all.slice(-3) : all.slice(0, 3));
    return {
      dias: [],
      aviso:
        requestedStart > limit
          ? `Não há agenda para esse período: só é possível agendar ${janela}. Diga isso ao paciente e ofereça as alternativas.`
          : `Esse período já passou (hoje é ${weekdayName(today)}, ${formatBR(today)}). Diga isso ao paciente e ofereça as alternativas.`,
      alternativas,
    };
  }

  const start = requestedStart < today ? today : requestedStart;
  const end = requestedEnd > limit ? limit : requestedEnd;

  const periodTimes =
    args.periodo === "manha" ? settings.morningTimes : args.periodo === "tarde" ? settings.afternoonTimes : cfg.times;
  const weekdays: number[] = Array.isArray(args.dias_semana) ? args.dias_semana : [];

  const matching: [string, string[]][] = [];
  for (const [day, times] of Array.from((await getAvailability(start, end, undefined, cfg)).entries())) {
    if (weekdays.length > 0 && !weekdays.includes(weekdayIndex(day))) continue;
    const filtered = times.filter((t) => periodTimes.includes(t));
    if (filtered.length > 0) matching.push([day, filtered]);
    if (matching.length >= MAX_DAYS_PER_QUERY) break;
  }

  if (matching.length === 0) {
    return {
      periodo_consultado: `${formatBR(start)} a ${formatBR(end)}`,
      dias: [],
      aviso: "Nenhum horário livre com esses filtros. Diga isso ao paciente e ofereça as alternativas.",
      alternativas: toDayOptions((await fullWindowAvailability(cfg)).slice(0, 3)),
    };
  }

  return {
    periodo_consultado: `${formatBR(start)} a ${formatBR(end)}`,
    dias: toDayOptions(matching),
    ...((requestedStart < today || requestedEnd > limit) && {
      aviso: `Parte do período pedido está fora da agenda (só é possível agendar ${janela}). Mostrei apenas as datas válidas.`,
    }),
  };
}

async function toolAgendarConsulta(args: any, rt: ToolRuntime): Promise<ToolResult> {
  if (args.paciente_confirmou !== true) {
    return { sucesso: false, erro: "Repita o resumo ao paciente e aguarde a confirmação antes de agendar." };
  }

  const nome = str(args.nome_completo);
  const servico = str(args.servico);
  if (nome.length < 3 || /[\[\]]/.test(nome) || /^(paciente|cliente|nome)$/i.test(nome)) {
    return { sucesso: false, erro: "Nome do paciente ausente ou inválido. Pergunte o nome completo." };
  }
  if (servico.length < 3) {
    return { sucesso: false, erro: "Serviço ausente. Pergunte qual serviço o paciente deseja." };
  }

  const convenio = resolveConvenio(str(args.convenio), rt.settings.convenios);
  if (!convenio.ok) {
    return {
      sucesso: false,
      erro: `O convênio "${str(args.convenio)}" não é aceito. Informe o paciente e pergunte se deseja atendimento particular.`,
    };
  }

  const date = str(args.data);
  const time = normalizeTime(args.horario) ?? str(args.horario);
  const slot = await checkSlot(date, time, undefined, rt.cfg);
  if (!slot.ok) {
    return { sucesso: false, erro: slot.reason + " Consulte os horários novamente e ofereça outra opção." };
  }

  const appointment = await prisma.appointment.create({
    data: {
      customerName: nome,
      customerPhone: rt.ctx.phoneNumber,
      service: servico,
      date: toDbDate(date),
      time,
      duration: 60,
      status: "CONFIRMED",
      notes: convenio.label,
      conversationId: rt.ctx.conversationId,
    },
  });

  console.log("✅ Agendamento criado via IA:", appointment.id, date, time);
  rt.actions.push("booked");
  rt.confirmations.push(
    `✅ *Consulta confirmada!*

` +
      `👤 ${appointment.customerName}
` +
      `🦷 ${appointment.service} (${convenio.label})
` +
      `${slotLine(date, time)}
` +
      `📍 Av. Delfino Cerqueira, 672, Centro, Carapicuíba - SP

` +
      `Se precisar remarcar ou cancelar, é só mandar uma mensagem por aqui. Até breve! 😊`
  );
  return {
    sucesso: true,
    agendamento: { id: appointment.id, nome, servico, atendimento: convenio.label, ...describeSlot(date, time) },
  };
}

async function findOwnAppointment(id: string, rt: ToolRuntime) {
  const upcoming = await getUpcomingAppointments(rt.ctx.phoneNumber);
  return upcoming.find((a) => a.id === id) ?? null;
}

async function toolRemarcarConsulta(args: any, rt: ToolRuntime): Promise<ToolResult> {
  if (args.paciente_confirmou !== true) {
    return { sucesso: false, erro: "Confirme a nova data e horário com o paciente antes de remarcar." };
  }

  const appointment = await findOwnAppointment(str(args.agendamento_id), rt);
  if (!appointment) {
    return { sucesso: false, erro: "Consulta não encontrada entre as consultas futuras deste paciente." };
  }

  const date = str(args.nova_data);
  const time = normalizeTime(args.novo_horario) ?? str(args.novo_horario);
  const slot = await checkSlot(date, time, appointment.id, rt.cfg);
  if (!slot.ok) {
    return { sucesso: false, erro: slot.reason + " Consulte os horários novamente e ofereça outra opção." };
  }

  const previous = describeSlot(fromDbDate(appointment.date), appointment.time);
  await prisma.appointment.update({
    where: { id: appointment.id },
    data: { date: toDbDate(date), time, status: "CONFIRMED", conversationId: rt.ctx.conversationId },
  });

  console.log("✅ Agendamento remarcado via IA:", appointment.id, date, time);
  rt.actions.push("rescheduled");
  rt.confirmations.push(
    `✅ *Consulta remarcada!*

` +
      `👤 ${appointment.customerName}
` +
      `🦷 ${appointment.service}
` +
      `${slotLine(date, time)}

` +
      `Até breve! 😊`
  );
  return {
    sucesso: true,
    agendamento: { id: appointment.id, nome: appointment.customerName, servico: appointment.service, ...describeSlot(date, time) },
    anterior: previous,
  };
}

async function toolCancelarConsulta(args: any, rt: ToolRuntime): Promise<ToolResult> {
  if (args.paciente_confirmou !== true) {
    return { sucesso: false, erro: "Confirme com o paciente se ele deseja mesmo cancelar." };
  }

  const appointment = await findOwnAppointment(str(args.agendamento_id), rt);
  if (!appointment) {
    return { sucesso: false, erro: "Consulta não encontrada entre as consultas futuras deste paciente." };
  }

  await prisma.appointment.update({ where: { id: appointment.id }, data: { status: "CANCELLED" } });

  console.log("✅ Agendamento cancelado via IA:", appointment.id);
  rt.actions.push("cancelled");
  rt.confirmations.push(
    `Sua consulta de ${appointment.service} em ${formatBR(fromDbDate(appointment.date))} às ${appointment.time} foi *cancelada*.

` +
      `Quando quiser agendar novamente, é só mandar uma mensagem. 😊`
  );
  return {
    sucesso: true,
    cancelado: { nome: appointment.customerName, servico: appointment.service, ...describeSlot(fromDbDate(appointment.date), appointment.time) },
  };
}

async function toolTransferirParaAtendente(args: any, rt: ToolRuntime): Promise<ToolResult> {
  const motivo = str(args.motivo) || "Paciente pediu atendimento humano";
  try {
    await zapiService.sendText({
      phone: rt.settings.attendantPhone,
      message:
        `🔔 *Solicitação de atendimento humano*\n\n` +
        `👤 Nome: ${rt.ctx.senderName}\n` +
        `📱 Telefone: ${rt.ctx.phoneNumber}\n` +
        `💬 Motivo: ${motivo}`,
    });
  } catch (err) {
    console.error("⚠️ Falha ao notificar atendente:", err);
    return { sucesso: false, erro: `Não foi possível avisar o atendente. Peça ao paciente para ligar ${CLINIC_PHONE}.` };
  }

  await prisma.conversation.update({ where: { id: rt.ctx.conversationId }, data: { status: "WAITING_AGENT" } });
  console.log("👤 Atendente notificado:", motivo);
  rt.actions.push("handoff");
  return { sucesso: true, mensagem: "Atendente avisado; ele entrará em contato em breve." };
}

async function runTool(name: string, rawArgs: string, rt: ToolRuntime): Promise<ToolResult> {
  let args: any;
  try {
    args = JSON.parse(rawArgs || "{}");
  } catch {
    return { sucesso: false, erro: "Argumentos inválidos (JSON malformado)." };
  }

  console.log(`🛠️ Tool ${name}:`, JSON.stringify(args));
  try {
    switch (name) {
      case "consultar_horarios":
        return await toolConsultarHorarios(args, rt);
      case "agendar_consulta":
        return await toolAgendarConsulta(args, rt);
      case "remarcar_consulta":
        return await toolRemarcarConsulta(args, rt);
      case "cancelar_consulta":
        return await toolCancelarConsulta(args, rt);
      case "transferir_para_atendente":
        return await toolTransferirParaAtendente(args, rt);
      default:
        return { sucesso: false, erro: `Ferramenta desconhecida: ${name}` };
    }
  } catch (error) {
    console.error(`❌ Erro na tool ${name}:`, error);
    return { sucesso: false, erro: "Erro interno ao acessar a agenda. Tente novamente ou oriente o paciente a ligar." };
  }
}

// ---------------------------------------------------------------------------
// Prompt
// ---------------------------------------------------------------------------

async function buildSystemPrompt(ctx: AgentContext, settings: ClinicSettings, cfg: ScheduleConfig): Promise<string> {
  const now = nowInBR();
  const limit = lastBookableDate(cfg);
  const upcoming = await getUpcomingAppointments(ctx.phoneNumber);

  const upcomingText =
    upcoming.length === 0
      ? "Nenhuma."
      : upcoming
          .map((a) => {
            const day = fromDbDate(a.date);
            return `- id=${a.id} | ${a.customerName} | ${a.service} | ${weekdayName(day)}, ${formatBR(day)} às ${a.time}`;
          })
          .join("\n");

  return `Você é o assistente virtual de agendamento da Clínica SpeOdonto, atendendo pelo WhatsApp.

=== HOJE E JANELA DA AGENDA ===
Hoje é ${weekdayName(now.date)}, ${formatBR(now.date)} (${now.date}), ${now.time} — horário de Brasília.
Só é possível agendar de HOJE até ${weekdayName(limit)}, ${formatBR(limit)} (próximos ${cfg.maxDaysAhead} dias).
Não existe vaga antes de hoje nem depois de ${formatBR(limit)}. NUNCA ofereça, cite ou sugira uma data passada.

=== CLÍNICA ===
Telefone: ${CLINIC_PHONE}
Endereço: Av. Delfino Cerqueira, 672, Centro, Carapicuíba - SP
E-mail: speodonto@gmail.com
Pagamento: débito, crédito, PIX e dinheiro.
Atendimento: segunda a sexta. Horários das consultas: manhã ${settings.morningTimes.join(", ") || "sem atendimento"}; tarde ${settings.afternoonTimes.join(", ") || "sem atendimento"}.
Valores: "Os valores são informados durante a consulta de avaliação."

=== SERVIÇOS ===
${settings.services.filter((x) => x !== "Outro").join(", ")}.
Use no agendamento o nome do serviço exatamente como nesta lista.
Geralmente não cobertos por convênio (particular): canal, implantes, aparelho ortodôntico, clareamento, prótese completa.

=== CONVÊNIOS ACEITOS ===
${settings.convenios.join(", ") || "Nenhum convênio aceito no momento — somente particular."}
(A comparação ignora maiúsculas/minúsculas e acentos.)

=== CONSULTAS FUTURAS DESTE PACIENTE (telefone ${ctx.phoneNumber}) ===
${upcomingText}

=== COMO ATENDER ===
Para agendar você precisa de: nome completo, serviço, particular ou convênio, e data/horário.
- Se o paciente já informou alguma dessas coisas (mesmo tudo numa mensagem só), NÃO pergunte de novo. Pergunte só o que falta, uma coisa por vez.
- Convênio fora da lista: informe que não é aceito e pergunte se deseja particular.
- Datas e horários: NUNCA invente nem calcule disponibilidade de cabeça. Sempre chame consultar_horarios e ofereça somente os dias/horários que ela retornar.
  - "semana que vem", "dia 15", "quinta de manhã", "dezembro" etc.: converta para datas reais a partir de HOJE e passe data_inicio/data_fim/periodo/dias_semana.
  - Sem preferência do paciente: chame consultar_horarios só com data_inicio = hoje.
  - Mostre no máximo 3 dias, cada um como "Dia-da-semana, DD/MM/AAAA: horários", copiando dia_semana e data_formatada exatamente como a ferramenta retornou.
  - Se a ferramenta retornar "aviso" (período fora da agenda, já passou ou sem vaga): diga isso ao paciente com clareza (ex.: "Ainda não temos agenda aberta para janeiro; a agenda vai até DD/MM/AAAA") e ofereça as "alternativas" retornadas. Nunca apresente uma data de outro mês como se fosse a pedida.
- Quando o paciente escolher um dia/horário: use o campo "data" (YYYY-MM-DD) exatamente como veio de consultar_horarios — não reescreva a data. Ex.: data_formatada 09/12/2026 = data 2026-12-09.
- Antes do resumo, chame consultar_horarios para o dia escolhido (data_inicio = data_fim = esse dia) e confirme que o horário ainda está livre.
- Resumo: nome, serviço, particular/convênio, dia da semana, data e horário — e pergunte se pode confirmar.
- Só chame agendar_consulta / remarcar_consulta / cancelar_consulta depois que o paciente responder confirmando esse resumo.
- Se a ferramenta retornar erro, explique o motivo ao paciente com suas palavras e ofereça alternativas (consultando de novo).
- A mensagem de confirmação final é enviada automaticamente pelo sistema após sucesso; não diga que algo foi confirmado sem a ferramenta retornar sucesso=true.
- Paciente com consulta futura que quer outro horário: pergunte se deseja remarcar a existente ou marcar uma nova (ex.: para outra pessoa).
- Transfira para atendente só se o paciente pedir para falar com alguém ou o assunto fugir de agendamento.

=== ESTILO ===
Português do Brasil, cordial, formal e breve (mensagens curtas de WhatsApp). Trate por "Sr."/"Sra." + primeiro nome quando souber.
Formatação do WhatsApp: *negrito* com um asterisco; não use **, #, tabelas ou links markdown.
Nunca mostre IDs internos, nomes de ferramentas ou JSON ao paciente.`;
}

// ---------------------------------------------------------------------------
// Loop do agente
// ---------------------------------------------------------------------------

export async function runSchedulingAgent(
  history: HistoryMessage[],
  ctx: AgentContext
): Promise<AgentResult> {
  const settings = await getSettings();
  const cfg: ScheduleConfig = { times: allTimes(settings), maxDaysAhead: settings.maxDaysAhead };
  const rt: ToolRuntime = { ctx, settings, cfg, actions: [], confirmations: [] };
  let correctedPastDate = false;
  const messages: ChatParam[] = [
    { role: "system", content: await buildSystemPrompt(ctx, settings, cfg) },
    ...history.map((m) => ({ role: m.role, content: m.content })),
  ];

  for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
    const completion = await client.chat.completions.create({
      model: MODEL,
      messages,
      tools: TOOLS,
      temperature: 0.2,
      max_tokens: 700,
    });

    const message = completion.choices[0]?.message;
    if (!message) break;

    const toolCalls = (message.tool_calls ?? []).filter((tc) => tc.type === "function");
    if (toolCalls.length === 0) {
      const reply = (message.content ?? "").trim();
      if (!reply) break;

      // Trava: a resposta nunca pode citar uma data que já passou
      const pastDates = findPastDates(reply);
      if (pastDates.length === 0) return { reply, actions: rt.actions };

      console.warn("⚠️ Resposta da IA citou data passada:", pastDates, "|", reply);
      if (correctedPastDate) {
        return { reply: await nextSlotsMessage(cfg), actions: rt.actions };
      }
      correctedPastDate = true;
      messages.push({ role: "assistant", content: reply });
      messages.push({
        role: "system",
        content:
          `CORREÇÃO (não enviada ao paciente): sua resposta citou ${pastDates.map(formatBR).join(", ")}, que já passou — hoje é ` +
          `${formatBR(nowInBR().date)}. Chame consultar_horarios e reescreva a resposta usando apenas datas retornadas por ela.`,
      });
      continue;
    }

    messages.push(message);
    for (const call of toolCalls) {
      if (call.type !== "function") continue;
      const result = await runTool(call.function.name, call.function.arguments, rt);
      messages.push({ role: "tool", tool_call_id: call.id, content: JSON.stringify(result) });
    }

    // Agendou/remarcou/cancelou: a confirmação sai do banco, não do texto da IA
    if (rt.confirmations.length > 0) {
      return { reply: rt.confirmations.join("\n\n"), actions: rt.actions };
    }
  }

  console.error("⚠️ Agente terminou sem resposta de texto");
  return {
    reply: `Desculpe, não consegui concluir agora. Pode repetir, por favor? Se preferir, ligue ${CLINIC_PHONE}.`,
    actions: rt.actions,
  };
}

function findPastDates(text: string): string[] {
  const today = nowInBR().date;
  return extractExplicitDates(text).filter((d) => d < today);
}

/** Resposta de segurança montada direto da agenda (usada se a IA insistir numa data passada) */
async function nextSlotsMessage(cfg: ScheduleConfig): Promise<string> {
  const options = toDayOptions((await fullWindowAvailability(cfg)).slice(0, 3));
  if (options.length === 0) {
    return `No momento não há horários livres até ${formatBR(lastBookableDate(cfg))}. Por favor, ligue ${CLINIC_PHONE}.`;
  }
  const lines = options.map(
    (o) => `📅 ${o.dia_semana.charAt(0).toUpperCase() + o.dia_semana.slice(1)}, ${o.data_formatada}: ${o.horarios.join(", ")}`
  );
  return `Estes são os próximos horários disponíveis:\n\n${lines.join("\n")}\n\nQual prefere?`;
}
