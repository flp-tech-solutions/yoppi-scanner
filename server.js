// Yoppi Scanner: o mundo em tempo real e a análise de segurança de sites.
// /api/world/* reúne fontes abertas com cache; /api/scan analisa um site e entrega os resultados por SSE; o resto é a
// interface (Vite/React em dist/client).
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import cors from 'cors';
import dotenv from 'dotenv';
import express from 'express';
import rateLimit from 'express-rate-limit';
import * as world from './server/world.js';
import { recentScans, scan } from './server/scan.js';
import { siteForAi, worldForAi, worldTextForAi } from './server/ai.js';
import { TargetError } from './server/target.js';
import { installEgressGuard } from './server/egress-guard.js';
import { presenceHandler } from './server/presence.js';

dotenv.config();
installEgressGuard();

const app = express();
const root = path.dirname(fileURLToPath(import.meta.url));
const port = Number(process.env.PORT || 3000);
const client = path.join(root, 'dist', 'client');

app.disable('x-powered-by');
app.set('trust proxy', process.env.TRUST_PROXY ? (/^\d+$/.test(process.env.TRUST_PROXY) ? Number(process.env.TRUST_PROXY) : process.env.TRUST_PROXY) : 2);
app.use(cors({ origin: process.env.API_CORS_ORIGIN || false }));
app.use((req, res, next) => {
  res.set({
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'X-Frame-Options': 'SAMEORIGIN',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  });
  next();
});

const scanLimit = rateLimit({
  windowMs: 10 * 60 * 1000,
  limit: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Muitas análises seguidas. Espere alguns minutos e tente de novo.' },
});
const worldLimit = rateLimit({ windowMs: 60 * 1000, limit: 120, standardHeaders: true, legacyHeaders: false });

const send = (load) => async (req, res) => {
  try {
    res.set('Cache-Control', 'public, max-age=60');
    res.json(await load(req));
  } catch (error) {
    res.status(502).json({ error: `Fonte indisponível agora: ${error.message}` });
  }
};

app.use('/api/world', worldLimit);
app.get('/api/world/summary', send(() => world.summary()));
app.get('/api/world/quakes', send(() => world.quakes()));
app.get('/api/world/events', send(() => world.events()));
app.get('/api/world/flights', send(() => world.flights()));
app.get('/api/world/satellites', send(() => world.satellites()));
app.get('/api/world/outages', send(() => world.outages()));
app.get('/api/world/attacks', send(() => world.attacks()));
app.get('/api/world/services', send(() => world.services()));
app.get('/api/world/logo/:id', async (req, res) => {
  const image = await world.logo(req.params.id).catch(() => null);
  if (!image) return res.status(404).end();
  res.set({ 'Content-Type': image.type, 'Cache-Control': 'public, max-age=86400' }).send(image.body);
});
// Pessoas com o Scanner aberto agora (SSE; so a contagem, nada e gravado).
app.get('/api/presence', presenceHandler);
app.get('/api/world/scans', (req, res) => res.set('Cache-Control', 'no-store').json({ at: Date.now(), items: recentScans() }));
app.get('/api/world/weather', send((req) => {
  const lat = Number(req.query.lat);
  const lng = Number(req.query.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
    throw new Error('coordenadas inválidas');
  }
  return world.weatherAt(lat, lng);
}));

app.get('/api/scan', scanLimit, async (req, res) => {
  res.set({ 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-store', 'X-Accel-Buffering': 'no' });
  res.flushHeaders();
  let open = true;
  req.on('close', () => {
    open = false;
  });
  const emit = (event, data) => {
    if (open) res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  };
  const keepAlive = setInterval(() => open && res.write(': ping\n\n'), 15000);
  try {
    await scan(req.query.url, req.get('cf-ipcountry'), emit);
  } catch (error) {
    emit('failure', { message: error instanceof TargetError ? error.message : error.message || 'A análise falhou.' });
  } finally {
    clearInterval(keepAlive);
    res.end();
  }
});

// Para assistentes de IA (ferramentas do Yoppi Flow ou de outro sistema): JSON curto em português.
const aiLimit = rateLimit({ windowMs: 10 * 60 * 1000, limit: 60, standardHeaders: true, legacyHeaders: false, message: { erro: 'Muitas consultas seguidas.' } });
app.get('/api/ai/mundo', aiLimit, send((req) => worldForAi(req.query.tema)));
app.get('/api/ai/mundo.txt', aiLimit, async (req, res) => {
  try {
    res.type('text/plain; charset=utf-8').set('Cache-Control', 'public, max-age=60').send(await worldTextForAi(req.query.tema));
  } catch (error) {
    res.status(502).type('text/plain').send(`Fonte indisponível agora: ${error.message}`);
  }
});
app.get('/api/ai/site', aiLimit, scanLimit, async (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json(await siteForAi(String(req.query.dominio || req.query.url || ''), req.get('cf-ipcountry')));
});

app.use('/api', (req, res) => res.status(404).json({ error: 'Rota não encontrada.' }));

// Buscadores: o site é uma página só; a análise de cada domínio (?site=) não é indexada.
app.get('/robots.txt', (req, res) => res.type('text/plain').send('User-agent: *\nAllow: /\nDisallow: /api/\n\nSitemap: https://scanner.yoppi.com.br/sitemap.xml\n'));
app.get('/sitemap.xml', (req, res) => res.type('application/xml').send('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>https://scanner.yoppi.com.br/</loc><changefreq>daily</changefreq></url></urlset>\n'));

// Endereços antigos (/check/exemplo.com) levam à nova análise.
app.get(/^\/check(?:\/(.+))?$/, (req, res) => {
  const target = req.params[0];
  res.redirect(301, target ? `/?site=${encodeURIComponent(target)}` : '/');
});

if (fs.existsSync(client)) {
  app.use(express.static(client, { index: false, maxAge: '1h', setHeaders: (res, file) => {
    if (file.includes(`${path.sep}assets${path.sep}`)) res.set('Cache-Control', 'public, max-age=31536000, immutable');
  } }));
  app.get(/^\/(?!api\/).*/, (req, res) => res.set('Cache-Control', 'no-cache').sendFile(path.join(client, 'index.html')));
} else {
  app.get('/', (req, res) => res.status(503).send('Interface não compilada: rode npm run build.'));
}

app.listen(port, () => console.log(`Yoppi Scanner em http://localhost:${port}`));
