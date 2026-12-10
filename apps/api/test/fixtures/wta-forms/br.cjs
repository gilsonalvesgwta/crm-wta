/* Utilitários para o público brasileiro — usado no navegador e no servidor */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.BR = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const STATES = [
    ['AC', 'Acre'], ['AL', 'Alagoas'], ['AP', 'Amapá'], ['AM', 'Amazonas'], ['BA', 'Bahia'],
    ['CE', 'Ceará'], ['DF', 'Distrito Federal'], ['ES', 'Espírito Santo'], ['GO', 'Goiás'],
    ['MA', 'Maranhão'], ['MT', 'Mato Grosso'], ['MS', 'Mato Grosso do Sul'], ['MG', 'Minas Gerais'],
    ['PA', 'Pará'], ['PB', 'Paraíba'], ['PR', 'Paraná'], ['PE', 'Pernambuco'], ['PI', 'Piauí'],
    ['RJ', 'Rio de Janeiro'], ['RN', 'Rio Grande do Norte'], ['RS', 'Rio Grande do Sul'],
    ['RO', 'Rondônia'], ['RR', 'Roraima'], ['SC', 'Santa Catarina'], ['SP', 'São Paulo'],
    ['SE', 'Sergipe'], ['TO', 'Tocantins']
  ].map(([uf, name]) => ({ uf, name }));
  const ABROAD = { uf: 'EX', name: 'Moro fora do Brasil' };

  const COUNTRIES = [
    ['BR', '+55', 'Brasil', '🇧🇷'], ['US', '+1', 'Estados Unidos', '🇺🇸'], ['PT', '+351', 'Portugal', '🇵🇹'],
    ['ES', '+34', 'Espanha', '🇪🇸'], ['GB', '+44', 'Reino Unido', '🇬🇧'], ['IE', '+353', 'Irlanda', '🇮🇪'],
    ['IT', '+39', 'Itália', '🇮🇹'], ['DE', '+49', 'Alemanha', '🇩🇪'], ['FR', '+33', 'França', '🇫🇷'],
    ['JP', '+81', 'Japão', '🇯🇵'], ['CA', '+1', 'Canadá', '🇨🇦'], ['AU', '+61', 'Austrália', '🇦🇺'],
    ['CH', '+41', 'Suíça', '🇨🇭'], ['NL', '+31', 'Holanda', '🇳🇱'], ['BE', '+32', 'Bélgica', '🇧🇪'],
    ['AR', '+54', 'Argentina', '🇦🇷'], ['PY', '+595', 'Paraguai', '🇵🇾'], ['UY', '+598', 'Uruguai', '🇺🇾'],
    ['CL', '+56', 'Chile', '🇨🇱'], ['MX', '+52', 'México', '🇲🇽'], ['AE', '+971', 'Emirados Árabes', '🇦🇪']
  ].map(([code, dial, name, flag]) => ({ code, dial, name, flag }));

  const DDDS = new Set([11,12,13,14,15,16,17,18,19,21,22,24,27,28,31,32,33,34,35,37,38,41,42,43,44,45,46,47,48,49,51,53,54,55,61,62,63,64,65,66,67,68,69,71,73,74,75,77,79,81,82,83,84,85,86,87,88,89,91,92,93,94,95,96,97,98,99]);

  const digits = (s) => String(s == null ? '' : s).replace(/\D/g, '');

  function maskPhoneBR(v) {
    const d = digits(v).slice(0, 11);
    if (d.length <= 2) return d.length ? '(' + d : '';
    if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
    if (d.length <= 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
    return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
  }

  /**
   * Interpreta o que a pessoa digitou ou colou: "+55 48 99999-1234", "5548999991234",
   * "048 99999 1234", "015 48 99999-1234" (código de operadora), "+351 912 345 678"...
   */
  function parsePhoneInput(raw, dial) {
    const s = String(raw == null ? '' : raw).trim();
    let d = digits(s);
    if (s.startsWith('+') || s.startsWith('00')) {
      if (s.startsWith('00')) d = d.slice(2);
      const c = COUNTRIES.slice().sort((a, b) => b.dial.length - a.dial.length).find((c) => d.startsWith(c.dial.slice(1)));
      if (c) { d = d.slice(c.dial.length - 1); dial = c.dial; }
    }
    dial = dial || '+55';
    if (dial === '+55') {
      d = d.replace(/^0+/, '');
      if (d.length >= 12 && d.startsWith('55')) d = d.slice(2);
      if (d.length > 11) d = d.slice(-11);
    }
    return { dial, national: d };
  }

  /** Aceita "(48) 99999-0000", "+55 48 ...", ou { country:'+351', number:'...' } */
  function normalizePhone(value) {
    if (!value) return null;
    let dial = '+55', num = '';
    if (typeof value === 'object') { dial = value.country || '+55'; num = digits(value.number); }
    else {
      const s = String(value).trim();
      if (s.startsWith('+')) {
        const d = digits(s);
        if (d.startsWith('55') && (d.length === 12 || d.length === 13)) { dial = '+55'; num = d.slice(2); }
        else return d.length >= 8 && d.length <= 15 ? { e164: '+' + d, valid: true, br: false, display: s } : null;
      } else num = parsePhoneInput(s, '+55').national;
    }
    if (dial === '+55') {
      if (num.startsWith('55') && num.length >= 12) num = num.slice(2);
      if (num.startsWith('0')) num = num.replace(/^0+/, '');
      const ddd = Number(num.slice(0, 2));
      const valid = (num.length === 11 && num[2] === '9' || num.length === 10) && DDDS.has(ddd);
      return { e164: '+55' + num, valid, br: true, ddd: num.slice(0, 2), display: maskPhoneBR(num) };
    }
    const valid = num.length >= 6 && num.length <= 14;
    return { e164: dial + num, valid, br: false, display: dial + ' ' + num };
  }

  function validCPF(v) {
    const c = digits(v);
    if (c.length !== 11 || /^(\d)\1+$/.test(c)) return false;
    let s = 0;
    for (let i = 0; i < 9; i++) s += +c[i] * (10 - i);
    let r = (s * 10) % 11; if (r === 10) r = 0;
    if (r !== +c[9]) return false;
    s = 0;
    for (let i = 0; i < 10; i++) s += +c[i] * (11 - i);
    r = (s * 10) % 11; if (r === 10) r = 0;
    return r === +c[10];
  }
  const maskCPF = (v) => digits(v).slice(0, 11).replace(/(\d{3})(\d)/, '$1.$2').replace(/(\d{3})(\d)/, '$1.$2').replace(/(\d{3})(\d{1,2})$/, '$1-$2');
  const maskCEP = (v) => digits(v).slice(0, 8).replace(/(\d{5})(\d)/, '$1-$2');

  function maskMoney(v) {
    const d = digits(v);
    if (!d) return '';
    const n = Number(d) / 100;
    return n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  }
  const parseMoney = (v) => { const d = digits(v); return d ? Number(d) / 100 : null; };

  const validEmail = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(e || '').trim());
  const COMMON_DOMAINS = ['gmail.com', 'hotmail.com', 'outlook.com', 'yahoo.com.br', 'yahoo.com', 'icloud.com', 'live.com', 'uol.com.br', 'bol.com.br', 'terra.com.br', 'msn.com', 'globo.com'];
  function lev(a, b) {
    const m = a.length, n = b.length; const dp = Array.from({ length: m + 1 }, (_, i) => [i]);
    for (let j = 1; j <= n; j++) dp[0][j] = j;
    for (let i = 1; i <= m; i++) for (let j = 1; j <= n; j++)
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    return dp[m][n];
  }
  /** Sugere correção de domínio digitado errado (gmial.com → gmail.com) */
  function suggestEmail(e) {
    const s = String(e || '').trim().toLowerCase(); const at = s.lastIndexOf('@');
    if (at < 1) return null;
    const dom = s.slice(at + 1);
    if (!dom || COMMON_DOMAINS.includes(dom)) return null;
    let best = null, bd = 3;
    for (const c of COMMON_DOMAINS) { const d = lev(dom, c); if (d < bd) { bd = d; best = c; } }
    return best && bd <= 2 ? s.slice(0, at + 1) + best : null;
  }

  return { STATES, ABROAD, COUNTRIES, digits, parsePhoneInput, maskPhoneBR, normalizePhone, validCPF, maskCPF, maskCEP, maskMoney, parseMoney, validEmail, suggestEmail };
});
