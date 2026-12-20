import { createHash } from 'node:crypto';

/**
 * Planilha de vendas exportada da Greenn (Vendas › Exportar, .csv).
 * Serve para trazer o histórico de antes da integração: cada linha vira o(s) aviso(s)
 * que o webhook teria mandado (pago, reembolsado, aguardando pagamento…).
 */

/** CSV comum (vírgula ou ponto e vírgula, aspas duplas, quebra de linha dentro de aspas). */
export function parseCsv(text: string): string[][] {
  const src = text.replace(/^\uFEFF/, '');
  const firstLine = src.slice(0, src.indexOf('\n') === -1 ? src.length : src.indexOf('\n'));
  const sep = (firstLine.match(/;/g)?.length ?? 0) > (firstLine.match(/,/g)?.length ?? 0) ? ';' : ',';
  const rows: string[][] = [];
  let row: string[] = [], cell = '', quoted = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i]!;
    if (quoted) {
      if (c === '"') {
        if (src[i + 1] === '"') { cell += '"'; i++; } else quoted = false;
      } else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === sep) { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && src[i + 1] === '\n') i++;
      row.push(cell); cell = '';
      if (row.some((x) => x.trim() !== '')) rows.push(row);
      row = [];
    } else cell += c;
  }
  row.push(cell);
  if (row.some((x) => x.trim() !== '')) rows.push(row);
  return rows;
}

const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim();

/** "47" / "47.5" / "1.234,56" / "R$ 47,00" → centavos. */
export function moneyCents(raw: string | undefined): number | null {
  const s = (raw ?? '').replace(/R\$|\s/g, '');
  if (!s) return null;
  const n = /,\d{1,2}$/.test(s) ? Number(s.replace(/\./g, '').replace(',', '.')) : Number(s.replace(/,/g, ''));
  return Number.isFinite(n) && n >= 0 && n < 1e9 ? Math.round(n * 100) : null;
}

/** "20/12/2026 00:18:15" → "2026-12-20 00:18:15" (hora local da empresa). */
export function localTime(raw: string | undefined): string | null {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})(?:\s+(\d{2}):(\d{2})(?::(\d{2}))?)?$/.exec((raw ?? '').trim());
  if (!m) return null;
  const [, d, mo, y, h = '00', mi = '00', s = '00'] = m;
  if (Number(mo) < 1 || Number(mo) > 12 || Number(d) < 1 || Number(d) > 31 || Number(h) > 23 || Number(mi) > 59 || Number(s) > 59) return null;
  return `${y}-${mo}-${d} ${h}:${mi}:${s}`;
}

export type CsvSaleEvent = {
  fingerprint: string; kind: string; status: string; saleId: string; productId: string | null; productName: string | null;
  amountCents: number | null; method: string | null; name: string | null; email: string | null; phone: string | null;
  /** Hora local (sem fuso): o banco converte no fuso da empresa. */
  at: string; line: number;
};
export type CsvRead = { events: CsvSaleEvent[]; sales: number; errors: { line: number; message: string }[] };

const KIND: Record<string, string> = {
  paid: 'greenn.paid', waiting_payment: 'greenn.waiting_payment', refused: 'greenn.refused',
  refunded: 'greenn.refunded', chargedback: 'greenn.refunded', abandoned: 'greenn.abandoned',
};

/** Lê a planilha da Greenn e devolve os avisos de cada venda (reembolsada = pago + reembolso). */
export function readGreennCsv(text: string, maxRows = 20_000): CsvRead {
  const rows = parseCsv(text);
  const errors: CsvRead['errors'] = [];
  if (rows.length < 2) return { events: [], sales: 0, errors: [{ line: 1, message: 'A planilha está vazia.' }] };
  const head = rows[0]!.map(norm);
  const col = (...names: string[]) => { for (const n of names) { const i = head.indexOf(norm(n)); if (i >= 0) return i; } return -1; };
  const c = {
    sale: col('Código da venda', 'Codigo da venda', 'ID da venda'), date: col('Data'), name: col('Nome do cliente'), email: col('Email do cliente', 'E-mail do cliente'),
    method: col('Método de pagamento', 'Metodo de pagamento'), gross: col('Valor Bruto'), phone: col('Telefone'), product: col('Nome do produto'),
    productId: col('Código do Produto', 'Codigo do produto'), status: col('Status da venda'), paidAt: col('Data de pagamento'), refundAt: col('Data de reembolso'),
  };
  if (c.sale < 0 || c.status < 0 || c.date < 0) {
    return { events: [], sales: 0, errors: [{ line: 1, message: 'Não parece a planilha de vendas da Greenn: faltam as colunas "Código da venda", "Data" ou "Status da venda".' }] };
  }
  const events: CsvSaleEvent[] = [];
  let sales = 0;
  for (let i = 1; i < rows.length && i <= maxRows; i++) {
    const r = rows[i]!;
    const get = (k: number) => (k >= 0 ? (r[k] ?? '').trim() : '');
    const line = i + 1;
    const saleId = get(c.sale);
    const status = get(c.status).toLowerCase();
    if (!/^[A-Za-z0-9_-]{1,40}$/.test(saleId)) { errors.push({ line, message: 'Código da venda vazio ou inválido.' }); continue; }
    const created = localTime(get(c.date));
    if (!created) { errors.push({ line, message: `Data inválida: "${get(c.date)}".` }); continue; }
    const email = get(c.email).toLowerCase();
    const base = {
      saleId, productId: get(c.productId).slice(0, 40) || null, productName: get(c.product).slice(0, 300) || null,
      amountCents: moneyCents(get(c.gross)), method: get(c.method).toUpperCase().slice(0, 40) || null,
      name: get(c.name).slice(0, 200) || null, email: /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email.slice(0, 254) : null,
      phone: get(c.phone).slice(0, 40) || null, line,
    };
    const ev = (st: string, at: string) => events.push({
      ...base, status: st, kind: KIND[st] ?? 'ignorado', at,
      fingerprint: createHash('sha256').update(['planilha', saleId, st].join('|')).digest('hex'),
    });
    sales++;
    if (status === 'refunded' || status === 'chargedback') {
      ev('paid', localTime(get(c.paidAt)) ?? created);
      ev(status, localTime(get(c.refundAt)) ?? localTime(get(c.paidAt)) ?? created);
    } else if (status === 'paid') {
      ev('paid', localTime(get(c.paidAt)) ?? created);
    } else if (/^[a-z_]{1,40}$/.test(status)) {
      ev(status, created);
    } else {
      errors.push({ line, message: `Status desconhecido: "${get(c.status)}".` });
      sales--;
    }
  }
  if (rows.length - 1 > maxRows) errors.push({ line: maxRows + 2, message: `Só as primeiras ${maxRows} linhas foram lidas. Exporte por partes.` });
  return { events, sales, errors };
}
