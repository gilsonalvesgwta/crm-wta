'use client';
// Aba Telas finais: mensagem, agendamento (Calendly, Google Agenda, outro link) ou redirecionar,
// com condição e prioridade, avisos condicionais e a tela de confirmação depois de agendar.
import { useState } from 'react';
import { ArrowDown, ArrowUp, Copy, Eye, GitBranch, Plus, Trash2 } from 'lucide-react';
import { CondBuilder } from './conditions';
import { AreaIn, Box, clone, Seg, SelectIn, SmallButton, TextIn, Toggle, uid, UploadIn, type Ctx } from './kit';

/* eslint-disable @typescript-eslint/no-explicit-any */

function norm(e: any) {
  e.notices = e.notices || [];
  e.buttons = e.buttons || [];
  e.redirect = e.redirect || { url: '', delay: 0, passParams: true };
  e.calendar = e.calendar || { provider: 'calendly', url: '', height: 700 };
  e.confirmation = e.confirmation || { title: '', text: '', videoUrl: '', notice: '', buttons: [] };
  e.confirmation.buttons = e.confirmation.buttons || [];
}

export function EndingsTab({ ctx, sel, setSel }: { ctx: Ctx; sel: string | null; setSel: (id: string) => void }) {
  const c = ctx.cfg;
  c.endings = c.endings || [];
  c.endings.forEach(norm);
  const cur = c.endings.find((e: any) => e.id === sel) ?? c.endings[0];
  const select = (id: string) => { setSel(id); ctx.preview(`end:${id}`); };
  return (
    <div className="grid gap-4 lg:grid-cols-[260px_minmax(0,1fr)]">
      <nav aria-label="Telas finais" className="flex flex-col gap-1">
        <span className="px-1 text-[12px] font-semibold uppercase text-muted">Ordem de prioridade</span>
        <ol className="flex flex-col gap-1">
          {c.endings.map((e: any, i: number) => (
            <li key={e.id}>
              <button type="button" onClick={() => select(e.id)} aria-current={cur?.id === e.id ? 'true' : undefined}
                className={`flex w-full flex-col rounded-[8px] border px-3 py-2 text-left text-[13px] ${cur?.id === e.id ? 'border-primary bg-surface-2' : 'border-line bg-surface hover:bg-surface-2'}`}>
                <span className="font-medium">{i + 1}. {e.name || e.title || 'Tela final'}</span>
                <span className="text-[11px] text-muted">
                  {e.type === 'calendar' ? 'Agendamento' : e.type === 'redirect' ? 'Redirecionar' : 'Mensagem'} · {e.when?.items?.length ? 'com condição' : 'padrão'}
                </span>
              </button>
            </li>
          ))}
        </ol>
        <button type="button" className="mt-1 inline-flex h-10 items-center justify-center gap-1.5 rounded-[8px] border border-dashed border-line text-sm font-medium hover:bg-surface-2"
          onClick={() => {
            const e = { id: uid('e_'), name: 'Nova tela final', type: 'message', when: { op: 'and', items: [] }, title: 'Obrigado, {{primeiro_nome}}!', text: '', buttons: [], notices: [],
              redirect: { url: '', delay: 0, passParams: true }, calendar: { provider: 'calendly', url: '', height: 700 }, confirmation: { title: 'Reunião confirmada!', text: '', videoUrl: '', notice: '', buttons: [] } };
            const def = c.endings.findIndex((x: any) => !x.when?.items?.length);
            c.endings.splice(def >= 0 ? def : c.endings.length, 0, e);
            setSel(e.id);
            ctx.changed({ focus: `end:${e.id}` });
          }}>
          <Plus size={16} aria-hidden />Nova tela final
        </button>
        <p className="mt-2 rounded-[8px] bg-info-soft px-3 py-2 text-[12px] text-info">A primeira tela cuja condição for verdadeira é exibida. A tela padrão (sem condição) aparece quando nenhuma outra se aplica.</p>
      </nav>
      <div className="min-w-0">
        {cur ? <EndingEditor key={cur.id} e={cur} ctx={ctx} select={select} /> : <p className="text-sm text-muted">Crie uma tela final para encerrar o formulário.</p>}
      </div>
    </div>
  );
}

function Buttons({ arr, label, ctx }: { arr: any[]; label: string; ctx: Ctx }) {
  return (
    <div className="flex flex-col gap-2">
      <span className="text-[13px] font-medium">{label}</span>
      {arr.map((b, i) => (
        <div key={i} className="flex flex-col gap-2 rounded-[8px] border border-line p-3">
          <div className="grid gap-2 sm:grid-cols-2">
            <TextIn obj={b} k="label" label="Texto" ctx={ctx} />
            <TextIn obj={b} k="url" label="Link (URL)" placeholder="https://..." mono ctx={ctx} />
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <Toggle obj={b} k="newTab" label="Abrir em nova aba" ctx={ctx} />
            <Toggle obj={b} k="passParams" label="Enviar nome, e-mail, telefone e UTMs no link" ctx={ctx} />
            <div className="flex-1" />
            <SmallButton tone="danger" onClick={() => { arr.splice(i, 1); ctx.changed(); }}>Remover</SmallButton>
          </div>
        </div>
      ))}
      <SmallButton onClick={() => { arr.push({ label: 'Saiba mais', url: '', newTab: false, passParams: false }); ctx.changed(); }}><Plus size={14} aria-hidden />Adicionar botão</SmallButton>
    </div>
  );
}

function Notices({ arr, fields, ctx }: { arr: any[]; fields: any[]; ctx: Ctx }) {
  return (
    <div className="flex flex-col gap-2">
      <span className="text-[13px] font-medium">Avisos condicionais</span>
      <span className="text-[12px] text-muted">Ex.: se a pessoa decide com o cônjuge, mostrar &ldquo;Traga quem decide com você para a reunião&rdquo;.</span>
      {arr.map((n, i) => {
        n.when = n.when || { op: 'and', items: [] };
        return (
          <div key={i} className="flex flex-col gap-2 rounded-[8px] border border-line p-3">
            <TextIn obj={n} k="text" label="Texto do aviso" ctx={ctx} />
            <CondBuilder group={n.when} ctx={ctx} fields={fields} score qualified />
            <div className="flex justify-end"><SmallButton tone="danger" onClick={() => { arr.splice(i, 1); ctx.changed(); }}>Remover aviso</SmallButton></div>
          </div>
        );
      })}
      <SmallButton onClick={() => { arr.push({ text: '', when: { op: 'and', items: [] } }); ctx.changed(); }}><Plus size={14} aria-hidden />Adicionar aviso</SmallButton>
    </div>
  );
}

function EndingEditor({ e, ctx, select }: { e: any; ctx: Ctx; select: (id: string) => void }) {
  const c = ctx.cfg;
  const fields = c.questions.filter((q: any) => q.type !== 'statement');
  const i = c.endings.indexOf(e);
  const [custom, setCustom] = useState<boolean>(!!e.when?.items?.length);
  const move = (by: number) => { const j = i + by; if (j < 0 || j >= c.endings.length) return; c.endings.splice(j, 0, c.endings.splice(i, 1)[0]); ctx.changed(); };
  const cal = e.calendar;
  const cf = e.confirmation;
  return (
    <div className="flex flex-col gap-4">
      <Box>
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-full bg-surface-2 px-2.5 py-1 text-[12px] font-semibold">Tela final {i + 1}</span>
          <div className="flex-1" />
          <SmallButton tone="ghost" label="Subir prioridade" onClick={() => move(-1)}><ArrowUp size={14} aria-hidden /></SmallButton>
          <SmallButton tone="ghost" label="Descer prioridade" onClick={() => move(1)}><ArrowDown size={14} aria-hidden /></SmallButton>
          <SmallButton tone="ghost" label="Duplicar tela final" onClick={() => { const x = clone(e); x.id = uid('e_'); x.name = `${e.name} (cópia)`; c.endings.splice(i + 1, 0, x); select(x.id); ctx.changed(); }}><Copy size={14} aria-hidden /></SmallButton>
          <SmallButton tone="danger" label="Excluir tela final" onClick={() => {
            if (c.endings.length <= 1) { window.alert('O formulário precisa de pelo menos uma tela final.'); return; }
            if (!window.confirm(`Excluir a tela final "${e.name}"?`)) return;
            c.endings.splice(i, 1);
            select(c.endings[0].id);
            ctx.changed();
          }}><Trash2 size={14} aria-hidden /></SmallButton>
        </div>
        <TextIn obj={e} k="name" label="Nome interno" ctx={ctx} />
        <Seg label="Tipo" value={e.type} options={[['message', 'Mensagem'], ['calendar', 'Agendamento'], ['redirect', 'Redirecionar']]}
          onChange={(v) => { e.type = v; ctx.changed({ focus: `end:${e.id}` }); }} />
      </Box>
      <Box title="Quando mostrar esta tela" icon={<GitBranch size={15} aria-hidden />}>
        <Seg label="Condição" value={custom ? 'custom' : 'default'} options={[['default', 'Padrão (quando nenhuma outra valer)'], ['custom', 'Somente quando…']]}
          onChange={(v) => {
            const on = v === 'custom';
            setCustom(on);
            e.when = on ? (e.when?.items?.length ? e.when : { op: 'and', items: [{ q: '@qualified', cmp: 'eq', value: true }] }) : null;
            ctx.changed();
          }} />
        {custom && e.when ? <CondBuilder group={e.when} ctx={ctx} fields={fields} score qualified /> : null}
      </Box>
      <Box title="Conteúdo">
        <AreaIn obj={e} k="title" label="Título" rows={2} big hint="Use {{primeiro_nome}} para personalizar com o nome do lead." ctx={ctx} />
        <AreaIn obj={e} k="text" label="Texto" rows={3} ctx={ctx} />
        {e.type === 'message' ? (
          <>
            <UploadIn obj={e} k="image" label="Imagem (opcional)" ctx={ctx} />
            <TextIn obj={e} k="videoUrl" label="Vídeo (YouTube, Vimeo ou MP4)" placeholder="https://youtu.be/..." mono ctx={ctx} />
            <Buttons arr={e.buttons} label="Botões de próximo passo" ctx={ctx} />
            <div className="grid gap-3 sm:grid-cols-2">
              <TextIn obj={e.redirect} k="url" label="Redirecionar automaticamente para (opcional)" placeholder="https://..." mono ctx={ctx} />
              <TextIn obj={e.redirect} k="delay" label="Depois de (segundos)" type="number" ctx={ctx} />
            </div>
            <Toggle obj={e.redirect} k="passParams" label="Repassar nome, e-mail, telefone e UTMs na URL" ctx={ctx} />
          </>
        ) : null}
        {e.type === 'redirect' ? (
          <>
            <p className="rounded-[8px] bg-info-soft px-3 py-2 text-[12px] text-info">A pessoa é levada para outra página assim que termina (obrigado com pixel, WhatsApp, checkout). Os eventos são disparados antes.</p>
            <TextIn obj={e.redirect} k="url" label="URL de destino" placeholder="https://wa.me/55... ou https://seusite.com/obrigado" mono ctx={ctx} />
            <TextIn obj={e.redirect} k="delay" label="Esperar (segundos)" type="number" hint="0 = imediato" ctx={ctx} />
            <Toggle obj={e.redirect} k="passParams" label="Repassar nome, e-mail, telefone e UTMs na URL" ctx={ctx} />
          </>
        ) : null}
      </Box>
      {e.type === 'calendar' ? (
        <>
          <Box title="Agenda">
            <SelectIn obj={cal} k="provider" label="Ferramenta" ctx={ctx}
              options={[['calendly', 'Calendly (detecta o agendamento sozinho)'], ['google', 'Google Agenda (página de agendamento)'], ['iframe', 'Outra (Cal.com, TidyCal etc. pelo link)']]} />
            <TextIn obj={cal} k="url" label="Link da agenda" mono ctx={ctx}
              placeholder={cal.provider === 'calendly' ? 'https://calendly.com/seu-usuario/consultoria' : cal.provider === 'google' ? 'https://calendar.app.google/...' : 'https://...'}
              hint={cal.provider === 'calendly'
                ? 'Nome, e-mail, WhatsApp e UTMs são preenchidos sozinhos. Com o token do Calendly (Destino no CRM), a reunião entra na Agenda do CRM.'
                : cal.provider === 'google' ? 'Google Agenda: crie uma Página de agendamento › Compartilhar › copie o link. Como o Google não avisa quando a pessoa agenda, aparece o botão "Já escolhi meu horário".'
                  : 'O link aparece dentro da página, com um botão para a pessoa confirmar que agendou.'} />
            <div className="grid gap-3 sm:grid-cols-2">
              <TextIn obj={cal} k="height" label="Altura da agenda (px)" type="number" ctx={ctx} />
              <TextIn obj={cal} k="doneLabel" label="Texto do botão de confirmação" placeholder="Já escolhi meu horário" ctx={ctx} />
            </div>
            {cal.provider === 'calendly' ? <Toggle obj={cal} k="showDoneButton" label='Mostrar também o botão "Já escolhi meu horário"' hint="Normalmente não precisa: o Calendly avisa sozinho." ctx={ctx} /> : null}
          </Box>
          <Box title="Avisos"><Notices arr={e.notices} fields={fields} ctx={ctx} /></Box>
          <Box title="Tela de confirmação (depois de agendar)" aside={<SmallButton onClick={() => ctx.preview(`confirm:${e.id}`)}><Eye size={14} aria-hidden />Ver na pré-visualização</SmallButton>}>
            <TextIn obj={cf} k="title" label="Título" ctx={ctx} />
            <AreaIn obj={cf} k="text" label="Texto" rows={3} ctx={ctx} />
            <TextIn obj={cf} k="videoUrl" label="Vídeo curto (YouTube, Vimeo ou MP4)" placeholder="https://youtu.be/... ou envie um MP4" mono ctx={ctx} />
            <UploadIn obj={cf} k="videoUrl" label="…ou envie o vídeo (MP4 até 25 MB)" accept="video/mp4" ctx={ctx} />
            <TextIn obj={cf} k="notice" label="Aviso final" placeholder="Você vai receber uma confirmação no WhatsApp." ctx={ctx} />
            <Buttons arr={cf.buttons} label="Botões" ctx={ctx} />
          </Box>
        </>
      ) : <Box title="Avisos"><Notices arr={e.notices} fields={fields} ctx={ctx} /></Box>}
    </div>
  );
}
