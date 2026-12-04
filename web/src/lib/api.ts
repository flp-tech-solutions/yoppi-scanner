import type { Attacks, CountryFeature, Flight, NaturalEvent, Quake, RecentScan, Satellite, ScanState, ServiceStatus, Source, Summary } from './types';

async function get<T>(path: string): Promise<T> {
  const response = await fetch(path);
  if (!response.ok) throw new Error(`Falha ao carregar ${path}`);
  return response.json() as Promise<T>;
}

export const api = {
  summary: () => get<Summary>('/api/world/summary'),
  quakes: () => get<{ at: number; source: Source; items: Quake[] }>('/api/world/quakes'),
  events: () => get<{ at: number; source: Source; items: NaturalEvent[] }>('/api/world/events'),
  flights: () => get<{ at: number; source: Source; items: Flight[] }>('/api/world/flights'),
  satellites: () => get<{ at: number; source: Source; items: Satellite[] }>('/api/world/satellites'),
  attacks: () => get<Attacks>('/api/world/attacks'),
  services: () => get<{ at: number; source: Source; items: ServiceStatus[] }>('/api/world/services'),
  scans: () => get<{ at: number; items: RecentScan[] }>('/api/world/scans'),
  countries: () => get<{ features: CountryFeature[] }>('/globe/countries.json'),
};

// Análise por SSE: cada evento atualiza o estado na hora em que chega.
export function runScan(host: string, onChange: (update: (state: ScanState) => ScanState) => void): () => void {
  const source = new EventSource(`/api/scan?url=${encodeURIComponent(host)}`);
  let finished = false;
  const on = (event: string, apply: (state: ScanState, data: any) => ScanState) =>
    source.addEventListener(event, (e) => {
      const data = JSON.parse((e as MessageEvent).data);
      onChange((state) => apply(state, data));
    });
  on('start', (s, d) => ({ ...s, host: d.host, ip: d.ip, from: d.from, total: d.total }));
  on('location', (s, d) => ({ ...s, place: d }));
  on('weather', (s, d) => ({ ...s, weather: d }));
  on('check', (s, d) => ({ ...s, checks: [...s.checks.filter((c) => c.id !== d.id), d] }));
  on('done', (s, d) => {
    finished = true;
    source.close();
    return { ...s, status: 'done', score: d };
  });
  on('failure', (s, d) => {
    finished = true;
    source.close();
    return { ...s, status: 'failed', error: d.message };
  });
  source.onerror = () => {
    if (finished) return;
    finished = true;
    source.close();
    onChange((s) => (s.status === 'running' ? { ...s, status: 'failed', error: 'A conexão com o Scanner caiu. Tente de novo.' } : s));
  };
  return () => {
    finished = true;
    source.close();
  };
}
