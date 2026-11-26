import { prisma } from "@/lib/prisma";
import { DEFAULT_SETTINGS, SETTING_KEYS, settingsSchema, type ClinicSettings } from "@/lib/settings-shared";

export * from "@/lib/settings-shared";

const CACHE_MS = 30_000;
let cache: { value: ClinicSettings; at: number } | null = null;

/**
 * Configurações atuais: o que estiver salvo no banco sobre os valores padrão.
 * Se a tabela ainda não existir (db push pendente) ou o banco falhar, usa os padrões.
 */
export async function getSettings(): Promise<ClinicSettings> {
  if (cache && Date.now() - cache.at < CACHE_MS) return cache.value;

  const merged: ClinicSettings = { ...DEFAULT_SETTINGS };
  try {
    const rows = await prisma.setting.findMany();
    for (const row of rows) {
      if (!SETTING_KEYS.includes(row.key as keyof ClinicSettings)) continue;
      const field = settingsSchema.shape[row.key as keyof ClinicSettings];
      const parsed = field.safeParse(row.value);
      if (parsed.success) (merged as any)[row.key] = parsed.data;
    }
  } catch (error) {
    console.error("⚠️ Configurações indisponíveis, usando padrões:", error instanceof Error ? error.message : error);
    return merged;
  }

  cache = { value: merged, at: Date.now() };
  return merged;
}

export async function saveSettings(input: unknown): Promise<ClinicSettings> {
  const data = settingsSchema.parse(input);
  await prisma.$transaction(
    SETTING_KEYS.map((key) =>
      prisma.setting.upsert({
        where: { key },
        create: { key, value: data[key] as any },
        update: { value: data[key] as any },
      })
    )
  );
  cache = null;
  return getSettings();
}
