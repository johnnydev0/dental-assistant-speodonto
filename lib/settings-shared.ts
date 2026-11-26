// Tipos, valores padrão e validação das configurações da clínica.
// Sem dependências de servidor: pode ser importado pelas telas do painel.

import { z } from "zod";
import conveniosData from "@/lib/convenios.json";
import { SERVICES } from "@/lib/catalog";

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

const timeList = z
  .array(z.string().regex(TIME, "Horário deve estar no formato HH:MM"))
  .transform((list) => Array.from(new Set(list)).sort());

const nameList = z
  .array(z.string().trim().min(1).max(80))
  .transform((list) => Array.from(new Map(list.map((v) => [v.toLowerCase(), v])).values()));

export const settingsSchema = z.object({
  convenios: nameList,
  services: nameList.refine((l) => l.length > 0, "Cadastre pelo menos um serviço"),
  morningTimes: timeList,
  afternoonTimes: timeList,
  maxDaysAhead: z.number().int().min(1).max(180),
  attendantPhone: z.string().regex(/^\d{12,13}$/, "Telefone com DDI e DDD, só números (ex.: 5511999999999)"),
});

export type ClinicSettings = z.infer<typeof settingsSchema>;

export const DEFAULT_SETTINGS: ClinicSettings = {
  convenios: Array.from(new Set(conveniosData.map((c) => c.trim()))),
  services: SERVICES,
  morningTimes: ["09:30", "10:30", "11:30"],
  afternoonTimes: ["13:00", "14:00", "15:00", "16:00"],
  maxDaysAhead: 30,
  attendantPhone: process.env.ATTENDANT_PHONE || "5511998720327",
};

export const SETTING_KEYS = Object.keys(DEFAULT_SETTINGS) as (keyof ClinicSettings)[];

/** Horários de atendimento em ordem (manhã + tarde) */
export function allTimes(settings: Pick<ClinicSettings, "morningTimes" | "afternoonTimes">): string[] {
  return Array.from(new Set([...settings.morningTimes, ...settings.afternoonTimes])).sort();
}
