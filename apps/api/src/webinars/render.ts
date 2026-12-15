// Páginas públicas do webinário (inscrição e sala): HTML gerado no servidor, com as
// tags de compartilhamento e de rastreamento, e o script da sala servido pela API.
import type { WebinarConfig } from '../domain/webinars.js';

export const esc = (s: unknown) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const safeJson = (o: unknown) => JSON.stringify(o).replace(/</g, '\\u003c').replace(/[\u2028\u2029]/g, (c) => '\\u' + c.charCodeAt(0).toString(16));

export const ASSETS = '/api/w/assets';
/** Muda a cada versão da imagem (o navegador não usa o script antigo). */
const V = encodeURIComponent(process.env.APP_VERSION || String(Date.now()));

function tracking(c: WebinarConfig): string {
  const t = c.tracking;
  let h = '';
  if (t.gtmId) h += `<script>(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':new Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0],j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';j.async=true;j.src='https://www.googletagmanager.com/gtm.js?id='+i+dl;f.parentNode.insertBefore(j,f);})(window,document,'script','dataLayer','${esc(t.gtmId)}');</script>`;
  if (t.metaPixelId) h += `<script>!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');fbq('init','${esc(t.metaPixelId)}');fbq('track','PageView');</script>`;
  if (t.ga4Id) h += `<script async src="https://www.googletagmanager.com/gtag/js?id=${esc(t.ga4Id)}"></script><script>window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());gtag('config','${esc(t.ga4Id)}');</script>`;
  return h;
}

function shell(page: 'register' | 'room', boot: unknown, c: WebinarConfig, title: string): string {
  const desc = c.registration.subheadline || '';
  const img = c.registration.image || c.video.poster || '';
  return `<!doctype html>
<html lang="${c.room.language === 'pt' ? 'pt-BR' : c.room.language}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<meta name="theme-color" content="${esc(c.room.background)}">
<meta name="robots" content="${page === 'room' ? 'noindex' : 'index'}">
<meta property="og:type" content="website">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
${img ? `<meta property="og:image" content="${esc(img)}"><meta name="twitter:card" content="summary_large_image">` : ''}
${c.room.logo ? `<link rel="icon" href="${esc(c.room.logo)}">` : ''}
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap" rel="stylesheet">
<link rel="stylesheet" href="${ASSETS}/room.css?v=${V}">
<style>:root{--brand:${esc(c.room.primary)};--bg:${esc(c.room.background)}}</style>
${tracking(c)}
</head>
<body class="page-${page} layout-${esc(c.room.layout)}">
<main id="app" aria-live="polite"><div class="boot-loading" role="status">Carregando…</div></main>
<script id="boot" type="application/json">${safeJson({ page, ...(boot as object) })}</script>
<script src="${ASSETS}/room.js?v=${V}" defer></script>
</body>
</html>`;
}

export function renderRegistration(boot: { name: string }, c: WebinarConfig): string {
  return shell('register', boot, c, c.registration.headline || c.room.title || boot.name);
}

export function renderRoom(boot: { name: string }, c: WebinarConfig): string {
  return shell('room', boot, c, c.room.title || boot.name);
}

export function renderMessage(title: string, text: string): string {
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#0E1116;color:#F4F1EA;font:16px/1.6 system-ui,sans-serif;padding:24px}
div{max-width:460px;text-align:center}h1{font-size:26px;margin:0 0 8px}p{opacity:.7}</style></head>
<body><div><h1>${esc(title)}</h1><p>${esc(text)}</p></div></body></html>`;
}
