// Genera pagine statiche per ogni editoriale + archivio + sitemap, leggendo il foglio Google.
// Uso: npm install && npm run build   (scrive nella cartella corrente: lanciarlo nella root del sito)
import fs from 'node:fs/promises';
import path from 'node:path';
import Papa from 'papaparse';

const SITE = 'https://www.voceinterista.it';
const CSV = process.env.EDITORIALI_CSV_URL ||
  'https://docs.google.com/spreadsheets/d/e/2PACX-1vSn62RF4Iy-127UzyzGKApuvB8EjgE2O7k8zvv52EqHNfE-ph7FwbPb1xTQOBJEw_4bWo1zbOi0iDyx/pub?gid=1103162255&single=true&output=csv';
const ROOT = process.env.SITE_ROOT || '.';
const AUTORE = 'Redazione VoceInterista';
const TELEGRAM = 'https://t.me/voceinterista';

const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// stesso algoritmo di creaSlugEditoriale() nell'index.html: i link #slug esistenti restano validi
const slugify = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

function isoDate(s) {
  s = String(s || '').trim();
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/), y, mo, d;
  if (m) { y = +m[1]; mo = +m[2]; d = +m[3]; }
  else {
    m = s.match(/^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{2,4})/);
    if (!m) return null;
    d = +m[1]; mo = +m[2]; y = +m[3]; if (y < 100) y += 2000;
  }
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
  return dt.toISOString().slice(0, 10);
}

async function leggiCsv() {
  const text = /^https?:/.test(CSV)
    ? await (async () => {
        const r = await fetch(CSV, { signal: AbortSignal.timeout(20000) });
        if (!r.ok) throw new Error(`Foglio non raggiungibile: HTTP ${r.status}`);
        return r.text();
      })()
    : await fs.readFile(CSV, 'utf8');
  return Papa.parse(text, { header: true, skipEmptyLines: true, transformHeader: h => h.trim().toLowerCase() }).data;
}

const col = (row, ...names) => { for (const n of names) if (row[n] && row[n].trim()) return row[n].trim(); return ''; };

function normalizza(rows) {
  const usati = new Set();
  const out = [];
  for (const r of rows) {
    const titolo = col(r, 'titolo', 'title');
    if (!titolo) continue;
    const paragrafi = [col(r, 'paragrafo1', 'paragrafo 1', 'testo'), col(r, 'paragrafo2', 'paragrafo 2'),
      ...[3, 4, 5, 6].map(n => col(r, 'paragrafo' + n, 'paragrafo ' + n))]
      .flatMap(t => t.split(/\r?\n+/)).map(t => t.trim()).filter(Boolean);
    if (!paragrafi.length) continue;
    const dataRaw = col(r, 'data', 'giorno', 'date');
    let slug = slugify(titolo) || slugify(dataRaw);
    if (!slug) continue;
    for (let i = 2; usati.has(slug); i++) slug = `${slugify(titolo)}-${i}`;
    usati.add(slug);
    out.push({ titolo, dataRaw, iso: isoDate(dataRaw), paragrafi, slug,
      titoloSeo: col(r, 'titolo_seo', 'titolo seo', 'seo_title'),
      descrSeo: col(r, 'descrizione_seo', 'descrizione seo', 'seo_description') });
  }
  // piu' recente per primo; senza data valida in coda (stessa logica del sito)
  return out.map((e, i) => ({ e, i })).sort((a, b) =>
    a.e.iso && b.e.iso ? (b.e.iso.localeCompare(a.e.iso) || a.i - b.i) : a.e.iso ? -1 : b.e.iso ? 1 : a.i - b.i).map(x => x.e);
}

const CSS = `:root{color-scheme:dark}*{box-sizing:border-box}body{margin:0;background:#020617;color:#e2e8f0;font:18px/1.7 system-ui,-apple-system,Segoe UI,Roboto,sans-serif}
main{max-width:46rem;margin:0 auto;padding:2rem 1.25rem 4rem}a{color:#facc15}h1{font-size:2rem;line-height:1.2;margin:.5rem 0 1rem}
.meta{color:#94a3b8;font-size:.9rem}nav a,.brand{font-weight:700;text-decoration:none}.brand{color:#fff}ul{padding:0;list-style:none}li{margin:0 0 1.1rem}
li small{display:block;color:#94a3b8}.share{margin-top:2.5rem;padding-top:1rem;border-top:1px solid #1e293b}.nav-ed{display:flex;gap:1rem;justify-content:space-between;margin-top:2rem}.nav-ed a{display:block;max-width:48%;text-decoration:none;line-height:1.4}.nav-ed small{display:block;color:#94a3b8}.ultimi h2{font-size:1.1rem;margin:2rem 0 .75rem}`;

const shell = ({ title, desc, url, body, ld }) => `<!doctype html>
<html lang="it"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src https://gc.zgo.at; style-src 'unsafe-inline'; img-src 'self' data: https://gc.zgo.at https://spazionerazzurro.goatcounter.com; connect-src https://spazionerazzurro.goatcounter.com; base-uri 'none'; form-action 'none'">
<title>${esc(title)}</title><meta name="description" content="${esc(desc)}"><link rel="canonical" href="${url}"><link rel="alternate" type="application/rss+xml" title="VoceInterista - Editoriali" href="${SITE}/feed.xml">
<meta property="og:type" content="article"><meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${url}"><meta property="og:image" content="${SITE}/assets/og-image.jpg"><meta property="og:locale" content="it_IT">
<style>${CSS}</style>${ld ? `<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>` : ''}</head>
<body><main><nav><a class="brand" href="/">VoceInterista</a> · <a href="/editoriali/">Tutti gli editoriali</a></nav>${body}</main><script data-goatcounter="https://spazionerazzurro.goatcounter.com/count" async src="https://gc.zgo.at/count.js"></script></body></html>
`;

const dataIt = iso => iso ? new Date(iso + 'T12:00:00Z').toLocaleDateString('it-IT', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }) : '';

const eds = normalizza(await leggiCsv());
if (!eds.length) throw new Error('Nessun editoriale valido nel foglio: build interrotta per non svuotare il sito.');

const dir = path.join(ROOT, 'editoriali');
await fs.rm(dir, { recursive: true, force: true });

for (const [i, e] of eds.entries()) {
  const url = `${SITE}/editoriali/${e.slug}/`;
  const desc = e.descrSeo || (e.paragrafi[0].slice(0, 155).replace(/\s+\S*$/, '') + '…');
  const ld = {
    '@context': 'https://schema.org', '@type': 'NewsArticle', headline: e.titolo.slice(0, 110), inLanguage: 'it',
    mainEntityOfPage: url, author: { '@type': 'Organization', name: AUTORE },
    publisher: { '@type': 'Organization', name: 'VoceInterista', logo: { '@type': 'ImageObject', url: `${SITE}/assets/og-image.jpg` } },
    image: [`${SITE}/assets/og-image.jpg`], ...(e.iso && { datePublished: e.iso, dateModified: e.iso })
  };
  // più recente = eds[i-1], meno recente = eds[i+1] (la lista è ordinata dal più nuovo)
  const piu = eds[i - 1], meno = eds[i + 1];
  const navEd = (piu || meno) ? `<nav class="nav-ed" aria-label="Altri editoriali">` +
    (meno ? `<a href="/editoriali/${meno.slug}/" rel="prev"><small>← Precedente</small>${esc(meno.titolo)}</a>` : '<span></span>') +
    (piu ? `<a href="/editoriali/${piu.slug}/" rel="next" style="text-align:right"><small>Successivo →</small>${esc(piu.titolo)}</a>` : '<span></span>') +
    `</nav>` : '';
  const ultimi = eds.filter(x => x.slug !== e.slug).slice(0, 5);
  const ultimiHtml = ultimi.length ? `<section class="ultimi"><h2>Gli ultimi editoriali</h2><ul>` +
    ultimi.map(x => `<li><a href="/editoriali/${x.slug}/">${esc(x.titolo)}</a>${x.iso ? `<small>${dataIt(x.iso)}</small>` : ''}</li>`).join('') +
    `</ul></section>` : '';
  const utm = fonte => `${url}?utm_source=${fonte}&utm_medium=social&utm_campaign=editoriale`;
  const waUrl = 'https://api.whatsapp.com/send?text=' + encodeURIComponent(`"${e.titolo}" - VoceInterista: ${utm('whatsapp')}`);
  const tgUrl = 'https://t.me/share/url?url=' + encodeURIComponent(utm('telegram')) + '&text=' + encodeURIComponent(e.titolo);
  const body = `<article><h1>${esc(e.titolo)}</h1><p class="meta">${esc(AUTORE)}${e.iso ? ` · <time datetime="${e.iso}">${dataIt(e.iso)}</time>` : ''}</p>${e.paragrafi.map(p => `<p>${esc(p)}</p>`).join('')}</article>` +
    `<div class="share"><p class="meta">Ti è piaciuto? Condividilo: <a href="${esc(waUrl)}" rel="noopener">WhatsApp</a> · <a href="${esc(tgUrl)}" rel="noopener">Telegram</a></p>` +
    `<p class="meta"><a href="/editoriali/">Altri editoriali</a> · <a href="/">Notizie, partite e classifica</a> · <a href="${TELEGRAM}" rel="noopener">Canale Telegram</a> · <a href="/feed.xml">RSS</a></p></div>` + navEd + ultimiHtml;
  await fs.mkdir(path.join(dir, e.slug), { recursive: true });
  await fs.writeFile(path.join(dir, e.slug, 'index.html'), shell({ title: `${e.titoloSeo || e.titolo} | VoceInterista`, desc, url, body, ld }));
}

const lista = eds.map(e => `<li><a href="/editoriali/${e.slug}/">${esc(e.titolo)}</a>${e.iso ? `<small>${dataIt(e.iso)}</small>` : ''}</li>`).join('');
await fs.writeFile(path.join(dir, 'index.html'), shell({
  title: 'Editoriali | VoceInterista', desc: 'Archivio degli editoriali di VoceInterista sull\'Inter.',
  url: `${SITE}/editoriali/`, body: `<h1>Editoriali</h1><ul>${lista}</ul>`
}));

const urls = [{ loc: `${SITE}/`, lastmod: eds.find(e => e.iso)?.iso }, { loc: `${SITE}/editoriali/`, lastmod: eds.find(e => e.iso)?.iso },
  ...eds.map(e => ({ loc: `${SITE}/editoriali/${e.slug}/`, lastmod: e.iso }))];
await fs.writeFile(path.join(ROOT, 'sitemap.xml'),
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map(u => `  <url><loc>${u.loc}</loc>${u.lastmod ? `<lastmod>${u.lastmod}</lastmod>` : ''}</url>`).join('\n')}\n</urlset>\n`);

// ---- Feed RSS (ultimi 30 editoriali, con estratto del primo paragrafo)
// Date deterministiche (nessun "adesso"): il file cambia solo quando cambia un editoriale, cosi' la build non crea commit inutili.
const FEED_MAX = 30;
const rfc822 = iso => new Date(iso + 'T07:00:00Z').toUTCString();
const estratto = t => t.length > 400 ? t.slice(0, 400).replace(/\s+\S*$/, '') + '…' : t;
const ultimaData = eds.find(e => e.iso)?.iso;
const feedItems = eds.slice(0, FEED_MAX).map(e => {
  const link = `${SITE}/editoriali/${e.slug}/`;
  return `    <item>
      <title>${esc(e.titolo)}</title>
      <link>${link}</link>
      <guid isPermaLink="true">${link}</guid>
${e.iso ? `      <pubDate>${rfc822(e.iso)}</pubDate>\n` : ''}      <description>${esc(estratto(e.paragrafi[0]))}</description>
    </item>`;
}).join('\n');
await fs.writeFile(path.join(ROOT, 'feed.xml'),
  `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>VoceInterista – Editoriali</title>
    <link>${SITE}/</link>
    <description>L'editoriale quotidiano del tifoso sull'Inter.</description>
    <language>it</language>
${ultimaData ? `    <lastBuildDate>${rfc822(ultimaData)}</lastBuildDate>\n` : ''}    <atom:link href="${SITE}/feed.xml" rel="self" type="application/rss+xml"/>
${feedItems}
  </channel>
</rss>
`);

// ---- Pubblicazione automatica sul canale Telegram (solo se TELEGRAM_BOT_TOKEN e TELEGRAM_CHAT_ID sono impostati)
// - primo avvio: segna gli editoriali esistenti come gia' pubblicati (nessuna raffica sul canale)
// - posta solo editoriali recenti (ultimi 3 giorni), al massimo 3 per build, dal piu' vecchio al piu' nuovo
// - posta solo quando la pagina e' gia' online (cosi' l'anteprima del link funziona); altrimenti riprova alla build successiva
// - con --telegram aspetta (fino a 8 minuti) che la pagina sia online, poi posta nello stesso giro
// - TELEGRAM_DRY_RUN=1: mostra cosa pubblicherebbe senza inviare nulla
const TG_TOKEN = process.env.TELEGRAM_BOT_TOKEN;
const TG_CHAT = process.env.TELEGRAM_CHAT_ID;
const TG_DRY = process.env.TELEGRAM_DRY_RUN === '1';
const TG_STATO = path.join(ROOT, 'build', 'telegram-posted.json');
const escTg = t => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const TG_WAIT_MS = +process.env.TELEGRAM_WAIT_MS || 8 * 60 * 1000;   // quanto aspettare che la pagina vada online
const TG_POLL_MS = +process.env.TELEGRAM_POLL_MS || 20000;

// true appena la pagina risponde 200 (con maxMs > 0 riprova ogni TG_POLL_MS fino al limite)
async function attendiOnline(url, maxMs) {
  const fine = Date.now() + maxMs;
  for (;;) {
    try {
      const h = await fetch(`${url}?_=${Date.now()}`, { method: 'HEAD', signal: AbortSignal.timeout(10000) });
      if (h.ok) return true;
    } catch {}
    if (Date.now() >= fine) return false;
    await new Promise(r => setTimeout(r, TG_POLL_MS));
  }
}

async function pubblicaSuTelegram(lista, attendi = false) {
  if (!TG_DRY && !(TG_TOKEN && TG_CHAT)) return;
  let stato = null;
  try { stato = JSON.parse(await fs.readFile(TG_STATO, 'utf8')); } catch {}
  if (!stato) {
    if (TG_DRY) { console.log('Telegram (prova): primo avvio, non pubblicherei nulla.'); return; }
    await fs.mkdir(path.dirname(TG_STATO), { recursive: true });
    await fs.writeFile(TG_STATO, JSON.stringify({ posted: lista.map(e => e.slug) }, null, 2) + '\n');
    console.log(`Telegram: primo avvio, ${lista.length} editoriali esistenti segnati come gia' pubblicati.`);
    return;
  }
  const posted = new Set(stato.posted || []);
  const limite = Date.now() - 3 * 24 * 3600 * 1000;
  const candidati = lista
    .filter(e => !posted.has(e.slug) && e.iso && Date.parse(e.iso + 'T23:59:59Z') >= limite)
    .reverse().slice(0, 3);
  if (!candidati.length) { console.log('Telegram: nessun nuovo editoriale da pubblicare.'); return; }

  for (const e of candidati) {
    const url = `${SITE}/editoriali/${e.slug}/`;
    if (!TG_DRY && !(await attendiOnline(url, attendi ? TG_WAIT_MS : 0))) {
      console.log(`Telegram: ${e.slug} non ancora online, riprovo alla prossima build.`);
      continue;
    }
    const brano = e.paragrafi[0].length > 280 ? e.paragrafi[0].slice(0, 280).replace(/\s+\S*$/, '') + '…' : e.paragrafi[0];
    const link = `${url}?utm_source=canale_telegram&utm_medium=social&utm_campaign=editoriale`;
    const testo = `<b>${escTg(e.titolo)}</b>\n\n${escTg(brano)}\n\n<a href="${escTg(link)}">Leggi l'editoriale</a>`;
    if (TG_DRY) { console.log('[PROVA] avrei pubblicato:\n' + testo + '\n'); continue; }
    try {
      const r = await fetch(`https://api.telegram.org/bot${TG_TOKEN}/sendMessage`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(15000),
        body: JSON.stringify({ chat_id: TG_CHAT, text: testo, parse_mode: 'HTML' })
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || !j.ok) { console.log(`Telegram: invio fallito per ${e.slug} (HTTP ${r.status}: ${j.description || 'errore'})`); continue; }
      posted.add(e.slug);
      console.log(`Telegram: pubblicato "${e.titolo}"`);
    } catch { console.log(`Telegram: invio non riuscito per ${e.slug} (errore di rete)`); }
  }
  if (!TG_DRY) await fs.writeFile(TG_STATO, JSON.stringify({ posted: [...posted] }, null, 2) + '\n');
}
// Si esegue con `node build.mjs --telegram`, dopo che le pagine sono state pubblicate (vedi workflow)
if (process.argv.includes('--telegram')) await pubblicaSuTelegram(eds, true);

console.log(`OK: ${eds.length} editoriali, archivio, sitemap e feed RSS generati.`);
