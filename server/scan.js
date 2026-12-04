// Análise de um site: roda as verificações passivas em paralelo (nada de varredura de portas ou testes invasivos) e
// entrega cada resultado assim que fica pronto, para a tela ir acendendo os itens enquanto o globo voa até o servidor.
import { normalizeHost, resolvePublic } from './target.js';
import { rules, score } from './rules.js';
import { CHECKS, createContext } from './checks/index.js';
import { weatherAt } from './world.js';

export const TOTAL_CHECKS = CHECKS.length;

function run(check, ctx) {
  const timeoutMs = check.slow ? 45000 : 20000;
  let timer;
  const timeout = new Promise((resolve) => {
    timer = setTimeout(() => resolve({ error: 'Tempo esgotado' }), timeoutMs);
  });
  const work = check.run(ctx).catch((error) => ({ error: String(error?.cause?.message || error?.message || error) }));
  return Promise.race([work, timeout]).finally(() => clearTimeout(timer));
}

// Localização do IP: dois provedores gratuitos, cada um com limite de tempo próprio, o primeiro com coordenadas vence.
async function locate(ip) {
  const providers = [
    async () => {
      const d = await (await fetch(`https://ipwho.is/${ip}`, { signal: AbortSignal.timeout(5000) })).json();
      return d.success === false ? null : { city: d.city, region: d.region, country: d.country, iso: d.country_code, lat: d.latitude, lng: d.longitude, org: d.connection?.isp || d.connection?.org, timezone: d.timezone?.id };
    },
    async () => {
      const d = await (await fetch(`http://ip-api.com/json/${ip}`, { signal: AbortSignal.timeout(5000) })).json();
      return d.status !== 'success' ? null : { city: d.city, region: d.regionName, country: d.country, iso: d.countryCode, lat: d.lat, lng: d.lon, org: d.isp || d.org, timezone: d.timezone };
    },
  ];
  for (const provider of providers) {
    try {
      const place = await provider();
      if (place && Number.isFinite(Number(place.lat)) && Number.isFinite(Number(place.lng))) {
        return { ip, ...place, lat: Number(place.lat), lng: Number(place.lng) };
      }
    } catch {
      /* tenta o próximo */
    }
  }
  return { ip };
}

// Resultados que a tela e a IA mostram como fatos (os demais viram só achados).
const SHOWN = new Set(['ssl', 'tls-connection', 'post-quantum', 'dns', 'headers', 'tech-stack', 'social-tags', 'status', 'whois', 'firewall']);

// No máximo duas análises ao mesmo tempo (o servidor é compartilhado).
let running = 0;
const queue = [];
async function slot() {
  if (running < 2) {
    running++;
    return;
  }
  if (queue.length >= 8) throw new Error('Muitas análises na fila agora. Tente de novo em um minuto.');
  await new Promise((resolve) => queue.push(resolve));
  running++;
}
function release() {
  running--;
  queue.shift()?.();
}

const recent = [];
export const recentScans = () => recent.slice(0, 40);

export async function scan(input, visitorCountry, emit) {
  const host = normalizeHost(input);
  const ip = await resolvePublic(host);
  emit('start', { host, ip, from: visitorCountry || null, total: TOTAL_CHECKS });
  await slot();
  try {
    const located = locate(ip).then((place) => {
      if (place.lat === undefined) console.warn(`[scan] localização indisponível para ${ip}`);
      emit('location', place);
      if (Number.isFinite(place.lat)) {
        weatherAt(place.lat, place.lng).then((w) => emit('weather', w)).catch(() => {});
      }
      return place;
    });

    const findings = [];
    const ctx = createContext(host);
    await Promise.all(
      CHECKS.map(async (check) => {
        const data = await run(check, ctx);
        const failed = !data || Boolean(data.error);
        let items = [];
        if (!failed && rules[check.id]) {
          try {
            items = rules[check.id](data);
          } catch {
            items = [];
          }
        }
        findings.push(...items);
        emit('check', {
          id: check.id,
          category: check.category,
          ok: !failed,
          message: failed ? String(data?.error || 'Sem dados').slice(0, 160) : undefined,
          findings: items,
          details: !failed && SHOWN.has(check.id) ? data : undefined,
        });
      }),
    );
    const place = await located;
    const result = score(findings);
    const counts = findings.reduce((acc, x) => ({ ...acc, [x.severity]: (acc[x.severity] || 0) + 1 }), {});
    emit('done', { ...result, counts });
    if (Number.isFinite(place.lat)) {
      recent.unshift({ at: Date.now(), grade: result.grade, lat: place.lat, lng: place.lng, country: place.iso, from: visitorCountry || null });
      recent.length = Math.min(recent.length, 40);
    }
  } finally {
    release();
  }
}
