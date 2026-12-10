'use client';
// Aba Design: estilos prontos, cores, fontes, cantos, alinhamento, imagem de fundo, logotipo,
// experiência (progresso, auto-avanço, voltar, retomar), compartilhamento (OG) e pausa.
import { AreaIn, Box, ColorIn, RangeIn, Seg, SelectIn, TextIn, Toggle, UploadIn, type Ctx } from './kit';

/* eslint-disable @typescript-eslint/no-explicit-any */

const PRESETS: Record<string, { name: string; primary: string; background: string; text: string; font: string; headingFont: string }> = {
  midnight: { name: 'Noite dourada', primary: '#C9A45C', background: '#0E1116', text: '#F4F1EA', font: 'Plus Jakarta Sans', headingFont: 'Fraunces' },
  royal: { name: 'Royal', primary: '#8B7CF6', background: '#0D0B1E', text: '#ECEAFB', font: 'Sora', headingFont: 'Sora' },
  ocean: { name: 'Oceano', primary: '#3EC1D3', background: '#07182A', text: '#EAF6FA', font: 'Manrope', headingFont: 'Manrope' },
  forest: { name: 'Floresta', primary: '#9CCB7D', background: '#0F1A14', text: '#EEF3EA', font: 'DM Sans', headingFont: 'Fraunces' },
  clean: { name: 'Claro', primary: '#1F4BFF', background: '#F7F6F2', text: '#15161A', font: 'Inter', headingFont: 'Inter' },
  rose: { name: 'Rosé', primary: '#D9536F', background: '#FFF7F5', text: '#2A1418', font: 'Outfit', headingFont: 'Playfair Display' },
};
const FONTS = ['Plus Jakarta Sans', 'Inter', 'Manrope', 'DM Sans', 'Outfit', 'Sora', 'Poppins', 'Montserrat', 'Lato', 'Nunito', 'Fraunces', 'Playfair Display', 'Lora', 'Cormorant Garamond', 'DM Serif Display', 'Libre Baskerville'];

export function DesignTab({ ctx }: { ctx: Ctx }) {
  const c = ctx.cfg;
  c.theme = c.theme || {};
  c.settings = c.settings || {};
  c.seo = c.seo || {};
  const t = c.theme;
  const s = c.settings;
  const seo = c.seo;
  const fonts = FONTS.map((f) => [f, f] as [string, string]);
  return (
    <div className="flex flex-col gap-4">
      <Box title="Estilos prontos">
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {Object.entries(PRESETS).map(([k, p]) => (
            <button key={k} type="button" aria-pressed={t.preset === k}
              onClick={() => { Object.assign(t, { preset: k, primary: p.primary, background: p.background, text: p.text, font: p.font, headingFont: p.headingFont }); ctx.changed(); }}
              className={`flex h-16 flex-col justify-between rounded-[8px] border-2 p-2 text-left ${t.preset === k ? 'border-primary' : 'border-transparent'}`}
              style={{ background: p.background, color: p.text }}>
              <span className="text-[13px] font-semibold" style={{ fontFamily: p.headingFont }}>{p.name}</span>
              <span className="flex gap-1"><i className="size-3 rounded-full" style={{ background: p.primary }} /><i className="size-3 rounded-full" style={{ background: p.text }} /></span>
            </button>
          ))}
        </div>
      </Box>
      <Box title="Cores e tipografia">
        <div className="grid gap-3 sm:grid-cols-3">
          <ColorIn obj={t} k="primary" label="Destaque (botões)" ctx={ctx} />
          <ColorIn obj={t} k="background" label="Fundo" ctx={ctx} />
          <ColorIn obj={t} k="text" label="Texto" ctx={ctx} />
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <SelectIn obj={t} k="headingFont" label="Fonte dos títulos" options={fonts} ctx={ctx} />
          <SelectIn obj={t} k="font" label="Fonte do texto" options={fonts} ctx={ctx} />
        </div>
        <RangeIn obj={t} k="radius" label="Arredondamento dos cantos" min={0} max={28} step={1} fmt={(v) => `${v}px`} ctx={ctx} />
        <Seg label="Alinhamento" value={t.align || 'left'} options={[['left', 'Esquerda'], ['center', 'Centralizado']]} onChange={(v) => { t.align = v; ctx.changed(); }} />
      </Box>
      <Box title="Imagens">
        <UploadIn obj={t} k="bgImage" label="Imagem de fundo" hint="Foto larga (1920×1080). Fica atrás de todas as telas, com uma camada escura por cima." ctx={ctx} />
        {t.bgImage ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <RangeIn obj={t} k="bgOverlay" label="Escurecimento da foto" min={0} max={1} step={0.02} fmt={(v) => `${Math.round(v * 100)}%`} ctx={ctx} />
            <RangeIn obj={t} k="bgBlur" label="Desfoque" min={0} max={20} step={1} fmt={(v) => `${v}px`} ctx={ctx} />
          </div>
        ) : null}
        <UploadIn obj={t} k="logo" label="Logotipo (canto superior)" ctx={ctx} />
      </Box>
      <Box title="Experiência">
        <Seg label="Indicador de progresso" value={s.progress || 'steps'} options={[['steps', 'Etapa X de N'], ['bar', 'Só barra'], ['none', 'Nenhum']]} onChange={(v) => { s.progress = v; ctx.changed(); }} />
        {s.progress !== 'none' ? <TextIn obj={s} k="progressLabel" label="Texto do progresso" placeholder="Etapa {x} de {n}" hint="{x} = etapa atual, {n} = total" ctx={ctx} /> : null}
        <Toggle obj={s} k="autoAdvance" label="Avançar sozinho ao clicar na resposta" hint="Escolha única, estado, avaliação e NPS" ctx={ctx} />
        <Toggle obj={s} k="allowBack" label="Permitir voltar para a pergunta anterior" ctx={ctx} />
        <Toggle obj={s} k="resume" label="Continuar de onde parou" hint="Se a pessoa fechar e voltar no mesmo aparelho, retoma a pergunta onde estava" ctx={ctx} />
        <Toggle obj={s} k="keyboardHints" label='Mostrar a dica "pressione Enter" no computador' ctx={ctx} />
        <div className="grid gap-3 sm:grid-cols-2">
          <TextIn obj={s} k="nextLabel" label="Botão padrão" placeholder="Continuar" ctx={ctx} />
          <TextIn obj={s} k="requiredMessage" label="Mensagem de resposta obrigatória" ctx={ctx} />
        </div>
      </Box>
      <Box title="Compartilhamento (Facebook, WhatsApp)">
        <TextIn obj={seo} k="title" label="Título da página" hint="Aparece na aba do navegador e na prévia do link." ctx={ctx} />
        <AreaIn obj={seo} k="description" label="Descrição" rows={2} ctx={ctx} />
        <UploadIn obj={seo} k="image" label="Imagem de prévia (1200×630)" ctx={ctx} />
      </Box>
      <Box title="Status">
        <Toggle obj={s} k="closed" label="Pausar formulário (não aceitar respostas)" hint="Vale quando publicar. Também dá para pausar pelo botão no topo." ctx={ctx} />
        {s.closed ? <TextIn obj={s} k="closedMessage" label="Mensagem exibida" ctx={ctx} /> : null}
      </Box>
    </div>
  );
}
