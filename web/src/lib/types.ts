export interface Source {
  name: string;
  url: string;
}

export interface Quake {
  id: string;
  mag: number;
  place: string;
  time: number;
  tsunami: boolean;
  lat: number;
  lng: number;
  depth: number;
  url: string;
}

export interface NaturalEvent {
  id: string;
  title: string;
  kind: string;
  label: string;
  lat: number;
  lng: number;
  date: string;
  track?: [number, number][];
  magnitude?: string;
}

export type Flight = [lat: number, lng: number, altKm: number, speed: number, heading: number, callsign: string, country: string];

export interface Satellite {
  name: string;
  group: string;
  l1: string;
  l2: string;
}

export interface Outage {
  iso: string;
  name: string;
  score: number;
  events: number;
}

export interface AttackPlace {
  city: string;
  country: string;
  iso: string;
  lat: number;
  lng: number;
  sources: number;
  reports: number;
}

export interface Attacks {
  at: number;
  source: Source;
  places: AttackPlace[];
  countries: { iso: string; country: string; reports: number }[];
  topPorts: { port: number; service: string; records: number; sources: number }[];
}

export interface Summary {
  at: number;
  quakes: { at: number; source: Source; count: number; strongest: Quake[] } | { error: string };
  events: { at: number; source: Source; count: number; byKind: { label: string; count: number }[] } | { error: string };
  spaceWeather: { at: number; source: Source; kp: number; max24h: number; level: string } | { error: string };
  enso: { at: number; source: Source; oni: number; phase: string; strength: string; season: string; history: { season: string; oni: number }[] } | { error: string };
  outages: { at: number; source: Source; items: Outage[] } | { error: string };
  attacks: Omit<Attacks, 'places'> | { error: string };
  services: { at: number; source: Source; total: number; problems: ServiceStatus[] } | { error: string };
}

export interface ServiceStatus {
  id: string;
  name: string;
  domain: string;
  lat: number;
  lng: number;
  iso?: string;
  page: string;
  indicator: 'none' | 'minor' | 'major' | 'critical' | 'maintenance' | 'unknown';
  label: string;
  description?: string;
  incidents: { name: string; impact: string; status: string; updated: string }[];
}

export interface RecentScan {
  at: number;
  grade: string;
  lat: number;
  lng: number;
  country: string;
  from: string | null;
}

export type Severity = 'critical' | 'issue' | 'warning' | 'info' | 'pass';

export interface Finding {
  severity: Severity;
  title: string;
  detail?: string;
}

export interface CheckResult {
  id: string;
  category: string;
  ok: boolean;
  message?: string;
  findings: Finding[];
  details?: Record<string, any>;
}

export interface ServerPlace {
  ip: string;
  city?: string;
  region?: string;
  country?: string;
  iso?: string;
  lat?: number;
  lng?: number;
  org?: string;
  timezone?: string;
}

export interface Weather {
  temperature_2m: number;
  relative_humidity_2m: number;
  wind_speed_10m: number;
  weather_code: number;
  is_day: number;
  timezone: string;
}

export interface ScanState {
  host: string;
  status: 'running' | 'done' | 'failed';
  error?: string;
  ip?: string;
  from?: string | null;
  total?: number;
  place?: ServerPlace;
  weather?: Weather;
  checks: CheckResult[];
  score?: { value: number; grade: string; counts: Partial<Record<Severity, number>> };
}

export interface CountryFeature {
  type: 'Feature';
  properties: { iso: string; name: string; lat: number; lng: number; pop: number };
  geometry: any;
}
