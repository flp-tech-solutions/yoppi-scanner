import { useEffect, useState } from 'react';
import { Activity, CloudRain, Globe2, Plane, Radio, Satellite, ServerCrash, ShieldAlert, Sun, Users, Waves, WifiOff } from 'lucide-react';
import type { ServiceStatus, Summary } from '../lib/types';
import { SERVICE_COLORS } from '../globe/controller';
import { ago, countryName, fmt, fmtCompact, placePt } from '../lib/format';
import { population } from '../lib/population';

interface Props {
  summary: Summary | null;
  flights: { count: number; at: number } | null;
  satellites: number;
  services: ServiceStatus[];
  onFly: (lat: number, lng: number) => void;
  onLayer: (id: 'sst' | 'outages' | 'attacks' | 'quakes') => void;
}

const ok = <T extends object>(v: T | { error: string } | undefined | null): v is T => !!v && !('error' in v);

function Section({ icon, title, source, children }: { icon: React.ReactNode; title: string; source?: { name: string; url: string } | null; children: React.ReactNode }) {
  return (
    <section className="w-section">
      <header>
        <span className="w-icon">{icon}</span>
        <h3>{title}</h3>
      </header>
      {children}
      {source && (
        <a className="w-source" href={source.url} target="_blank" rel="noreferrer">
          Fonte: {source.name}
        </a>
      )}
    </section>
  );
}

function Spark({ values }: { values: number[] }) {
  const max = Math.max(2.5, ...values.map(Math.abs));
  const w = 120;
  const h = 34;
  const pts = values.map((v, i) => `${(i / (values.length - 1)) * w},${h / 2 - (v / max) * (h / 2)}`).join(' ');
  return (
    <svg className="spark" viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" aria-hidden="true">
      <line x1="0" x2={w} y1={h / 2} y2={h / 2} className="spark-zero" />
      <polyline points={pts} />
    </svg>
  );
}

export function WorldPanel({ summary, flights, satellites, services, onFly, onLayer }: Props) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, []);
  const pop = population(now);
  const s = summary;
  const outages = ok(s?.outages) ? s!.outages : null;
  const attacks = ok(s?.attacks) ? s!.attacks : null;

  return (
    <div className="world-panel">
      <div className="w-clock">
        <span className="live-dot" aria-hidden="true" /> Mundo agora
        <time>{new Date(now).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit', timeZone: 'UTC' })} UTC</time>
      </div>

      <Section icon={<Users size={15} />} title="População" source={{ name: 'estimativa a partir da ONU (WPP 2024)', url: 'https://population.un.org/wpp/' }}>
        <p className="w-big mono">{fmt(pop.total)}</p>
        <dl className="w-grid">
          <div><dt>Nascimentos hoje</dt><dd className="mono">{fmt(pop.birthsToday)}</dd></div>
          <div><dt>Mortes hoje</dt><dd className="mono">{fmt(pop.deathsToday)}</dd></div>
          <div><dt>Crescimento hoje</dt><dd className="mono">+{fmt(pop.growthToday)}</dd></div>
          <div><dt>Nascimentos no ano</dt><dd className="mono">{fmtCompact(pop.birthsYear)}</dd></div>
        </dl>
      </Section>

      {services.length > 0 && (
        <Section icon={<ServerCrash size={15} />} title="Serviços online" source={{ name: 'páginas de status oficiais das empresas', url: 'https://www.githubstatus.com' }}>
          <p className="w-big">
            {services.filter((x) => x.indicator === 'none').length}
            <small> de {services.length} funcionando normalmente</small>
          </p>
          <ul className="w-services">
            {services.filter((x) => !['none', 'unknown'].includes(x.indicator)).slice(0, 6).map((x) => (
              <li key={x.id}>
                <button type="button" onClick={() => onFly(x.lat, x.lng)}>
                  <img src={`/api/world/logo/${x.id}`} alt="" width={18} height={18} />
                  <span><b>{x.name}</b>{x.incidents[0]?.name || x.description}</span>
                  <em style={{ color: SERVICE_COLORS[x.indicator] }}>{x.label}</em>
                </button>
              </li>
            ))}
          </ul>
          {services.every((x) => ['none', 'unknown'].includes(x.indicator)) && <p className="w-muted">Nenhum serviço monitorado com problema agora.</p>}
        </Section>
      )}

      {ok(s?.enso) && (
        <Section icon={<Waves size={15} />} title="Clima do Pacífico" source={s!.enso.source}>
          <div className="w-row">
            <div>
              <p className={`w-pill ${s!.enso.phase === 'El Niño' ? 'hot' : s!.enso.phase === 'La Niña' ? 'cold' : ''}`}>
                {s!.enso.phase} {s!.enso.strength}
              </p>
              <p className="w-muted">Índice ONI {s!.enso.oni > 0 ? '+' : ''}{s!.enso.oni.toFixed(2)} °C · {s!.enso.season}</p>
            </div>
            <Spark values={s!.enso.history.map((h) => h.oni)} />
          </div>
          <button type="button" className="w-link" onClick={() => onLayer('sst')}>Ver o aquecimento do mar no globo</button>
        </Section>
      )}

      {ok(s?.quakes) && (
        <Section icon={<Activity size={15} />} title="Terremotos · 24 h" source={s!.quakes.source}>
          <p className="w-big">{s!.quakes.count}<small> acima de 2,5</small></p>
          <ul className="w-list">
            {s!.quakes.strongest.slice(0, 3).map((q) => (
              <li key={q.id}>
                <button type="button" onClick={() => onFly(q.lat, q.lng)}>
                  <b className="mag">M{q.mag.toFixed(1)}</b>
                  <span>{placePt(q.place)}</span>
                  <time>{ago(q.time, now)}</time>
                </button>
              </li>
            ))}
          </ul>
        </Section>
      )}

      {ok(s?.events) && (
        <Section icon={<CloudRain size={15} />} title="Eventos naturais ativos" source={s!.events.source}>
          <div className="w-chips">
            {s!.events.byKind.slice(0, 6).map((k) => (
              <span key={k.label} className="w-chip"><b>{k.count}</b> {k.label}</span>
            ))}
          </div>
        </Section>
      )}

      <Section icon={<Plane size={15} />} title="No ar e em órbita" source={{ name: 'OpenSky Network e CelesTrak', url: 'https://opensky-network.org/' }}>
        <dl className="w-grid">
          <div><dt>Aviões em voo</dt><dd className="mono">{flights ? fmt(flights.count) : '…'}</dd></div>
          <div><dt><Satellite size={12} /> Satélites</dt><dd className="mono">{satellites ? fmt(satellites) : '…'}</dd></div>
        </dl>
        {flights && <p className="w-muted">Posições coletadas {ago(flights.at, now)} e projetadas pela velocidade.</p>}
      </Section>

      {ok(s?.outages) && s!.outages.items.length > 0 && (
        <Section icon={<WifiOff size={15} />} title="Quedas de internet · 24 h" source={s!.outages.source}>
          <ul className="w-bars">
            {s!.outages.items.slice(0, 5).map((o) => (
              <li key={o.iso}>
                <span>{countryName(o.iso) || o.name}</span>
                <i style={{ width: `${Math.max(6, (o.score / outages!.items[0].score) * 100)}%` }} className="bar outage" />
              </li>
            ))}
          </ul>
        </Section>
      )}

      {ok(s?.attacks) && (
        <Section icon={<ShieldAlert size={15} />} title="Ciberataques" source={s!.attacks.source}>
          <p className="w-muted">De onde mais partem ataques (sensores do mundo todo):</p>
          <ul className="w-bars">
            {s!.attacks.countries.slice(0, 5).map((c) => (
              <li key={c.iso}>
                <span>{countryName(c.iso)}</span>
                <i style={{ width: `${Math.max(6, (c.reports / attacks!.countries[0].reports) * 100)}%` }} className="bar attack" />
              </li>
            ))}
          </ul>
          <p className="w-muted">Serviços mais visados:</p>
          <div className="w-chips">
            {s!.attacks.topPorts.slice(0, 6).map((p) => (
              <span key={p.port} className="w-chip" title={`Porta ${p.port}`}>{p.service}</span>
            ))}
          </div>
        </Section>
      )}

      {ok(s?.spaceWeather) && (
        <Section icon={<Sun size={15} />} title="Clima espacial" source={s!.spaceWeather.source}>
          <div className="w-row">
            <p className="w-big mono">Kp {s!.spaceWeather.kp.toFixed(1)}</p>
            <p className="w-muted">{s!.spaceWeather.level}<br />máximo em 24 h: {s!.spaceWeather.max24h.toFixed(1)}</p>
          </div>
        </Section>
      )}

      {!s && (
        <p className="w-loading"><Radio size={14} /> Conectando às fontes…</p>
      )}
      <p className="w-foot"><Globe2 size={12} /> Dados abertos de agências e centros de pesquisa. Cada bloco mostra a fonte.</p>
    </div>
  );
}
