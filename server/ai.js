// Respostas curtas para assistentes de IA (ferramentas do Yoppi Flow e de qualquer outro sistema): o mesmo dado do globo e
// da análise, resumido em português e abaixo de 4.000 caracteres, que é o que uma ferramenta de IA costuma repassar ao modelo.
import * as world from './world.js';
import { scan, TOTAL_CHECKS } from './scan.js';
import { score } from './rules.js';

const settle = async (fn) => {
  try {
    return await fn();
  } catch {
    return null;
  }
};

const regionNames = new Intl.DisplayNames(['pt-BR'], { type: 'region' });
const country = (iso) => {
  try {
    return iso ? regionNames.of(iso) : '';
  } catch {
    return iso || '';
  }
};

// Assuntos do mundo agora; "tema" filtra (terremotos, eventos, clima, internet, ataques, espaco, voos, populacao).
export async function worldForAi(theme) {
  const [summary, flights, satellites, services] = await Promise.all([
    world.summary(),
    settle(() => world.flights()),
    settle(() => world.satellites()),
    settle(() => world.services()),
  ]);
  const yearSeconds = 365.25 * 24 * 3600;
  const population = Math.round(8_231_613_070 + ((Date.now() - Date.UTC(2025, 6, 1)) / 1000) * ((132_000_000 - 62_900_000) / yearSeconds));
  const all = {
    fonte: 'Yoppi Scanner (scanner.yoppi.com.br), dados abertos com a fonte de cada item',
    atualizado_em: new Date().toISOString(),
    terremotos_24h: summary.quakes.error ? null : {
      total_acima_de_2_5: summary.quakes.count,
      mais_fortes: summary.quakes.strongest.map((q) => ({ magnitude: q.mag, local: q.place, quando: new Date(q.time).toISOString(), alerta_tsunami: q.tsunami })),
      fonte: 'USGS',
    },
    eventos_naturais_ativos: summary.events.error ? null : { total: summary.events.count, por_tipo: summary.events.byKind, fonte: 'NASA EONET' },
    clima_pacifico: summary.enso.error ? null : {
      fase: `${summary.enso.phase} ${summary.enso.strength}`.trim(),
      indice_oni: summary.enso.oni,
      trimestre: summary.enso.season,
      explicacao: 'ONI é a anomalia da temperatura do mar no Pacífico equatorial; +0,5 °C ou mais é El Niño, -0,5 °C ou menos é La Niña.',
      fonte: 'NOAA CPC',
    },
    clima_espacial: summary.spaceWeather.error ? null : { indice_kp: summary.spaceWeather.kp, maximo_24h: summary.spaceWeather.max24h, situacao: summary.spaceWeather.level, fonte: 'NOAA SWPC' },
    quedas_de_internet_24h: summary.outages.error ? null : {
      paises: summary.outages.items.slice(0, 8).map((o) => ({ pais: country(o.iso) || o.name, intensidade: o.score })),
      fonte: 'IODA (Georgia Tech)',
    },
    ciberataques: summary.attacks.error ? null : {
      paises_de_origem: summary.attacks.countries.slice(0, 6).map((c) => ({ pais: country(c.iso) || c.country, registros: c.reports })),
      servicos_mais_visados: summary.attacks.topPorts.slice(0, 6).map((p) => `${p.service} (porta ${p.port})`),
      fonte: 'SANS ISC DShield',
    },
    voos_e_orbita: {
      avioes_em_voo: flights?.items.length ?? null,
      satelites_rastreados: satellites?.items.length ?? null,
      fonte: 'OpenSky Network e CelesTrak',
    },
    servicos_online: services ? {
      monitorados: services.items.length,
      funcionando: services.items.filter((i) => i.indicator === 'none').length,
      com_problema: services.items.filter((i) => !['none', 'unknown'].includes(i.indicator)).map((i) => ({
        servico: i.name, situacao: i.label, incidente: i.incidents[0]?.name, pagina_de_status: i.page,
      })),
      fonte: 'páginas de status oficiais das empresas',
    } : null,
    populacao: { estimativa_agora: population, observacao: 'estimativa contínua a partir das projeções da ONU (WPP 2024)' },
  };
  const themes = {
    terremotos: ['terremotos_24h'],
    eventos: ['eventos_naturais_ativos'],
    clima: ['clima_pacifico', 'clima_espacial', 'eventos_naturais_ativos'],
    internet: ['quedas_de_internet_24h', 'ciberataques', 'servicos_online'],
    servicos: ['servicos_online'],
    ataques: ['ciberataques'],
    espaco: ['clima_espacial', 'voos_e_orbita'],
    voos: ['voos_e_orbita'],
    populacao: ['populacao'],
  };
  const keys = themes[String(theme || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')];
  if (!keys) return all;
  return { fonte: all.fonte, atualizado_em: all.atualizado_em, ...Object.fromEntries(keys.map((k) => [k, all[k]])) };
}

// Versão em texto curto (poucas centenas de tokens): o provedor gratuito de IA limita os tokens por minuto, e o modelo lê
// a resposta da ferramenta junto com todo o atendimento. Só o essencial de cada tema, com a fonte no fim.
export async function worldTextForAi(theme) {
  const data = await worldForAi(theme);
  const lines = [];
  const q = data.terremotos_24h;
  if (q) lines.push(`Terremotos (24 h, USGS): ${q.total_acima_de_2_5} acima de 2,5; mais fortes: ${q.mais_fortes.slice(0, 3).map((x) => `M${x.magnitude} ${x.local}`).join('; ')}.`);
  const e = data.eventos_naturais_ativos;
  if (e) lines.push(`Eventos naturais ativos (NASA): ${e.por_tipo.map((k) => `${k.count} ${k.label.toLowerCase()}`).join(', ')}.`);
  const c = data.clima_pacifico;
  if (c) lines.push(`Pacífico (NOAA): ${c.fase}, índice ONI ${c.indice_oni > 0 ? '+' : ''}${c.indice_oni} °C (${c.trimestre}).`);
  const s = data.servicos_online;
  if (s) lines.push(s.com_problema.length
    ? `Serviços online (páginas de status oficiais): ${s.funcionando} de ${s.monitorados} normais; com problema: ${s.com_problema.map((x) => `${x.servico} (${x.situacao.toLowerCase()}${x.incidente ? `: ${x.incidente}` : ''})`).join('; ')}.`
    : `Serviços online: os ${s.monitorados} monitorados funcionam normalmente.`);
  const o = data.quedas_de_internet_24h;
  if (o?.paises.length) lines.push(`Quedas de internet (24 h, IODA): ${o.paises.slice(0, 5).map((x) => x.pais).join(', ')}.`);
  const a = data.ciberataques;
  if (a) lines.push(`Ciberataques (SANS ISC): mais partem de ${a.paises_de_origem.slice(0, 3).map((x) => x.pais).join(', ')}; serviços mais visados: ${a.servicos_mais_visados.slice(0, 3).join(', ')}.`);
  const sw = data.clima_espacial;
  if (sw) lines.push(`Clima espacial (NOAA): Kp ${sw.indice_kp}, ${sw.situacao.toLowerCase()}.`);
  const v = data.voos_e_orbita;
  if (v && (v.avioes_em_voo || v.satelites_rastreados)) lines.push(`Agora: ${v.avioes_em_voo ?? '?'} aviões em voo (OpenSky) e ${v.satelites_rastreados ?? '?'} satélites rastreados (CelesTrak).`);
  const p = data.populacao;
  if (p) lines.push(`População mundial estimada (ONU): ${p.estimativa_agora.toLocaleString('pt-BR')}.`);
  lines.push('Mapa ao vivo: https://scanner.yoppi.com.br');
  return lines.join('\n');
}

const SEVERITY = { critical: 'grave', issue: 'problema', warning: 'atenção', info: 'dica' };

// Análise para a IA: espera até `deadlineMs` e devolve o que já ficou pronto (a análise completa continua no servidor).
export async function siteForAi(domain, visitorCountry, deadlineMs = 13000) {
  const state = { checks: [], place: null, score: null, failure: null, host: null };
  const running = scan(domain, visitorCountry, (event, data) => {
    if (event === 'start') state.host = data.host;
    if (event === 'location') state.place = data;
    if (event === 'check') state.checks.push(data);
    if (event === 'done') state.score = data;
  }).catch((error) => {
    state.failure = error.message;
  });
  await Promise.race([running, new Promise((resolve) => setTimeout(resolve, deadlineMs))]);
  if (state.failure) return { erro: state.failure };
  const findings = state.checks.flatMap((c) => c.findings);
  const problems = findings.filter((f) => f.severity !== 'pass');
  // Sem a análise completa (a detecção de tecnologias é a mais lenta e não entra na nota), a nota sai do que já ficou pronto.
  const graded = state.score ?? (findings.length ? score(findings) : null);
  const ssl = state.checks.find((c) => c.id === 'ssl')?.details;
  const tls = state.checks.find((c) => c.id === 'tls-connection')?.details;
  const pq = state.checks.find((c) => c.id === 'post-quantum')?.details;
  return {
    dominio: state.host || domain,
    concluida: !!state.score,
    verificacoes_prontas: `${state.checks.length} de ${TOTAL_CHECKS}`,
    nota: graded?.grade ?? null,
    pontuacao: graded?.value ?? null,
    servidor: state.place?.lat !== undefined
      ? { cidade: state.place.city, pais: state.place.country, provedor: state.place.org, observacao: /cloudflare|akamai|fastly|cloudfront/i.test(state.place.org || '') ? 'atrás de CDN: local do ponto de entrega, não do servidor de origem' : undefined }
      : null,
    conexao: tls?.protocol ?? null,
    troca_de_chaves_pos_quantica: pq?.result === 'confirmed' ? 'sim (X25519MLKEM768)' : pq?.result === 'not-negotiated' ? 'não' : null,
    certificado: ssl ? { emissor: ssl.issuer, valido_ate: ssl.validTo, valido: ssl.valid } : null,
    o_que_melhorar: problems.slice(0, 10).map((f) => ({ gravidade: SEVERITY[f.severity], item: f.title, detalhe: f.detail })),
    aprovados: findings.length - problems.length,
    relatorio_completo: `https://scanner.yoppi.com.br/?site=${encodeURIComponent(state.host || domain)}`,
    observacao: state.score ? undefined : 'Nota calculada com as verificações já prontas; o relatório completo está no link.',
  };
}
