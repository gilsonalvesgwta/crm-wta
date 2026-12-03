// Relatório das campanhas de voz: atendimento, quanto tempo ouviram e teclas.

export type VoiceCounts = {
  total: number; called: number; inProgress: number; answered: number; machine: number; noAnswer: number; busy: number; failed: number;
  notCalled: number; pressed: number; whatsappSent: number; smsSent: number;
  /** Encerradas porque a operadora não informou o resultado. */
  silent: number;
  /** WhatsApp de depois da ligação esperando a vez na fila. */
  whatsappQueued: number;
  /** WhatsApp pelo resultado, enviados: atendeu, caixa postal, não atendeu. */
  waAnswered?: number; waMachine?: number; waMissed?: number;
};

export type VoiceReport = VoiceCounts & {
  /** Duração da mensagem usada para "ouviram até o final" (segundos). */
  messageSeconds: number | null;
  messageEstimated: boolean;
  earlySeconds: number;
  /** Atenderam e a operadora informou quanto tempo ficaram na linha. */
  withSeconds: number;
  listenedAll: number | null;
  hungUpEarly: number;
  avgSeconds: number | null;
  medianSeconds: number | null;
  /** Ainda na linha em cada segundo marcado (atenderam com duração informada). */
  retention: { second: number; count: number }[];
  buckets: { label: string; count: number }[];
  keys: { key: string; count: number }[];
  /** Atendidas pela operadora: pessoa + caixa postal (o que o painel da operadora conta como atendida). */
  reached: number;
  /** Pessoa com certeza: apertou tecla ou desligou antes do fim (a caixa postal grava o áudio inteiro). */
  confirmedPeople: number;
  /** Ouviram até o final sem apertar tecla: pessoa ou caixa postal que a operadora não identificou. */
  listenedNoKey: number | null;
  /** Caixa postal com duração informada, quantas gravaram o áudio inteiro e o tempo médio (fora das contas de quem atendeu). */
  machineWithSeconds: number;
  machineListenedAll: number | null;
  machineAvgSeconds: number | null;
};

const BUCKETS: [string, number, number][] = [
  ['Até 5 s', 0, 5], ['5 a 10 s', 5, 10], ['10 a 20 s', 10, 20], ['20 a 30 s', 20, 30], ['30 a 60 s', 30, 60], ['Mais de 60 s', 60, Infinity],
];

/** Monta o relatório a partir das contagens, das durações (de quem atendeu) e das teclas. */
export function buildVoiceReport(c: VoiceCounts, durations: number[], keys: { key: string; count: number }[],
  o: { messageSeconds: number | null; messageEstimated: boolean; earlySeconds: number;
    /** Durações da caixa postal; durações e total de quem atendeu e apertou tecla. */
    machineDurations?: number[]; pressedDurations?: number[]; answeredPressed?: number }): VoiceReport {
  const d = durations.filter((x) => Number.isFinite(x) && x >= 0).sort((a, b) => a - b);
  const full = o.messageSeconds && o.messageSeconds > 0 ? o.messageSeconds : null;
  // Tolerância de 1 segundo: a operadora arredonda a duração.
  const listenedAll = full ? d.filter((x) => x >= full - 1).length : null;
  const avg = d.length ? Math.round((d.reduce((s, x) => s + x, 0) / d.length) * 10) / 10 : null;
  const median = d.length ? (d.length % 2 ? d[(d.length - 1) / 2]! : (d[d.length / 2 - 1]! + d[d.length / 2]!) / 2) : null;
  const top = full ?? Math.min(120, d.at(-1) ?? 0);
  const step = full ? Math.max(1, Math.ceil(full / 10)) : 5;
  const retention: { second: number; count: number }[] = [];
  if (d.length && top > 0) {
    for (let s = 0; s < top; s += step) retention.push({ second: s, count: d.filter((x) => x >= s).length });
    retention.push({ second: top, count: d.filter((x) => x >= (full ? top - 1 : top)).length });
  }
  const clean = (xs: number[] | undefined) => (xs ?? []).filter((x) => Number.isFinite(x) && x >= 0);
  const m = clean(o.machineDurations);
  const pd = clean(o.pressedDurations);
  const atEnd = (x: number) => !!full && x >= full - 1;
  const pressed = o.answeredPressed ?? 0;
  // Desligou antes do fim e não apertou tecla (quem apertou já conta como pessoa).
  const hungUpBefore = full ? d.filter((x) => !atEnd(x)).length - pd.filter((x) => !atEnd(x)).length : 0;
  return {
    ...c,
    reached: c.answered + c.machine,
    confirmedPeople: Math.min(c.answered, pressed + Math.max(0, hungUpBefore)),
    listenedNoKey: full && listenedAll !== null ? Math.max(0, listenedAll - pd.filter(atEnd).length) : null,
    machineWithSeconds: m.length,
    machineListenedAll: full ? m.filter(atEnd).length : null,
    machineAvgSeconds: m.length ? Math.round((m.reduce((s, x) => s + x, 0) / m.length) * 10) / 10 : null,
    messageSeconds: full, messageEstimated: !!full && o.messageEstimated, earlySeconds: o.earlySeconds,
    withSeconds: d.length, listenedAll, hungUpEarly: d.filter((x) => x < o.earlySeconds).length,
    avgSeconds: avg, medianSeconds: median, retention,
    buckets: BUCKETS.map(([label, a, b]) => ({ label, count: d.filter((x) => x >= a && x < b).length })),
    keys: [...keys].sort((a, b) => a.key.localeCompare(b.key)),
  };
}
