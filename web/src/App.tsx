import { useCallback, useEffect, useRef, useState } from 'react';
import { Globe2, Layers, Search, ShieldCheck, Radio, LocateFixed } from 'lucide-react';
import { GlobeController, type LayerId } from './globe/controller';
import { api, runScan } from './lib/api';
import { DEFAULT_LAYERS, LAYERS } from './lib/layers';
import type { NaturalEvent, Quake, RecentScan, ScanState, ServiceStatus, Summary } from './lib/types';
import { Logo } from './components/Brand';
import { WorldPanel } from './components/WorldPanel';
import { LiveFeed } from './components/LiveFeed';
import { ScanReport } from './components/ScanReport';
import { PresenceBadge } from './components/PresenceBadge';

type MobileTab = 'mundo' | 'agora' | 'camadas' | 'analise';

const every = (ms: number, fn: () => void) => {
  fn();
  return window.setInterval(fn, ms);
};

function initialLayers(): Set<LayerId> {
  try {
    const saved = JSON.parse(localStorage.getItem('scanner.layers') || 'null');
    if (Array.isArray(saved)) return new Set(saved.filter((id) => LAYERS.some((l) => l.id === id)));
  } catch {
    /* sem armazenamento local: usa o padrão */
  }
  return new Set(DEFAULT_LAYERS);
}

export function App() {
  const globeRef = useRef<HTMLDivElement>(null);
  const controller = useRef<GlobeController | null>(null);
  const stopScan = useRef<(() => void) | null>(null);
  const [layers, setLayers] = useState<Set<LayerId>>(initialLayers);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [quakes, setQuakes] = useState<Quake[]>([]);
  const [events, setEvents] = useState<NaturalEvent[]>([]);
  const [scans, setScans] = useState<RecentScan[]>([]);
  const [services, setServices] = useState<ServiceStatus[]>([]);
  const [flights, setFlights] = useState<{ count: number; at: number } | null>(null);
  const [satellites, setSatellites] = useState(0);
  const [query, setQuery] = useState('');
  const [inputError, setInputError] = useState('');
  const [scan, setScan] = useState<ScanState | null>(null);
  const [tab, setTab] = useState<MobileTab>('mundo');
  const [layersOpen, setLayersOpen] = useState(false);

  useEffect(() => {
    const c = new GlobeController(globeRef.current!);
    controller.current = c;
    c.setLayers(layers);
    const safe = (p: Promise<unknown>) => p.catch(() => undefined);
    const timers = [
      every(120_000, () => safe(api.summary().then(setSummary))),
      every(120_000, () => safe(api.quakes().then((d) => { setQuakes(d.items); c.setWorld({ quakes: d.items }); }))),
      every(900_000, () => safe(api.events().then((d) => { setEvents(d.items); c.setWorld({ events: d.items }); }))),
      every(300_000, () => safe(api.flights().then((d) => { setFlights({ count: d.items.length, at: d.at }); c.setFlights(d.items, d.at); }))),
      every(1_800_000, () => safe(api.attacks().then((d) => c.setWorld({ attacks: d.places })))),
      every(900_000, () => safe(fetch('/api/world/outages').then((r) => r.json()).then((d) => d.items && c.setWorld({ outages: d.items })))),
      every(300_000, () => safe(api.services().then((d) => { setServices(d.items); c.setServices(d.items); }))),
      every(30_000, () => safe(api.scans().then((d) => { setScans(d.items); c.setWorld({ scans: d.items }); }))),
    ];
    safe(api.countries().then((d) => c.setWorld({ countries: d.features })));
    safe(api.satellites().then((d) => { c.setSatellites(d.items); setSatellites(c.satelliteCount()); }));
    const site = new URLSearchParams(location.search).get('site');
    if (site) {
      setQuery(site);
      startScan(site);
    }
    return () => {
      timers.forEach((t) => window.clearInterval(t));
      stopScan.current?.();
      c.destroy();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    controller.current?.setLayers(layers);
    try {
      localStorage.setItem('scanner.layers', JSON.stringify([...layers]));
    } catch {
      /* ignora */
    }
  }, [layers]);

  useEffect(() => {
    if (scan?.place?.lat !== undefined) controller.current?.setTarget({ host: scan.host, place: scan.place, from: scan.from });
  }, [scan?.place, scan?.host, scan?.from]);

  const toggle = useCallback((id: LayerId, force?: boolean) => {
    setLayers((prev) => {
      const next = new Set(prev);
      const on = force ?? !next.has(id);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });
  }, []);

  function startScan(raw: string) {
    const host = raw.trim().replace(/^https?:\/\//i, '').replace(/\/.*$/, '').toLowerCase();
    if (!/^([a-z0-9-]+\.)+[a-z]{2,}$/.test(host)) {
      setInputError('Digite um domínio válido, por exemplo: seusite.com.br');
      return;
    }
    setInputError('');
    stopScan.current?.();
    setScan({ host, status: 'running', checks: [] });
    setTab('analise');
    const url = new URL(location.href);
    url.searchParams.set('site', host);
    history.replaceState(null, '', url);
    stopScan.current = runScan(host, (update) => setScan((s) => (s ? update(s) : s)));
  }

  function closeScan() {
    stopScan.current?.();
    setScan(null);
    setTab('mundo');
    controller.current?.setTarget(null);
    controller.current?.resetView();
    const url = new URL(location.href);
    url.searchParams.delete('site');
    history.replaceState(null, '', url);
  }

  const fly = (lat: number, lng: number) => controller.current?.flyTo(lat, lng, 1.35);
  const layerFromPanel = (id: LayerId) => {
    toggle(id, true);
    if (id === 'sst') controller.current?.flyTo(-5, -120, 2.1);
  };

  const groups = ['Planeta', 'Movimento', 'Eventos', 'Internet'] as const;

  return (
    <div className={`app tab-${tab} ${scan ? 'has-scan' : ''}`}>
      <div className="globe" ref={globeRef} aria-hidden="true" />
      <div className="vignette" aria-hidden="true" />

      <header className="topbar">
        <a className="brand" href="/" aria-label="Yoppi Scanner, início">
          <Logo />
          <span>
            <b>Yoppi Scanner</b>
            <small>o planeta e o seu site, ao vivo</small>
          </span>
        </a>
        <form
          className="search"
          role="search"
          onSubmit={(e) => {
            e.preventDefault();
            startScan(query);
          }}
        >
          <label htmlFor="site" className="sr-only">Endereço do site para analisar</label>
          <Search size={17} aria-hidden="true" className="search-icon" />
          <input
            id="site"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Pesquise um site: seusite.com.br"
            autoComplete="url"
            inputMode="url"
            spellCheck={false}
            maxLength={253}
            aria-invalid={!!inputError}
            aria-describedby={inputError ? 'site-error' : undefined}
          />
          <button type="submit" className="search-btn">
            <ShieldCheck size={16} aria-hidden="true" /> <span>Analisar</span>
          </button>
          {inputError && <p id="site-error" className="search-error" role="alert">{inputError}</p>}
        </form>
        <a className="top-link" href="https://yoppi.com.br" target="_blank" rel="noreferrer">yoppi.com.br</a>
      </header>

      <aside className="panel left" aria-label="Mundo agora: últimas 24 horas">
        <WorldPanel summary={summary} flights={flights} satellites={satellites} services={services} onFly={fly} onLayer={layerFromPanel} />
      </aside>

      <aside className="panel right" aria-label={scan ? `Análise de ${scan.host}` : 'Acontecendo agora'}>
        {scan ? <ScanReport scan={scan} onClose={closeScan} /> : <LiveFeed quakes={quakes} events={events} scans={scans} services={services} onFly={fly} />}
      </aside>

      <PresenceBadge />

      <nav className={`dock ${layersOpen ? 'open' : ''}`} aria-label="Camadas do globo">
        <button type="button" className="dock-toggle" aria-expanded={layersOpen} aria-controls="layer-list" onClick={() => setLayersOpen((v) => !v)}>
          <Layers size={16} aria-hidden="true" /> Camadas <span className="count">{layers.size}</span>
        </button>
        <div id="layer-list" className="dock-list">
          {groups.map((g) => (
            <div key={g} className="dock-group" role="group" aria-label={g}>
              <span className="dock-label">{g}</span>
              {LAYERS.filter((l) => l.group === g).map((l) => (
                <button
                  key={l.id}
                  type="button"
                  className="chip"
                  aria-pressed={layers.has(l.id)}
                  title={`${l.hint} Fonte: ${l.source}.`}
                  onClick={() => toggle(l.id)}
                  style={{ ['--c' as string]: l.color }}
                >
                  <i aria-hidden="true" />
                  {l.label}
                </button>
              ))}
            </div>
          ))}
          <button type="button" className="chip ghost" onClick={() => controller.current?.resetView()}>
            <LocateFixed size={14} aria-hidden="true" /> Centralizar
          </button>
        </div>
      </nav>

      <nav className="tabs" aria-label="Seções">
        <button type="button" aria-pressed={tab === 'mundo'} onClick={() => setTab('mundo')}><Globe2 size={18} />Mundo</button>
        <button type="button" aria-pressed={tab === 'agora'} onClick={() => setTab('agora')}><Radio size={18} />Agora</button>
        <button type="button" aria-pressed={tab === 'camadas'} onClick={() => setTab('camadas')}><Layers size={18} />Camadas</button>
        {scan && <button type="button" aria-pressed={tab === 'analise'} onClick={() => setTab('analise')}><ShieldCheck size={18} />Análise</button>}
      </nav>
    </div>
  );
}
