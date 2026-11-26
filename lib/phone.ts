// Telefones são gravados só com dígitos, no formato 55 + DDD + número
// (o mesmo que a Z-API entrega), para que painel e bot enxerguem o mesmo paciente.

export function normalizePhone(raw: string): string {
  const digits = (raw || "").replace(/\D/g, "");
  if (digits.length === 10 || digits.length === 11) return `55${digits}`;
  return digits;
}

/** Formatos possíveis do mesmo telefone no banco (registros antigos do painel não têm o 55) */
export function phoneVariants(raw: string): string[] {
  const normalized = normalizePhone(raw);
  const variants = new Set([normalized]);
  if (normalized.startsWith("55") && (normalized.length === 12 || normalized.length === 13)) {
    variants.add(normalized.slice(2));
  }
  return Array.from(variants);
}

/** "5511999998888" -> "(11) 99999-8888" */
export function formatPhone(raw: string): string {
  let digits = (raw || "").replace(/\D/g, "");
  if (digits.startsWith("55") && (digits.length === 12 || digits.length === 13)) digits = digits.slice(2);
  if (digits.length === 11) return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`;
  if (digits.length === 10) return `(${digits.slice(0, 2)}) ${digits.slice(2, 6)}-${digits.slice(6)}`;
  return raw;
}

export function whatsappLink(raw: string, text?: string): string {
  const base = `https://wa.me/${normalizePhone(raw)}`;
  return text ? `${base}?text=${encodeURIComponent(text)}` : base;
}

export function telLink(raw: string): string {
  return `tel:+${normalizePhone(raw)}`;
}
