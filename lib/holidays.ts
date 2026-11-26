import { addDays } from "@/lib/scheduling/dates";

export interface Holiday {
  date: string; // YYYY-MM-DD
  name: string;
  /** Ponto facultativo (não é feriado oficial; vem desmarcado na importação) */
  optional?: boolean;
}

/** Domingo de Páscoa (algoritmo de Meeus/Jones/Butcher, calendário gregoriano) */
export function easterSunday(year: number): string {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

/** Feriados nacionais do Brasil e os principais pontos facultativos */
export function brazilianHolidays(year: number): Holiday[] {
  const easter = easterSunday(year);
  const fixed = (md: string, name: string): Holiday => ({ date: `${year}-${md}`, name });
  const list: Holiday[] = [
    fixed("01-01", "Confraternização Universal"),
    { date: addDays(easter, -48), name: "Carnaval (segunda)", optional: true },
    { date: addDays(easter, -47), name: "Carnaval (terça)", optional: true },
    { date: addDays(easter, -2), name: "Sexta-feira Santa" },
    fixed("04-21", "Tiradentes"),
    fixed("05-01", "Dia do Trabalho"),
    { date: addDays(easter, 60), name: "Corpus Christi", optional: true },
    fixed("09-07", "Independência do Brasil"),
    fixed("10-12", "Nossa Senhora Aparecida"),
    fixed("11-02", "Finados"),
    fixed("11-15", "Proclamação da República"),
    fixed("11-20", "Dia da Consciência Negra"),
    fixed("12-24", "Véspera de Natal", ),
    fixed("12-25", "Natal"),
    fixed("12-31", "Véspera de Ano Novo"),
  ];
  // Vésperas são pontos facultativos
  for (const h of list) if (h.name.startsWith("Véspera")) h.optional = true;
  return list.sort((x, y) => x.date.localeCompare(y.date));
}
