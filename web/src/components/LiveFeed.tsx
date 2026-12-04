import { useEffect, useState } from 'react';
import type { NaturalEvent, Quake, RecentScan, ServiceStatus } from '../lib/types';
import { ago, countryName, placePt } from '../lib/format';
import { EVENT_COLORS, GRADE_COLORS, SERVICE_COLORS } from '../globe/controller';

type Item =
  | { kind: 'quake'; at: number; data: Quake }
  | { kind: 'event'; at: number; data: NaturalEvent }
  | { kind: 'scan'; at: number; data: RecentScan }
  | { kind: 'service'; at: number; data: ServiceStatus };

interface Props {
  quakes: Quake[];
  events: NaturalEvent[];
  scans: RecentScan[];
  services: ServiceStatus[];
  onFly: (lat: number, lng: number) => void;
}

export function LiveFeed({ quakes, events, scans, services, onFly }: Props) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(t);
  }, []);

  const items: Item[] = [
    ...quakes.slice(0, 25).map((q) => ({ kind: 'quake' as const, at: q.time, data: q })),
    ...events.filter((e) => now - Date.parse(e.date) < 3 * 86400_000).map((e) => ({ kind: 'event' as const, at: Date.parse(e.date), data: e })),
    ...scans.map((s) => ({ kind: 'scan' as const, at: s.at, data: s })),
    ...services.filter((s) => !['none', 'unknown'].includes(s.indicator)).map((s) => ({ kind: 'service' as const, at: Date.parse(s.incidents[0]?.updated || '') || now, data: s })),
  ].sort((a, b) => b.at - a.at).slice(0, 40);

  return (
    <div className="feed">
      <h2 className="panel-title"><span className="live-dot" aria-hidden="true" /> Acontecendo agora</h2>
      <ol className="feed-list">
        {items.map((it) => {
          if (it.kind === 'quake') {
            const q = it.data;
            return (
              <li key={`q${q.id}`}>
                <button type="button" onClick={() => onFly(q.lat, q.lng)}>
                  <i style={{ background: '#ff8a3d' }} />
                  <span><b>Terremoto M{q.mag.toFixed(1)}</b>{placePt(q.place)}</span>
                  <time>{ago(q.time, now)}</time>
                </button>
              </li>
            );
          }
          if (it.kind === 'event') {
            const e = it.data;
            return (
              <li key={`e${e.id}`}>
                <button type="button" onClick={() => onFly(e.lat, e.lng)}>
                  <i style={{ background: EVENT_COLORS[e.kind] || '#c9b6ff' }} />
                  <span><b>{e.label}</b>{e.title}</span>
                  <time>{ago(e.date, now)}</time>
                </button>
              </li>
            );
          }
          if (it.kind === 'service') {
            const v = it.data;
            return (
              <li key={`v${v.id}`}>
                <button type="button" onClick={() => onFly(v.lat, v.lng)}>
                  <i style={{ background: SERVICE_COLORS[v.indicator] }} />
                  <span><b>{v.name} · {v.label}</b>{v.incidents[0]?.name || v.description}</span>
                  <time>{ago(it.at, now)}</time>
                </button>
              </li>
            );
          }
          const s = it.data;
          return (
            <li key={`s${s.at}${s.lat}`}>
              <button type="button" onClick={() => onFly(s.lat, s.lng)}>
                <i style={{ background: GRADE_COLORS[s.grade] }} />
                <span>
                  <b>Site analisado · nota {s.grade}</b>
                  {s.from ? `${countryName(s.from)} → ` : ''}{countryName(s.country)}
                </span>
                <time>{ago(s.at, now)}</time>
              </button>
            </li>
          );
        })}
        {!items.length && <li className="feed-empty">Carregando os acontecimentos do planeta…</li>}
      </ol>
    </div>
  );
}
