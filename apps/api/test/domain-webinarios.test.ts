import { test } from 'node:test';
import assert from 'node:assert/strict';
import { liveAudienceAt, fixedSessions, offerFor, pickVariant, publicView, roomPhase, sessionFor, webinarConfig, webinarIssues, youtubeId, zoned } from '../src/domain/webinars.js';

test('link do YouTube vira o código do vídeo', () => {
  for (const u of ['https://youtu.be/dQw4w9WgXcQ', 'https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=10', 'https://youtube.com/live/dQw4w9WgXcQ', 'dQw4w9WgXcQ']) {
    assert.equal(youtubeId(u), 'dQw4w9WgXcQ', u);
  }
  assert.equal(youtubeId('https://vimeo.com/123'), null);
});

test('configuração vazia vem completa e com os avisos para publicar', () => {
  const c = webinarConfig.parse({});
  assert.equal(c.schedule.mode, 'fixed');
  assert.deepEqual(c.schedule.times, ['20:00']);
  assert.equal(c.room.badgeText, 'Transmissão agora');
  assert.equal(c.offer.enabled, false);
  assert.ok(webinarIssues(c).some((i) => i.level === 'error' && /YouTube/.test(i.message)));
  const ok = webinarConfig.parse({ video: { youtube: 'https://youtu.be/dQw4w9WgXcQ' } });
  assert.deepEqual(webinarIssues(ok).filter((i) => i.level === 'error'), []);
  const bunny = webinarConfig.parse({ video: { provider: 'bunny', hlsUrl: 'https://vz-1.b-cdn.net/x/video.mp4' } });
  assert.ok(webinarIssues(bunny).some((i) => /playlist\.m3u8/.test(i.message)));
  assert.equal(webinarConfig.safeParse({ offer: { url: 'http://inseguro.test' } }).success, false, 'checkout só com https');
  assert.ok(webinarIssues(webinarConfig.parse({ video: { youtube: 'dQw4w9WgXcQ' }, offer: { enabled: true } })).some((i) => /checkout/.test(i.message)));
});

test('horários fixos no fuso da empresa (Brasília)', () => {
  const c = webinarConfig.parse({ schedule: { times: ['20:00', '09:30'], weekdays: [1, 3] } });
  // Segunda, 14/12/2026, 15:00 em Brasília (18:00 UTC).
  const from = new Date('2026-12-14T18:00:00Z');
  const list = fixedSessions(c.schedule, from, 7, 4).map((d) => d.toISOString());
  assert.deepEqual(list, ['2026-12-14T23:00:00.000Z', '2026-12-16T12:30:00.000Z', '2026-12-16T23:00:00.000Z', '2026-12-21T12:30:00.000Z']);
  assert.equal(zoned(2026, 12, 14, 20, 0, 'America/Sao_Paulo').toISOString(), '2026-12-14T23:00:00.000Z');
  // Inscrição 10 min depois do início (tolerância de 15): entra na sessão que está passando.
  assert.equal(sessionFor(c, new Date('2026-12-14T23:10:00Z'))!.toISOString(), '2026-12-14T23:00:00.000Z');
  // 20 min depois: vai para a próxima.
  assert.equal(sessionFor(c, new Date('2026-12-14T23:20:00Z'))!.toISOString(), '2026-12-16T12:30:00.000Z');
  // Escolheu uma sessão da lista.
  assert.equal(sessionFor(c, from, new Date('2026-12-16T23:00:00Z'))!.toISOString(), '2026-12-16T23:00:00.000Z');
  assert.equal(sessionFor(c, from, new Date('2026-12-16T22:00:00Z')), null, 'horário fora da lista');
  const dates = webinarConfig.parse({ schedule: { times: ['19:00'], dates: ['2026-12-20'] } });
  assert.deepEqual(fixedSessions(dates.schedule, from, 14).map((d) => d.toISOString()), ['2026-12-20T22:00:00.000Z']);
});

test('just in time e na hora do clique', () => {
  const jit = webinarConfig.parse({ schedule: { mode: 'jit', jitMinutes: 15, lateJoinMinutes: 5 } });
  assert.equal(sessionFor(jit, new Date('2026-12-14T18:03:00Z'))!.toISOString(), '2026-12-14T18:00:00.000Z');
  assert.equal(sessionFor(jit, new Date('2026-12-14T18:07:00Z'))!.toISOString(), '2026-12-14T18:15:00.000Z');
  const click = webinarConfig.parse({ schedule: { mode: 'on_click' } });
  assert.equal(sessionFor(click, new Date('2026-12-14T18:07:12.345Z'))!.toISOString(), '2026-12-14T18:07:12.000Z');
});

test('fase da sala: esperando, passando no segundo certo, replay e encerrada', () => {
  const c = webinarConfig.parse({ video: { durationSeconds: 3600 }, replay: { hours: 2 } });
  const at = new Date('2026-12-14T23:00:00Z');
  assert.deepEqual(roomPhase(c, at, new Date('2026-12-14T22:59:00Z')), { phase: 'waiting', position: 0, startsIn: 60 });
  assert.deepEqual(roomPhase(c, at, new Date('2026-12-14T23:10:05Z')), { phase: 'live', position: 605, startsIn: 0 });
  assert.equal(roomPhase(c, at, new Date('2026-12-15T01:30:00Z')).phase, 'replay');
  assert.equal(roomPhase(c, at, new Date('2026-12-15T03:01:00Z')).phase, 'ended');
  const noReplay = webinarConfig.parse({ replay: { enabled: false } });
  assert.equal(roomPhase(noReplay, at, new Date('2026-12-15T00:30:00Z')).phase, 'ended');
});

test('teste A/B: sorteio entre as variantes ativas e o que fica vazio vem da oferta', () => {
  const c = webinarConfig.parse({
    offer: { enabled: true, showAt: 1800, price: 'R$ 997', url: 'https://pay.test/a', buttonText: 'Quero', variants: [{ key: 'A' }, { key: 'B', price: 'R$ 797', url: 'https://pay.test/b', showAt: 1500 }, { key: 'C', active: false }] },
  });
  assert.equal(pickVariant(c, 0.1), 'A');
  assert.equal(pickVariant(c, 0.9), 'B');
  assert.equal(pickVariant(webinarConfig.parse({})), 'A', 'sem teste: todos na A');
  assert.deepEqual([offerFor(c, 'A').price, offerFor(c, 'A').url, offerFor(c, 'A').showAt], ['R$ 997', 'https://pay.test/a', 1800]);
  assert.deepEqual([offerFor(c, 'B').price, offerFor(c, 'B').url, offerFor(c, 'B').showAt, offerFor(c, 'B').buttonText], ['R$ 797', 'https://pay.test/b', 1500, 'Quero']);
  const view = publicView(c, 'B');
  assert.equal(view.offer.price, 'R$ 797');
  assert.ok(!JSON.stringify(view).includes('crm'), 'o navegador não recebe o CRM');
});

test('público do ao vivo minuto a minuto', () => {
  const p = [{ at: 600, viewers: 1000 }, { at: 0, viewers: 100 }];
  assert.equal(liveAudienceAt(p, 0), 100);
  assert.equal(liveAudienceAt(p, 300), 550);
  assert.equal(liveAudienceAt(p, 5000), 1000);
  assert.equal(liveAudienceAt([], 10), null);
});
