import { AlertOctagon, AlertTriangle, CheckCircle2, Info, Loader2, MapPin, MessageCircle, X, XCircle } from 'lucide-react';
import type { CheckResult, Finding, ScanState, Severity } from '../lib/types';
import { countryName, weatherLabel } from '../lib/format';
import { GRADE_COLORS } from '../globe/controller';

const ORDER: Severity[] = ['critical', 'issue', 'warning', 'info', 'pass'];
const LABEL: Record<Severity, string> = { critical: 'Grave', issue: 'Problema', warning: 'Atenção', info: 'Dica', pass: 'Ok' };
const ICON: Record<Severity, React.ReactNode> = {
  critical: <AlertOctagon size={15} />,
  issue: <XCircle size={15} />,
  warning: <AlertTriangle size={15} />,
  info: <Info size={15} />,
  pass: <CheckCircle2 size={15} />,
};
const CATEGORY_ORDER = ['Criptografia', 'Cabeçalhos de segurança', 'Reputação', 'Domínio e DNS', 'E-mail', 'Proteção', 'Disponibilidade'];
const VERDICT: Record<string, string> = {
  A: 'Muito bem protegido',
  B: 'Bem protegido, com ajustes simples',
  C: 'Proteção razoável, vale corrigir',
  D: 'Proteção fraca',
  E: 'Vários problemas de segurança',
  F: 'Situação crítica',
};

const WHATSAPP = 'https://wa.me/5492233453201?text=';

function findingsBy(checks: CheckResult[]) {
  const all: (Finding & { category: string })[] = checks.flatMap((c) => c.findings.map((f) => ({ ...f, category: c.category })));
  return all.sort((a, b) => ORDER.indexOf(a.severity) - ORDER.indexOf(b.severity));
}

export function ScanReport({ scan, onClose }: { scan: ScanState; onClose: () => void }) {
  const done = scan.checks.length;
  const total = scan.total || 21;
  const findings = findingsBy(scan.checks);
  const problems = findings.filter((f) => f.severity !== 'pass');
  const passes = findings.filter((f) => f.severity === 'pass');
  const detail = (id: string) => scan.checks.find((c) => c.id === id)?.details;
  const place = scan.place;
  const ssl = detail('ssl');
  const tls = detail('tls-connection');
  const tech = detail('tech-stack')?.technologies as { name: string; version?: string; category?: string }[] | undefined;
  const headers = detail('headers');
  const status = detail('status');
  const social = detail('social-tags');
  const pq = detail('post-quantum');
  const grade = scan.score?.grade;
  const behindCdn = /cloudflare|akamai|fastly|cloudfront|vercel|netlify/i.test(`${place?.org} ${headers?.cdn}`);

  const categories = CATEGORY_ORDER.map((name) => {
    const items = findings.filter((f) => f.category === name);
    const worst = items.find((f) => f.severity !== 'pass')?.severity;
    return { name, items, worst };
  }).filter((c) => c.items.length);

  return (
    <div className="report" aria-live="polite">
      <div className="report-head">
        <div>
          <p className="eyebrow">Análise de segurança</p>
          <h2 className="report-host">{scan.host}</h2>
          {social?.title && <p className="report-sub">{social.title}</p>}
        </div>
        <button type="button" className="icon-btn" aria-label="Fechar análise" onClick={onClose}><X size={18} /></button>
      </div>

      {scan.status === 'failed' && <p className="report-error" role="alert">{scan.error}</p>}

      {scan.status !== 'failed' && (
        <div className="score-row">
          <div className={`grade ${grade ? '' : 'pending'}`} style={grade ? { color: GRADE_COLORS[grade], borderColor: GRADE_COLORS[grade] } : undefined}>
            {grade ? grade : <Loader2 className="spin" size={28} aria-label="Analisando" />}
          </div>
          <div className="score-text">
            {grade ? (
              <>
                <b>{VERDICT[grade]}</b>
                <span>{scan.score!.value} de 100 · {problems.length} ponto(s) a melhorar</span>
              </>
            ) : (
              <>
                <b>Analisando o site…</b>
                <span>{done} de {total} verificações</span>
                <span className="progress"><i style={{ width: `${(done / total) * 100}%` }} /></span>
              </>
            )}
          </div>
        </div>
      )}

      {place && (
        <div className="report-place">
          <MapPin size={15} />
          <div>
            {place.city ? (
              <b>{place.city}{place.region && place.region !== place.city ? `, ${place.region}` : ''} · {countryName(place.iso) || place.country}</b>
            ) : (
              <b>Localização do servidor indisponível</b>
            )}
            <span className="mono">{place.ip}{place.org ? ` · ${place.org}` : ''}</span>
            {behindCdn && <span className="w-muted">O site está atrás de uma CDN: este é o ponto de entrega mais próximo, e o servidor de origem fica protegido.</span>}
            {scan.weather && (
              <span className="w-muted">
                Agora lá: {Math.round(scan.weather.temperature_2m)} °C, {weatherLabel(scan.weather.weather_code).toLowerCase()}, vento {Math.round(scan.weather.wind_speed_10m)} km/h
              </span>
            )}
          </div>
        </div>
      )}

      {(ssl || tls || status || headers?.server) && (
        <dl className="report-facts">
          {tls?.protocol && <div><dt>Conexão</dt><dd>{tls.protocol.replace('TLSv', 'TLS ')}</dd></div>}
          {(pq?.result === 'confirmed' || pq?.result === 'not-negotiated') && <div><dt>Pós-quântico</dt><dd>{pq.result === 'confirmed' ? 'Sim' : 'Não'}</dd></div>}
          {ssl?.issuer && <div><dt>Certificado</dt><dd>{ssl.issuer}</dd></div>}
          {ssl?.validTo && <div><dt>Válido até</dt><dd>{new Date(ssl.validTo).toLocaleDateString('pt-BR')}</dd></div>}
          {(status?.ms ?? 0) > 0 && <div><dt>Resposta</dt><dd>{status!.ms} ms</dd></div>}
          {headers?.server && <div><dt>Servidor</dt><dd>{headers.server}</dd></div>}
        </dl>
      )}

      {problems.length > 0 && (
        <section className="report-section">
          <h3>O que melhorar</h3>
          <ul className="findings">
            {problems.map((f, i) => (
              <li key={i} className={f.severity}>
                <span className="sev">{ICON[f.severity]}<em>{LABEL[f.severity]}</em></span>
                <div><b>{f.title}</b>{f.detail && <p>{f.detail}</p>}</div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {categories.length > 0 && (
        <section className="report-section">
          <h3>Por área</h3>
          <ul className="cats">
            {categories.map((c) => (
              <li key={c.name} className={c.worst || 'pass'}>
                {ICON[c.worst || 'pass']}
                <span>{c.name}</span>
                <small>{c.items.filter((i) => i.severity === 'pass').length}/{c.items.length} ok</small>
              </li>
            ))}
          </ul>
        </section>
      )}

      {tech && tech.length > 0 && (
        <section className="report-section">
          <h3>Tecnologias detectadas</h3>
          <div className="w-chips">
            {tech.map((t) => (
              <span key={t.name} className="w-chip" title={t.category}>{t.name}{t.version ? ` ${t.version}` : ''}</span>
            ))}
          </div>
        </section>
      )}

      {passes.length > 0 && (
        <details className="report-section">
          <summary>{passes.length} verificações aprovadas</summary>
          <ul className="findings compact">
            {passes.map((f, i) => (
              <li key={i} className="pass"><span className="sev">{ICON.pass}</span><div><b>{f.title}</b>{f.detail && <p>{f.detail}</p>}</div></li>
            ))}
          </ul>
        </details>
      )}

      {scan.status === 'done' && (
        <a className="cta" href={`${WHATSAPP}${encodeURIComponent(`Olá Yoppi! Analisei ${scan.host} no Yoppi Scanner (nota ${grade}) e quero ajuda para melhorar a segurança.`)}`} target="_blank" rel="noreferrer">
          <MessageCircle size={16} /> Falar com um especialista da Yoppi
        </a>
      )}
      <p className="report-note">Verificações passivas e públicas (certificado, cabeçalhos, DNS, listas de ameaças). Nenhum teste invasivo é feito. Analise apenas sites seus ou que você tem autorização para avaliar.</p>
    </div>
  );
}
