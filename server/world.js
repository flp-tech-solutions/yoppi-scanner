// "O mundo agora": fontes abertas e gratuitas, todas oficiais ou de pesquisa, reunidas com cache para não sobrecarregar
// quem publica os dados. Cada resposta traz a fonte e a hora da coleta, para a tela mostrar de onde vem cada número.
import { promises as fs } from 'fs';
import os from 'os';
import path from 'path';
import { cached, fetchJson, fetchText } from './cache.js';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

export const sources = {
  quakes: { name: 'USGS (Serviço Geológico dos EUA)', url: 'https://earthquake.usgs.gov/earthquakes/feed/' },
  events: { name: 'NASA EONET', url: 'https://eonet.gsfc.nasa.gov/' },
  flights: { name: 'OpenSky Network', url: 'https://opensky-network.org/' },
  satellites: { name: 'CelesTrak', url: 'https://celestrak.org/' },
  spaceWeather: { name: 'NOAA SWPC', url: 'https://www.swpc.noaa.gov/' },
  enso: { name: 'NOAA CPC (índice ONI)', url: 'https://www.cpc.ncep.noaa.gov/' },
  outages: { name: 'IODA (Georgia Tech)', url: 'https://ioda.inetintel.cc.gatech.edu/' },
  attacks: { name: 'SANS ISC DShield', url: 'https://isc.sans.edu/' },
  botnets: { name: 'abuse.ch Feodo Tracker', url: 'https://feodotracker.abuse.ch/' },
  weather: { name: 'Open-Meteo', url: 'https://open-meteo.com/' },
  services: { name: 'páginas de status oficiais das empresas', url: 'https://www.atlassian.com/software/statuspage' },
};

const EVENT_KINDS = {
  wildfires: 'Incêndio',
  severeStorms: 'Tempestade',
  volcanoes: 'Vulcão',
  floods: 'Enchente',
  drought: 'Seca',
  dustHaze: 'Poeira e fumaça',
  landslides: 'Deslizamento',
  seaLakeIce: 'Gelo marinho',
  snow: 'Neve',
  tempExtremes: 'Temperatura extrema',
  waterColor: 'Alteração na água',
  manmade: 'Causado pelo homem',
  earthquakes: 'Terremoto',
};

const PORTS = {
  21: 'FTP', 22: 'SSH', 23: 'Telnet', 25: 'SMTP', 53: 'DNS', 80: 'HTTP', 110: 'POP3', 123: 'NTP', 143: 'IMAP',
  443: 'HTTPS', 445: 'SMB (Windows)', 1433: 'SQL Server', 1723: 'VPN PPTP', 2323: 'Telnet alternativo', 3306: 'MySQL',
  3389: 'Área de trabalho remota', 5060: 'Telefonia SIP', 5432: 'PostgreSQL', 5555: 'Android (ADB)', 5900: 'VNC',
  6379: 'Redis', 8080: 'HTTP alternativo', 8443: 'HTTPS alternativo', 8728: 'MikroTik', 9200: 'Elasticsearch',
  27017: 'MongoDB', 37215: 'Roteadores Huawei', 52869: 'Roteadores (UPnP)',
};

export function quakes() {
  return cached('quakes', 2 * MINUTE, async () => {
    const data = await fetchJson('https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/2.5_day.geojson');
    const items = data.features
      .map((f) => ({
        id: f.id,
        mag: Math.round(f.properties.mag * 10) / 10,
        place: f.properties.place,
        time: f.properties.time,
        tsunami: f.properties.tsunami === 1,
        lng: f.geometry.coordinates[0],
        lat: f.geometry.coordinates[1],
        depth: Math.round(f.geometry.coordinates[2]),
        url: f.properties.url,
      }))
      .sort((a, b) => b.time - a.time);
    return { at: Date.now(), source: sources.quakes, items };
  });
}

export function events() {
  return cached('events', 15 * MINUTE, async () => {
    const data = await fetchJson('https://eonet.gsfc.nasa.gov/api/v3/events?status=open&days=30', { timeoutMs: 30000 });
    const items = data.events
      .map((e) => {
        const points = e.geometry.filter((g) => g.type === 'Point');
        const last = points[points.length - 1];
        if (!last) return null;
        const category = e.categories[0]?.id;
        return {
          id: e.id,
          title: e.title,
          kind: category,
          label: EVENT_KINDS[category] || 'Evento natural',
          lng: last.coordinates[0],
          lat: last.coordinates[1],
          date: last.date,
          track: category === 'severeStorms' && points.length > 1 ? points.map((p) => [p.coordinates[1], p.coordinates[0]]) : undefined,
          magnitude: last.magnitudeValue ? `${last.magnitudeValue} ${last.magnitudeUnit || ''}`.trim() : undefined,
        };
      })
      .filter(Boolean);
    return { at: Date.now(), source: sources.events, items };
  });
}

// Anônimo, o OpenSky libera 400 créditos por dia e o mapa do mundo custa 4: uma coleta a cada 15 minutos no máximo.
// Entre as coletas, a tela projeta cada avião pela velocidade e o rumo informados.
export function flights() {
  return cached('flights', 15 * MINUTE, async () => {
    const data = await fetchJson('https://opensky-network.org/api/states/all', { timeoutMs: 45000 });
    const items = (data.states || [])
      .filter((s) => s[5] !== null && s[6] !== null && !s[8])
      .map((s) => [
        Math.round(s[6] * 1000) / 1000,
        Math.round(s[5] * 1000) / 1000,
        Math.round((s[13] ?? s[7] ?? 0) / 100) / 10,
        Math.round(s[9] ?? 0),
        Math.round(s[10] ?? 0),
        (s[1] || '').trim(),
        s[2],
      ]);
    return { at: data.time * 1000, source: sources.flights, fields: ['lat', 'lng', 'altKm', 'speed', 'heading', 'callsign', 'country'], items };
  });
}

const SATELLITE_GROUPS = [
  ['stations', 'Estações espaciais'],
  ['visual', 'Mais brilhantes'],
  ['gps-ops', 'GPS'],
  ['galileo', 'Galileo'],
  ['weather', 'Meteorológicos'],
  ['starlink', 'Starlink'],
];

// O CelesTrak recusa (403) um novo download do mesmo grupo antes de 2 horas. Cada grupo tem cache próprio de 3 horas,
// guardado também em disco para sobreviver a um reinício; um grupo que falhar não derruba os outros.
const SAT_DIR = path.join(os.tmpdir(), 'yoppi-scanner-satellites');

async function satelliteGroup(group) {
  const file = path.join(SAT_DIR, `${group}.tle`);
  try {
    const stat = await fs.stat(file);
    if (Date.now() - stat.mtimeMs < 3 * HOUR) return fs.readFile(file, 'utf8');
  } catch {
    /* ainda não baixado */
  }
  try {
    const text = await fetchText(`https://celestrak.org/NORAD/elements/gp.php?GROUP=${group}&FORMAT=tle`, { timeoutMs: 40000 });
    await fs.mkdir(SAT_DIR, { recursive: true });
    await fs.writeFile(file, text);
    return text;
  } catch (error) {
    try {
      return await fs.readFile(file, 'utf8');
    } catch {
      throw error;
    }
  }
}

export function satellites() {
  return cached('satellites', 3 * HOUR, async () => {
    const seen = new Set();
    const items = [];
    for (const [group, label] of SATELLITE_GROUPS) {
      let text;
      try {
        text = await satelliteGroup(group);
      } catch {
        continue;
      }
      const lines = text.split(/\r?\n/).filter((l) => l.trim());
      const limit = group === 'starlink' ? 1500 : Infinity;
      let taken = 0;
      for (let i = 0; i + 2 < lines.length && taken < limit; i += 3) {
        const [name, l1, l2] = [lines[i]?.trim(), lines[i + 1], lines[i + 2]];
        if (!l1?.startsWith('1 ') || !l2?.startsWith('2 ')) continue;
        const id = l1.slice(2, 7);
        if (seen.has(id)) continue;
        seen.add(id);
        items.push({ name, group: label, l1, l2 });
        taken++;
      }
    }
    if (!items.length) throw new Error('CelesTrak indisponível');
    return { at: Date.now(), source: sources.satellites, items };
  });
}

export function spaceWeather() {
  return cached('space-weather', 30 * MINUTE, async () => {
    const data = await fetchJson('https://services.swpc.noaa.gov/products/noaa-planetary-k-index.json');
    const rows = data.map((r) => (Array.isArray(r) ? { time_tag: r[0], Kp: Number(r[1]) } : r)).filter((r) => Number.isFinite(Number(r.Kp)));
    const last = rows[rows.length - 1];
    const dayAgo = Date.now() - 24 * HOUR;
    const max24h = Math.max(...rows.filter((r) => Date.parse(`${r.time_tag}Z`) >= dayAgo).map((r) => Number(r.Kp)), Number(last.Kp));
    const kp = Number(last.Kp);
    const level = kp >= 7 ? 'Tempestade geomagnética forte' : kp >= 5 ? 'Tempestade geomagnética' : kp >= 4 ? 'Campo agitado' : 'Calmo';
    return { at: Date.now(), source: sources.spaceWeather, kp, max24h, level, time: `${last.time_tag}Z` };
  });
}

export function enso() {
  return cached('enso', 12 * HOUR, async () => {
    const text = await fetchText('https://www.cpc.ncep.noaa.gov/data/indices/oni.ascii.txt');
    const rows = text.trim().split(/\r?\n/).slice(1).map((l) => l.trim().split(/\s+/)).filter((r) => r.length >= 4);
    const [season, year, , anomaly] = rows[rows.length - 1];
    const oni = Number(anomaly);
    const phase = oni >= 0.5 ? 'El Niño' : oni <= -0.5 ? 'La Niña' : 'Neutro';
    const strength = Math.abs(oni) >= 2 ? 'muito forte' : Math.abs(oni) >= 1.5 ? 'forte' : Math.abs(oni) >= 1 ? 'moderado' : Math.abs(oni) >= 0.5 ? 'fraco' : '';
    const history = rows.slice(-12).map((r) => ({ season: `${r[0]} ${r[1]}`, oni: Number(r[3]) }));
    return { at: Date.now(), source: sources.enso, oni, phase, strength, season: `${season} ${year}`, history };
  });
}

export function outages() {
  return cached('outages', 15 * MINUTE, async () => {
    const until = Math.floor(Date.now() / 1000);
    const data = await fetchJson(
      `https://api.ioda.inetintel.cc.gatech.edu/v2/outages/summary?from=${until - 86400}&until=${until}&entityType=country`,
      { timeoutMs: 30000 },
    );
    const items = (data.data || [])
      .map((d) => ({ iso: d.entity.code, name: d.entity.name, score: Math.round(d.scores.overall), events: d.event_cnt }))
      .sort((a, b) => b.score - a.score);
    return { at: Date.now(), source: sources.outages, items };
  });
}

async function geolocate(ips) {
  const located = new Map();
  for (let i = 0; i < ips.length; i += 100) {
    const batch = ips.slice(i, i + 100);
    const response = await fetch('http://ip-api.com/batch?fields=status,query,countryCode,country,city,lat,lon', {
      method: 'POST',
      body: JSON.stringify(batch),
      signal: AbortSignal.timeout(20000),
    });
    if (!response.ok) break;
    for (const r of await response.json()) if (r.status === 'success') located.set(r.query, r);
  }
  return located;
}

// Origem dos ataques: os 100 endereços que mais atacaram os sensores do DShield nos últimos dias. Na tela aparecem só a
// cidade e o país (nunca o endereço), somados por local.
export function attacks() {
  return cached('attacks', HOUR, async () => {
    const [sourcesList, ports, botnets] = await Promise.all([
      fetchJson('https://isc.sans.edu/api/sources/attacks/100?json'),
      fetchJson('https://isc.sans.edu/api/topports/records/10?json'),
      fetchJson('https://feodotracker.abuse.ch/downloads/ipblocklist_recommended.json').catch(() => []),
    ]);
    const list = Array.isArray(sourcesList) ? sourcesList.filter((s) => s.ip) : [];
    const located = await geolocate(list.map((s) => s.ip));
    const byPlace = new Map();
    for (const s of list) {
      const g = located.get(s.ip);
      if (!g) continue;
      const key = `${g.city}|${g.countryCode}`;
      const place = byPlace.get(key) || { city: g.city, country: g.country, iso: g.countryCode, lat: g.lat, lng: g.lon, sources: 0, reports: 0 };
      place.sources += 1;
      place.reports += Number(s.count) || 0;
      byPlace.set(key, place);
    }
    const byCountry = new Map();
    for (const p of byPlace.values()) {
      const c = byCountry.get(p.iso) || { iso: p.iso, country: p.country, reports: 0 };
      c.reports += p.reports;
      byCountry.set(p.iso, c);
    }
    const topPorts = Object.values(ports)
      .filter((p) => p && p.targetport !== undefined)
      .map((p) => ({ port: Number(p.targetport), service: PORTS[p.targetport] || `Porta ${p.targetport}`, records: Number(p.records), sources: Number(p.sources) }));
    const c2 = Array.isArray(botnets) ? botnets : [];
    const botnetCountries = Object.entries(
      c2.reduce((acc, b) => ({ ...acc, [b.country]: (acc[b.country] || 0) + 1 }), {}),
    ).map(([iso, servers]) => ({ iso, servers })).sort((a, b) => b.servers - a.servers);
    return {
      at: Date.now(),
      source: sources.attacks,
      botnetSource: sources.botnets,
      places: [...byPlace.values()].sort((a, b) => b.reports - a.reports),
      countries: [...byCountry.values()].sort((a, b) => b.reports - a.reports),
      topPorts,
      botnets: { servers: c2.length, countries: botnetCountries.slice(0, 8) },
    };
  });
}

export function weatherAt(lat, lng) {
  const key = `weather:${lat.toFixed(1)}:${lng.toFixed(1)}`;
  return cached(key, 15 * MINUTE, async () => {
    const data = await fetchJson(
      `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lng}&current=temperature_2m,relative_humidity_2m,wind_speed_10m,weather_code,is_day&timezone=auto`,
    );
    return { at: Date.now(), source: sources.weather, ...data.current, timezone: data.timezone };
  });
}

// Panorama resumido para o painel de 24 horas: cada fonte é opcional e uma falha não derruba as outras.
export async function summary() {
  const settle = async (fn) => {
    try {
      return await fn();
    } catch (error) {
      return { error: error.message };
    }
  };
  const [q, e, sw, en, out, att, svc] = await Promise.all([quakes, events, spaceWeather, enso, outages, attacks, services].map(settle));
  return {
    at: Date.now(),
    quakes: q.error ? q : { at: q.at, source: q.source, count: q.items.length, strongest: [...q.items].sort((a, b) => b.mag - a.mag).slice(0, 5) },
    events: e.error ? e : {
      at: e.at,
      source: e.source,
      count: e.items.length,
      byKind: Object.entries(e.items.reduce((acc, i) => ({ ...acc, [i.label]: (acc[i.label] || 0) + 1 }), {}))
        .map(([label, count]) => ({ label, count })).sort((a, b) => b.count - a.count),
    },
    spaceWeather: sw,
    enso: en,
    outages: out.error ? out : { at: out.at, source: out.source, items: out.items.slice(0, 12) },
    services: svc.error ? svc : { at: svc.at, source: svc.source, total: svc.items.length, problems: svc.items.filter((i) => !['none', 'unknown'].includes(i.indicator)) },
    attacks: att.error ? att : { at: att.at, source: att.source, botnetSource: att.botnetSource, countries: att.countries.slice(0, 8), topPorts: att.topPorts, botnets: att.botnets },
  };
}

// Serviços online: a situação que cada empresa publica na própria página de status (formato Statuspage, aberto).
// A sede define onde o logo aparece no globo. Nenhum dado de terceiros que proíba cópia (como o Downdetector) é usado.
export const SERVICES = [
  ['github', 'GitHub', 'www.githubstatus.com', 'github.com', 37.78, -122.39],
  ['cloudflare', 'Cloudflare', 'www.cloudflarestatus.com', 'cloudflare.com', 37.78, -122.39],
  ['discord', 'Discord', 'discordstatus.com', 'discord.com', 37.78, -122.39],
  ['openai', 'OpenAI (ChatGPT)', 'status.openai.com', 'openai.com', 37.78, -122.39],
  ['claude', 'Claude (Anthropic)', 'status.claude.com', 'claude.ai', 37.78, -122.39],
  ['reddit', 'Reddit', 'www.redditstatus.com', 'reddit.com', 37.78, -122.39],
  ['dropbox', 'Dropbox', 'status.dropbox.com', 'dropbox.com', 37.78, -122.39],
  ['twilio', 'Twilio', 'status.twilio.com', 'twilio.com', 37.78, -122.39],
  ['vercel', 'Vercel', 'www.vercel-status.com', 'vercel.com', 37.78, -122.39],
  ['figma', 'Figma', 'status.figma.com', 'figma.com', 37.78, -122.39],
  ['stripe', 'Stripe', 'www.stripestatus.com', 'stripe.com', 37.78, -122.39],
  ['coinbase', 'Coinbase', 'status.coinbase.com', 'coinbase.com', 37.78, -122.39],
  ['box', 'Box', 'status.box.com', 'box.com', 37.48, -122.23],
  ['netlify', 'Netlify', 'www.netlifystatus.com', 'netlify.com', 37.78, -122.39],
  ['sentry', 'Sentry', 'status.sentry.io', 'sentry.io', 37.78, -122.39],
  ['render', 'Render', 'status.render.com', 'render.com', 37.78, -122.39],
  ['circleci', 'CircleCI', 'status.circleci.com', 'circleci.com', 37.78, -122.39],
  ['grammarly', 'Grammarly', 'status.grammarly.com', 'grammarly.com', 37.78, -122.39],
  ['digitalocean', 'DigitalOcean', 'status.digitalocean.com', 'digitalocean.com', 40.71, -74.0],
  ['mongodb', 'MongoDB', 'status.mongodb.com', 'mongodb.com', 40.71, -74.0],
  ['squarespace', 'Squarespace', 'status.squarespace.com', 'squarespace.com', 40.71, -74.0],
  ['hubspot', 'HubSpot', 'status.hubspot.com', 'hubspot.com', 42.37, -71.1],
  ['epic', 'Epic Games', 'status.epicgames.com', 'epicgames.com', 35.79, -78.78],
  ['atlassian', 'Atlassian (Jira)', 'status.atlassian.com', 'atlassian.com', -33.87, 151.21],
  ['wise', 'Wise', 'status.wise.com', 'wise.com', 51.51, -0.13],
  ['klarna', 'Klarna', 'status.klarna.com', 'klarna.com', 59.33, 18.07],
  ['miro', 'Miro', 'status.miro.com', 'miro.com', 52.37, 4.9],
  ['supabase', 'Supabase', 'status.supabase.com', 'supabase.com', 1.29, 103.85],
  ['pagarme', 'Pagar.me', 'status.pagar.me', 'pagar.me', -23.55, -46.63],
  ['iugu', 'iugu', 'status.iugu.com', 'iugu.com', -23.55, -46.63],
  ['ebanx', 'EBANX', 'status.ebanx.com', 'ebanx.com', -25.43, -49.27],
  ['nuvemshop', 'Nuvemshop', 'status.nuvemshop.com.br', 'nuvemshop.com.br', -34.6, -58.38],
];

const HQ_COUNTRY = { '37.78': 'US', '37.48': 'US', '40.71': 'US', '42.37': 'US', '35.79': 'US', '-33.87': 'AU', '51.51': 'GB', '59.33': 'SE', '52.37': 'NL', '1.29': 'SG', '-23.55': 'BR', '-25.43': 'BR', '-34.6': 'AR' };

const STATUS_LABEL = { none: 'Funcionando', minor: 'Instabilidade', major: 'Falha parcial', critical: 'Fora do ar', maintenance: 'Manutenção' };

export function services() {
  return cached('services', 5 * MINUTE, async () => {
    const items = await Promise.all(SERVICES.map(async ([id, name, statusHost, domain, lat, lng]) => {
      const base = { id, name, domain, lat, lng, iso: HQ_COUNTRY[String(lat)], page: `https://${statusHost}` };
      try {
        const data = await fetchJson(`https://${statusHost}/api/v2/status.json`, { timeoutMs: 8000 });
        const indicator = data.status?.indicator || 'none';
        let incidents = [];
        if (indicator !== 'none') {
          const open = await fetchJson(`https://${statusHost}/api/v2/incidents/unresolved.json`, { timeoutMs: 8000 }).catch(() => ({ incidents: [] }));
          incidents = (open.incidents || []).slice(0, 3).map((i) => ({ name: i.name, impact: i.impact, status: i.status, updated: i.updated_at }));
        }
        return { ...base, indicator, label: STATUS_LABEL[indicator] || data.status?.description, description: data.status?.description, incidents };
      } catch {
        return { ...base, indicator: 'unknown', label: 'Sem resposta da página de status', incidents: [] };
      }
    }));
    const order = { critical: 0, major: 1, minor: 2, maintenance: 3, unknown: 4, none: 5 };
    items.sort((a, b) => order[a.indicator] - order[b.indicator] || a.name.localeCompare(b.name));
    return { at: Date.now(), source: sources.services, items };
  });
}

// Ícones dos serviços: baixados uma vez pelo servidor (o navegador do visitante não fala com terceiros) e guardados em memória.
const logos = new Map();
export async function logo(id) {
  const service = SERVICES.find((s) => s[0] === id);
  if (!service) return null;
  if (logos.has(id)) return logos.get(id);
  const response = await fetch(`https://www.google.com/s2/favicons?domain=${service[3]}&sz=64`, { signal: AbortSignal.timeout(8000) });
  if (!response.ok) return null;
  const image = { type: response.headers.get('content-type') || 'image/png', body: Buffer.from(await response.arrayBuffer()) };
  logos.set(id, image);
  return image;
}

export const eventKinds = EVENT_KINDS;

