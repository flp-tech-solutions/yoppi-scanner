// As verificações do Scanner. Todas são passivas: leem o que o site e o DNS já publicam, sem varrer portas nem testar
// invasões. A página principal, o caminho por HTTP e a conexão TLS são buscados uma vez só e compartilhados.
import dns from 'dns/promises';
import { Resolver } from 'dns/promises';
import * as cheerio from 'cheerio';
import psl from 'psl';
import { fetchJson, fetchPage } from './http.js';
import { postQuantumProbe, tlsInfo } from './tls.js';
import { detectFirewall, detectTechnologies } from './signatures.js';
import { isPrivateAddress } from '../target.js';

const once = (fn) => {
  let promise;
  return () => (promise ??= fn());
};

const SECURITY_HEADERS = ['content-security-policy', 'strict-transport-security', 'x-content-type-options', 'x-frame-options', 'referrer-policy', 'permissions-policy'];

// DNS públicos que bloqueiam golpes e malware (filtros só de segurança; filtros de conteúdo adulto ficam de fora).
const PROTECTIVE_RESOLVERS = [
  { name: 'Quad9', ip: '9.9.9.9' },
  { name: 'Cloudflare Security', ip: '1.1.1.2' },
  { name: 'CleanBrowsing Security', ip: '185.228.168.9' },
  { name: 'AdGuard DNS', ip: '94.140.14.14' },
  { name: 'OpenDNS', ip: '208.67.222.222' },
  { name: 'Comodo Secure DNS', ip: '8.26.56.26' },
  { name: 'Control D (malware)', ip: '76.76.2.1' },
  { name: 'DNS4EU Protective', ip: '86.54.11.1' },
];
const OPENDNS_BLOCK_PAGES = /^146\.112\.61\.(10[4-9]|110)$/;

const registrable = (host) => psl.get(host) || host;

const safe = async (promise, fallback) => {
  try {
    return await promise;
  } catch {
    return fallback;
  }
};

async function resolveWith(ip, host) {
  const resolver = new Resolver({ timeout: 4000, tries: 1 });
  resolver.setServers([ip]);
  try {
    return { addresses: await resolver.resolve4(host) };
  } catch (error) {
    return { error: error.code };
  }
}

async function txt(name) {
  return (await safe(dns.resolveTxt(name), [])).map((parts) => parts.join(''));
}

/** Registros com o nome mais próximo subindo do subdomínio até o domínio registrável (como CAA e DMARC funcionam). */
async function climb(host, lookup) {
  const base = registrable(host);
  let name = host;
  for (;;) {
    const found = await lookup(name);
    if (found.length || name === base || !name.includes('.')) return found;
    name = name.slice(name.indexOf('.') + 1);
  }
}

export const CHECKS = [
  {
    id: 'ssl',
    category: 'Criptografia',
    async run(ctx) {
      const t = await ctx.tls();
      return { valid: t.authorized, error: t.authorizationError, issuer: t.issuer, subject: t.subject, validFrom: t.validFrom, validTo: t.validTo, key: t.key };
    },
  },
  {
    id: 'tls-connection',
    category: 'Criptografia',
    async run(ctx) {
      const t = await ctx.tls();
      return { protocol: t.protocol, cipher: t.cipher, alpn: t.alpn, forwardSecrecy: t.forwardSecrecy };
    },
  },
  {
    id: 'post-quantum',
    category: 'Criptografia',
    async run(ctx) {
      const [probe, t] = await Promise.all([postQuantumProbe(ctx.host), safe(ctx.tls(), null)]);
      return { ...probe, certificateKey: t?.key || null };
    },
  },
  {
    id: 'hsts',
    category: 'Criptografia',
    async run(ctx) {
      const page = await ctx.page();
      return { header: page.url.startsWith('https:') ? page.headers.get('strict-transport-security') : null };
    },
  },
  {
    id: 'redirects',
    category: 'Criptografia',
    async run(ctx) {
      const plain = await safe(ctx.plain(), null);
      return { chain: plain ? plain.chain : [], httpAvailable: Boolean(plain) };
    },
  },
  {
    id: 'http-security',
    category: 'Cabeçalhos de segurança',
    async run(ctx) {
      const page = await ctx.page();
      return { present: Object.fromEntries(SECURITY_HEADERS.map((h) => [h, page.headers.has(h)])) };
    },
  },
  {
    id: 'cookies',
    category: 'Cabeçalhos de segurança',
    async run(ctx) {
      const page = await ctx.page();
      return {
        cookies: page.setCookies.map((line) => {
          const [pair, ...attrs] = line.split(';').map((p) => p.trim());
          const flags = attrs.map((a) => a.toLowerCase());
          return {
            name: pair.split('=')[0],
            secure: flags.includes('secure'),
            httpOnly: flags.includes('httponly'),
            sameSite: flags.find((a) => a.startsWith('samesite='))?.split('=')[1] || null,
          };
        }),
      };
    },
  },
  {
    id: 'headers',
    category: 'Cabeçalhos de segurança',
    async run(ctx) {
      const page = await ctx.page();
      const h = page.headers;
      const cdn = h.has('cf-ray') ? 'Cloudflare' : h.has('x-amz-cf-id') ? 'CloudFront' : h.has('x-vercel-id') ? 'Vercel' : h.has('x-nf-request-id') ? 'Netlify' : h.has('x-fastly-request-id') ? 'Fastly' : undefined;
      return { server: h.get('server') || undefined, poweredBy: h.get('x-powered-by') || undefined, aspnetVersion: h.get('x-aspnet-version') || undefined, cdn };
    },
  },
  {
    id: 'page-content',
    category: 'Proteção',
    async run(ctx) {
      const page = await ctx.page();
      if (!page.url.startsWith('https:') || !/html/i.test(page.headers.get('content-type') || '')) return { analyzed: false };
      const $ = cheerio.load(page.body);
      const origin = new URL(page.url).host;
      const insecure = new Set();
      $('script[src], link[rel="stylesheet"][href], img[src], iframe[src], audio[src], video[src], source[src]').each((_, el) => {
        const value = $(el).attr('src') || $(el).attr('href') || '';
        if (/^http:\/\//i.test(value)) insecure.add(value.slice(0, 120));
      });
      const forms = $('form[action]').toArray().map((el) => $(el).attr('action') || '').filter((a) => /^http:\/\//i.test(a));
      const external = $('script[src]').toArray().filter((el) => {
        try {
          return new URL($(el).attr('src'), page.url).host !== origin;
        } catch {
          return false;
        }
      });
      const withoutSri = external.filter((el) => !$(el).attr('integrity')).length;
      return { analyzed: true, mixedContent: [...insecure].slice(0, 10), mixedCount: insecure.size, insecureForms: forms.length, externalScripts: external.length, externalWithoutSri: withoutSri };
    },
  },
  {
    id: 'dnssec',
    category: 'Domínio e DNS',
    slow: true,
    async run(ctx) {
      const query = (base) => fetchJson(`${base}?name=${encodeURIComponent(ctx.host)}&type=A&do=1`, { headers: { accept: 'application/dns-json' } });
      const answer = await query('https://dns.google/resolve').catch(() => query('https://cloudflare-dns.com/dns-query'));
      return { validated: answer.AD === true };
    },
  },
  {
    id: 'whois',
    category: 'Domínio e DNS',
    slow: true,
    async run(ctx) {
      const domain = registrable(ctx.host);
      const rdap = await fetchJson(`https://rdap.org/domain/${encodeURIComponent(domain)}`, { headers: { accept: 'application/rdap+json' }, timeoutMs: 15000 });
      const event = (action) => rdap.events?.find((e) => e.eventAction === action)?.eventDate || null;
      const registrar = rdap.entities?.find((e) => e.roles?.includes('registrar'));
      const registrarName = registrar?.vcardArray?.[1]?.find((v) => v[0] === 'fn')?.[3] || registrar?.handle || null;
      return { domain, registrar: registrarName, created: event('registration'), expires: event('expiration') };
    },
  },
  {
    id: 'dns',
    category: 'Domínio e DNS',
    async run(ctx) {
      const [a, aaaa, mx, ns] = await Promise.all([
        safe(dns.resolve4(ctx.host), []),
        safe(dns.resolve6(ctx.host), []),
        safe(dns.resolveMx(registrable(ctx.host)), []),
        safe(dns.resolveNs(registrable(ctx.host)), []),
      ]);
      return { a: a.slice(0, 4), aaaa: aaaa.slice(0, 2), mx: mx.sort((x, y) => x.priority - y.priority).map((m) => m.exchange).slice(0, 4), ns: ns.slice(0, 4) };
    },
  },
  {
    id: 'caa',
    category: 'Domínio e DNS',
    async run(ctx) {
      const records = await climb(ctx.host, (name) => safe(dns.resolveCaa(name), []));
      return { issuers: records.filter((r) => r.issue !== undefined || r.issuewild !== undefined).map((r) => r.issue ?? r.issuewild), count: records.length };
    },
  },
  {
    id: 'mail-config',
    category: 'E-mail',
    slow: true,
    async run(ctx) {
      const domain = registrable(ctx.host);
      const [mx, records, dmarc, mtaSts, tlsRpt] = await Promise.all([
        safe(dns.resolveMx(domain), []),
        txt(domain),
        (async () => {
          const isDmarc = (t) => /^v=DMARC1/i.test(t);
          const own = (await txt(`_dmarc.${ctx.host}`)).filter(isDmarc);
          return own.length || ctx.host === domain ? own : (await txt(`_dmarc.${domain}`)).filter(isDmarc);
        })(),
        txt(`_mta-sts.${domain}`),
        txt(`_smtp._tls.${domain}`),
      ]);
      return {
        domain,
        mx: mx.map((m) => m.exchange),
        spf: records.find((t) => /^v=spf1/i.test(t)) || null,
        dmarc: dmarc[0] || null,
        mtaSts: mtaSts.some((t) => /^v=STSv1/i.test(t)),
        tlsRpt: tlsRpt.some((t) => /^v=TLSRPTv1/i.test(t)),
      };
    },
  },
  {
    id: 'threats',
    category: 'Reputação',
    slow: true,
    async run(ctx) {
      const sources = [];
      const googleKey = process.env.GOOGLE_SAFE_BROWSING_KEY || process.env.GOOGLE_CLOUD_API_KEY;
      if (googleKey) {
        const body = JSON.stringify({
          client: { clientId: 'yoppi-scanner', clientVersion: '3' },
          threatInfo: {
            threatTypes: ['MALWARE', 'SOCIAL_ENGINEERING', 'UNWANTED_SOFTWARE', 'POTENTIALLY_HARMFUL_APPLICATION'],
            platformTypes: ['ANY_PLATFORM'],
            threatEntryTypes: ['URL'],
            threatEntries: [{ url: `https://${ctx.host}/` }, { url: `http://${ctx.host}/` }],
          },
        });
        const result = await safe(fetchJson(`https://safebrowsing.googleapis.com/v4/threatMatches:find?key=${googleKey}`, { method: 'POST', body, headers: { 'content-type': 'application/json' } }), null);
        if (result) sources.push({ name: 'Google Safe Browsing', listed: Array.isArray(result.matches) && result.matches.length > 0 });
      }
      if (process.env.URLHAUS_AUTH_KEY) {
        const result = await safe(fetchJson('https://urlhaus-api.abuse.ch/v1/host/', {
          method: 'POST',
          body: new URLSearchParams({ host: ctx.host }),
          headers: { 'Auth-Key': process.env.URLHAUS_AUTH_KEY },
        }), null);
        if (result) sources.push({ name: 'URLhaus', listed: result.query_status === 'ok' && Number(result.url_count) > 0 });
      }
      return { sources };
    },
  },
  {
    id: 'block-lists',
    category: 'Reputação',
    slow: true,
    async run(ctx) {
      const reference = await resolveWith('8.8.8.8', ctx.host);
      if (!reference.addresses?.length) return { resolvers: [], reference: false };
      const resolvers = await Promise.all(PROTECTIVE_RESOLVERS.map(async (r) => {
        const answer = await resolveWith(r.ip, ctx.host);
        if (answer.error === 'ETIMEOUT' || answer.error === 'ECONNREFUSED' || answer.error === 'ESERVFAIL') return null;
        const blocked = Boolean(answer.error) || answer.addresses.some((ip) => isPrivateAddress(ip) || OPENDNS_BLOCK_PAGES.test(ip));
        return { name: r.name, blocked };
      }));
      return { resolvers: resolvers.filter(Boolean), reference: true };
    },
  },
  {
    id: 'firewall',
    category: 'Proteção',
    async run(ctx) {
      return { waf: detectFirewall(await ctx.page()) };
    },
  },
  {
    id: 'security-txt',
    category: 'Proteção',
    async run(ctx) {
      for (const path of ['/.well-known/security.txt', '/security.txt']) {
        const res = await safe(fetchPage(`https://${ctx.host}${path}`, { maxRedirects: 3, bodyLimit: 32_000 }), null);
        if (res && res.status === 200 && /^contact:/im.test(res.body) && !/<html/i.test(res.body)) {
          return { present: true, url: res.url, expires: res.body.match(/^expires:\s*(.+)$/im)?.[1]?.trim() || null };
        }
      }
      return { present: false };
    },
  },
  {
    id: 'status',
    category: 'Disponibilidade',
    async run(ctx) {
      const page = await ctx.page();
      return { code: page.status, ms: page.ms, http3: /\bh3\b|h3=/.test(page.headers.get('alt-svc') || '') };
    },
  },
  {
    id: 'tech-stack',
    category: 'Detalhes',
    async run(ctx) {
      return { technologies: detectTechnologies(await ctx.page()) };
    },
  },
  {
    id: 'social-tags',
    category: 'Detalhes',
    async run(ctx) {
      const page = await ctx.page();
      const $ = cheerio.load(page.body);
      const meta = (selector) => $(selector).attr('content')?.trim() || undefined;
      return {
        title: $('title').first().text().trim().slice(0, 200) || meta('meta[property="og:title"]'),
        description: meta('meta[name="description"]') || meta('meta[property="og:description"]'),
        image: meta('meta[property="og:image"]'),
      };
    },
  },
];

export function createContext(host) {
  return {
    host,
    page: once(() => fetchPage(`https://${host}`)),
    plain: once(() => fetchPage(`http://${host}`, { bodyLimit: 0 })),
    tls: once(() => tlsInfo(host)),
  };
}
