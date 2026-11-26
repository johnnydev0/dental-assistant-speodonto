// Catálogo compartilhado entre o bot e o painel.
// (Fase 3 move estas listas para a tela de Configurações.)

export const SERVICES = [
  "Avaliação/Consulta inicial",
  "Limpeza/Profilaxia",
  "Restauração",
  "Extração",
  "Canal",
  "Clareamento",
  "Implantes",
  "Aparelho ortodôntico",
  "Manutenção de aparelho",
  "Prótese",
  "Conserto de prótese",
  "Periodontia",
  "Atendimento domiciliar",
  "Outro",
];

export const DEFAULT_DURATION_MINUTES = 60;

/** Opções de select, incluindo o valor atual quando ele não está na lista (ex.: texto livre vindo do bot) */
export function optionsWithCurrent(values: string[], current?: string) {
  const list = current && !values.some((v) => v.toLowerCase() === current.toLowerCase()) ? [current, ...values] : values;
  return list.map((v) => ({ value: v, label: v }));
}
