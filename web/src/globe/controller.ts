// Controle do globo 3D (globe.gl + three.js). Camadas:
// - dia e noite pelo ponto subsolar real; imagens globais da NASA (chuva, temperatura do mar, focos de calor);
// - aviões e satélites como nuvens de pontos próprias (milhares de objetos em uma só chamada de desenho),
//   reposicionados a cada segundo (aviões pela velocidade e rumo informados; satélites pela órbita SGP4);
// - terremotos, eventos naturais, origens de ataques, quedas de internet, trajetórias de tempestades e análises recentes.
import Globe, { type GlobeInstance } from 'globe.gl';
import * as THREE from 'three';
import { twoline2satrec, propagate, gstime, eciToGeodetic, degreesLat, degreesLong, type SatRec } from 'satellite.js';
import { subsolarPoint } from './sun';
import type { AttackPlace, CountryFeature, Flight, NaturalEvent, Outage, Quake, RecentScan, Satellite, ServerPlace, ServiceStatus } from '../lib/types';
import { ago, countryName, placePt } from '../lib/format';

export type LayerId = 'daynight' | 'rain' | 'sst' | 'fires' | 'flights' | 'satellites' | 'quakes' | 'events' | 'services' | 'outages' | 'attacks' | 'scans';

export const EVENT_COLORS: Record<string, string> = {
  wildfires: '#ff5a3c',
  severeStorms: '#6ec1ff',
  volcanoes: '#ff9b3d',
  floods: '#3d8bff',
  seaLakeIce: '#d8f3ff',
  drought: '#e8c56d',
  dustHaze: '#c9a27a',
  landslides: '#b5835a',
};
export const SERVICE_COLORS: Record<string, string> = { none: '#3ee39a', minor: '#f5d14a', major: '#ff9f43', critical: '#ff3b5c', maintenance: '#6ec1ff', unknown: '#8d96b8' };
export const GRADE_COLORS: Record<string, string> = { A: '#3ee39a', B: '#9be35a', C: '#f5d14a', D: '#ff9f43', E: '#ff6b4a', F: '#ff3b5c' };

const GIBS = (layer: string, width = 4096) =>
  `https://gibs.earthdata.nasa.gov/wms/epsg4326/best/wms.cgi?SERVICE=WMS&REQUEST=GetMap&VERSION=1.3.0&LAYERS=${layer}` +
  `&CRS=EPSG:4326&BBOX=-90,-180,90,180&WIDTH=${width}&HEIGHT=${width / 2}&FORMAT=image/png&TRANSPARENT=true`;

const OVERLAYS: Partial<Record<LayerId, { url: () => string; opacity: number; lift: number }>> = {
  sst: { url: () => GIBS('GHRSST_L4_MUR_Sea_Surface_Temperature_Anomalies', 2048), opacity: 0.72, lift: 1.001 },
  rain: { url: () => GIBS('IMERG_Precipitation_Rate', 2048), opacity: 0.6, lift: 1.002 },
  fires: { url: () => GIBS('VIIRS_NOAA20_Thermal_Anomalies_375m_All', 4096), opacity: 1, lift: 1.003 },
};

const escape = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const tip = (title: string, lines: string[], color = '#8fa2ff') =>
  `<div class="globe-tip"><b style="color:${color}">${escape(title)}</b>${lines.map((l) => `<span>${escape(l)}</span>`).join('')}</div>`;

type PointItem =
  | { type: 'quake'; lat: number; lng: number; item: Quake }
  | { type: 'event'; lat: number; lng: number; item: NaturalEvent }
  | { type: 'attack'; lat: number; lng: number; item: AttackPlace };

const VERTEX = `
varying vec3 vNormal;
varying vec2 vUv;
void main() {
  vNormal = normalize(normalMatrix * normal);
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const FRAGMENT = `
#define PI 3.141592653589793
uniform sampler2D dayTexture;
uniform sampler2D nightTexture;
uniform vec2 sunPosition;
uniform vec2 globeRotation;
uniform float nightMix;
varying vec3 vNormal;
varying vec2 vUv;
float toRad(in float a) { return a * PI / 180.0; }
vec3 polarToCartesian(in vec2 c) {
  float theta = toRad(90.0 - c.x);
  float phi = toRad(90.0 - c.y);
  return vec3(sin(phi) * cos(theta), cos(phi), sin(phi) * sin(theta));
}
void main() {
  float invLon = toRad(globeRotation.x);
  float invLat = -toRad(globeRotation.y);
  mat3 rotX = mat3(1, 0, 0, 0, cos(invLat), -sin(invLat), 0, sin(invLat), cos(invLat));
  mat3 rotY = mat3(cos(invLon), 0, sin(invLon), 0, 1, 0, -sin(invLon), 0, cos(invLon));
  vec3 sun = rotX * rotY * polarToCartesian(sunPosition);
  float intensity = dot(normalize(vNormal), normalize(sun));
  vec4 day = texture2D(dayTexture, vUv);
  vec4 night = texture2D(nightTexture, vUv);
  float blend = mix(1.0, smoothstep(-0.12, 0.12, intensity), nightMix);
  vec4 color = mix(night * 1.35, day, blend);
  float rim = pow(1.0 - max(dot(normalize(vNormal), vec3(0.0, 0.0, 1.0)), 0.0), 3.0);
  gl_FragColor = color + vec4(0.20, 0.32, 0.75, 0.0) * rim * 0.55;
}`;

function dotTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.35, 'rgba(255,255,255,0.85)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(canvas);
}

// Projeta uma posição pela distância percorrida (m) num rumo (graus) sobre a esfera.
function advance(lat: number, lng: number, heading: number, meters: number): [number, number] {
  const R = 6_371_000;
  const d = meters / R;
  const h = (heading * Math.PI) / 180;
  const p1 = (lat * Math.PI) / 180;
  const l1 = (lng * Math.PI) / 180;
  const p2 = Math.asin(Math.sin(p1) * Math.cos(d) + Math.cos(p1) * Math.sin(d) * Math.cos(h));
  const l2 = l1 + Math.atan2(Math.sin(h) * Math.sin(d) * Math.cos(p1), Math.cos(d) - Math.sin(p1) * Math.sin(p2));
  return [(p2 * 180) / Math.PI, ((((l2 * 180) / Math.PI) + 540) % 360) - 180];
}

// Altitude dos satélites fora de escala (senão os GPS ficariam atrás da câmera): camadas em escala logarítmica.
const satelliteAltitude = (km: number) => 0.045 + (0.42 * Math.log10(1 + km / 1000)) / Math.log10(37);

export interface GlobeHandlers {
  onInteract?: () => void;
}

export class GlobeController {
  readonly globe: GlobeInstance;
  private material: THREE.ShaderMaterial;
  private overlays = new Map<LayerId, THREE.Mesh>();
  private layers = new Set<LayerId>();
  private flightsPoints: THREE.Points;
  private satPoints: THREE.Points;
  private starlinkPoints: THREE.Points;
  private flights: Flight[] = [];
  private flightsAt = 0;
  private sats: { rec: SatRec; name: string; group: string; starlink: boolean; slot: number }[] = [];
  private iss: { lat: number; lng: number; alt: number } | null = null;
  private quakes: Quake[] = [];
  private events: NaturalEvent[] = [];
  private attacks: AttackPlace[] = [];
  private outages: Outage[] = [];
  private countries: CountryFeature[] = [];
  private scans: RecentScan[] = [];
  private services: ServiceStatus[] = [];
  private serviceMarkers = new Map<string, any>();
  private target: { host: string; place: ServerPlace; from?: string | null } | null = null;
  private timers: number[] = [];
  private resizeObserver: ResizeObserver;
  private idleTimer = 0;

  constructor(private element: HTMLElement, private handlers: GlobeHandlers = {}) {
    const loader = new THREE.TextureLoader();
    this.material = new THREE.ShaderMaterial({
      uniforms: {
        dayTexture: { value: loader.load('/globe/earth-blue-marble.jpg') },
        nightTexture: { value: loader.load('/globe/earth-night.jpg') },
        sunPosition: { value: new THREE.Vector2() },
        globeRotation: { value: new THREE.Vector2() },
        nightMix: { value: 1 },
      },
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
    });

    this.globe = new Globe(element, { animateIn: true, rendererConfig: { antialias: true, alpha: false, powerPreference: 'high-performance' } })
      .backgroundColor('#04060c')
      .globeMaterial(this.material)
      .showAtmosphere(true)
      .atmosphereColor('#4f7dff')
      .atmosphereAltitude(0.2)
      .onZoom(({ lng, lat }) => this.material.uniforms.globeRotation.value.set(lng, lat))
      .pointOfView({ lat: -12, lng: -48, altitude: this.homeAltitude() });

    this.globe.renderer().setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    this.addStars();

    const texture = dotTexture();
    const pointsOf = (color: string, size: number, opacity: number) =>
      new THREE.Points(
        new THREE.BufferGeometry(),
        new THREE.PointsMaterial({ color, size, map: texture, transparent: true, opacity, depthWrite: false, sizeAttenuation: true }),
      );
    this.flightsPoints = pointsOf('#ffd76a', 2.4, 0.9);
    this.satPoints = pointsOf('#7dffb2', 3.2, 1);
    this.starlinkPoints = pointsOf('#cdd6ff', 1.7, 0.6);
    for (const points of [this.flightsPoints, this.satPoints, this.starlinkPoints]) points.frustumCulled = false;
    this.globe.scene().add(this.flightsPoints, this.satPoints, this.starlinkPoints);

    this.configureLayers();
    this.updateSun();

    const controls = this.globe.controls();
    controls.autoRotate = true;
    controls.autoRotateSpeed = 0.32;
    controls.enableDamping = true;
    controls.minDistance = 130;
    controls.maxDistance = 900;
    // Enquanto arrasta, o globo não procura o que está sob o mouse (dicas e cliques): é o que mais pesava no arraste.
    controls.addEventListener('start', () => {
      this.pauseRotation();
      this.globe.enablePointerInteraction(false);
    });
    controls.addEventListener('end', () => this.globe.enablePointerInteraction(true));

    this.timers.push(window.setInterval(() => this.updateSun(), 60_000));
    this.timers.push(window.setInterval(() => this.tick(), 250));

    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(element);
    this.resize();
  }

  // Em telas estreitas o globo fica mais perto, para ocupar a largura.
  private homeAltitude() {
    return this.element.clientWidth < 700 ? 1.75 : 2.35;
  }

  private addStars() {
    const count = 2200;
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const r = 1600 + Math.random() * 900;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      positions.set([r * Math.sin(phi) * Math.cos(theta), r * Math.cos(phi), r * Math.sin(phi) * Math.sin(theta)], i * 3);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const stars = new THREE.Points(geometry, new THREE.PointsMaterial({ color: '#9fb0ff', size: 2.2, sizeAttenuation: false, transparent: true, opacity: 0.55 }));
    this.globe.scene().add(stars);
  }

  private configureLayers() {
    this.globe
      .pointLat('lat')
      .pointLng('lng')
      .pointAltitude((d: any) => (d.type === 'quake' ? 0.006 + d.item.mag * 0.006 : 0.008))
      .pointRadius((d: any) => (d.type === 'quake' ? 0.16 + d.item.mag * 0.08 : d.type === 'attack' ? 0.22 + Math.min(0.5, Math.log10(d.item.reports + 1) * 0.06) : 0.34))
      .pointColor((d: any) => (d.type === 'quake' ? '#ff8a3d' : d.type === 'attack' ? '#ff3b5c' : EVENT_COLORS[d.item.kind] || '#c9b6ff'))
      .pointsTransitionDuration(0)
      .pointLabel((d: any) => this.pointTip(d))
      .onPointClick((d: any) => this.flyTo(d.lat, d.lng, 1.3))
      .ringLat('lat')
      .ringLng('lng')
      .ringColor((d: any) => (t: number) => `${d.color}${Math.round((1 - t) * 255).toString(16).padStart(2, '0')}`)
      .ringMaxRadius((d: any) => d.radius)
      .ringPropagationSpeed((d: any) => d.speed)
      .ringRepeatPeriod((d: any) => d.period)
      .polygonCapColor(() => 'rgba(255,79,216,0.28)')
      .polygonSideColor(() => 'rgba(255,79,216,0.08)')
      .polygonStrokeColor(() => '#ff4fd8')
      .polygonAltitude(0.006)
      .polygonsTransitionDuration(0)
      .polygonLabel((f: any) => {
        const outage = this.layers.has('outages') ? this.outages.find((o) => o.iso === f.properties.iso) : undefined;
        if (outage) return tip(`Queda de internet · ${f.properties.name}`, [`Intensidade ${outage.score.toLocaleString('pt-BR')}`, 'Últimas 24 h · fonte IODA'], '#ff4fd8');
        const affected = this.services.filter((s) => s.iso === f.properties.iso && !['none', 'unknown'].includes(s.indicator));
        return tip(`Serviços com problema · ${f.properties.name}`, affected.map((s) => `${s.name}: ${s.label}`), '#ffb547');
      })
      .pathPoints('points')
      .pathPointLat((p: any) => p[0])
      .pathPointLng((p: any) => p[1])
      .pathColor(() => ['rgba(110,193,255,0.15)', 'rgba(110,193,255,0.95)'])
      .pathStroke(1.6)
      .pathDashLength(0.25)
      .pathDashGap(0.04)
      .pathDashAnimateTime(6000)
      .pathTransitionDuration(0)
      .arcStartLat('fromLat')
      .arcStartLng('fromLng')
      .arcEndLat('toLat')
      .arcEndLng('toLng')
      .arcColor((d: any) => [`${d.color}22`, d.color])
      .arcStroke((d: any) => (d.current ? 1.1 : 0.45))
      .arcAltitudeAutoScale(0.45)
      .arcDashLength(0.45)
      .arcDashGap(0.25)
      .arcDashAnimateTime((d: any) => (d.current ? 1400 : 3200))
      .arcsTransitionDuration(0)
      .htmlLat('lat')
      .htmlLng('lng')
      .htmlAltitude((d: any) => d.alt)
      .htmlElement((d: any) => {
        if (d.kind === 'service') return this.serviceElement(d);
        const el = document.createElement('div');
        el.className = `globe-marker ${d.kind}`;
        el.innerHTML = `<span class="dot"></span><span class="label">${escape(d.label)}</span>`;
        return el;
      })
      .htmlTransitionDuration(0);
  }

  private serviceElement(d: any) {
    const el = document.createElement('a');
    el.className = 'globe-logo';
    el.href = d.service.page;
    el.target = '_blank';
    el.rel = 'noreferrer';
    const img = document.createElement('img');
    img.src = `/api/world/logo/${d.service.id}`;
    img.alt = '';
    img.loading = 'lazy';
    const label = document.createElement('span');
    el.append(img, label);
    d.el = el;
    this.paintService(d);
    return el;
  }

  private paintService(d: any) {
    const s: ServiceStatus = d.service;
    const el: HTMLElement | undefined = d.el;
    if (!el) return;
    el.style.setProperty('--ring', SERVICE_COLORS[s.indicator] || '#8d96b8');
    el.classList.toggle('problem', !['none', 'unknown'].includes(s.indicator));
    (el.querySelector('span') as HTMLElement).textContent = !['none', 'unknown'].includes(s.indicator) ? `${s.name} · ${s.label}` : s.name;
    el.title = `${s.name}: ${s.label}${s.incidents[0] ? ` — ${s.incidents[0].name}` : ''}. Clique para abrir a página de status.`;
    el.setAttribute('aria-label', el.title);
  }

  private pointTip(d: PointItem) {
    if (d.type === 'quake') {
      const q = d.item;
      return tip(`Terremoto M${q.mag.toFixed(1)}`, [placePt(q.place), `${q.depth} km de profundidade · ${ago(q.time)}`, ...(q.tsunami ? ['Alerta de tsunami'] : [])], '#ff8a3d');
    }
    if (d.type === 'attack') {
      const a = d.item;
      return tip(`Origem de ataques · ${a.city}`, [countryName(a.iso), `${a.sources} endereço(s) atacando`, `${a.reports.toLocaleString('pt-BR')} registros nos sensores`], '#ff3b5c');
    }
    const e = d.item;
    return tip(`${e.label}`, [e.title, ...(e.magnitude ? [e.magnitude] : []), `Atualizado ${ago(e.date)}`], EVENT_COLORS[e.kind] || '#c9b6ff');
  }

  private pauseRotation() {
    this.globe.controls().autoRotate = false;
    this.handlers.onInteract?.();
    window.clearTimeout(this.idleTimer);
    this.idleTimer = window.setTimeout(() => {
      if (!this.target) this.globe.controls().autoRotate = true;
    }, 45_000);
  }

  private resize() {
    this.globe.width(this.element.clientWidth).height(this.element.clientHeight);
  }

  private updateSun() {
    const sun = subsolarPoint();
    this.material.uniforms.sunPosition.value.set(sun.lng, sun.lat);
  }

  setLayers(next: Set<LayerId>) {
    this.layers = new Set(next);
    this.material.uniforms.nightMix.value = this.layers.has('daynight') ? 1 : 0;
    for (const [id, spec] of Object.entries(OVERLAYS) as [LayerId, NonNullable<(typeof OVERLAYS)[LayerId]>][]) {
      const on = this.layers.has(id);
      let mesh = this.overlays.get(id);
      if (on && !mesh) {
        const radius = this.globe.getGlobeRadius() * spec.lift;
        const texture = new THREE.TextureLoader().setCrossOrigin('anonymous').load(spec.url());
        texture.colorSpace = THREE.SRGBColorSpace;
        texture.anisotropy = 4;
        mesh = new THREE.Mesh(
          new THREE.SphereGeometry(radius, 96, 64),
          new THREE.MeshBasicMaterial({ map: texture, transparent: true, opacity: spec.opacity, depthWrite: false }),
        );
        mesh.rotation.y = -Math.PI / 2;
        this.overlays.set(id, mesh);
        this.globe.scene().add(mesh);
      }
      if (mesh) mesh.visible = on;
    }
    this.flightsPoints.visible = this.layers.has('flights');
    this.satPoints.visible = this.starlinkPoints.visible = this.layers.has('satellites');
    this.refresh();
  }

  setFlights(items: Flight[], at: number) {
    this.flights = items;
    this.flightsAt = at;
    this.flightsPoints.geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(items.length * 3), 3));
    this.flightCursor = 0;
    for (let i = 0; i < GlobeController.SLICES; i++) this.tick();
  }

  setSatellites(items: Satellite[]) {
    let starlinkSlot = 0;
    let otherSlot = 0;
    this.sats = items.flatMap((s) => {
      try {
        const starlink = s.group === 'Starlink';
        return [{ rec: twoline2satrec(s.l1, s.l2), name: s.name, group: s.group, starlink, slot: starlink ? starlinkSlot++ : otherSlot++ }];
      } catch {
        return [];
      }
    });
    const starlink = starlinkSlot;
    this.starlinkPoints.geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(starlink * 3), 3));
    this.satPoints.geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array((this.sats.length - starlink) * 3), 3));
    this.satCursor = 0;
    for (let i = 0; i < GlobeController.SLICES; i++) this.tick();
  }

  satelliteCount() {
    return this.sats.length;
  }

  issPosition() {
    return this.iss;
  }

  setWorld(data: { quakes?: Quake[]; events?: NaturalEvent[]; attacks?: AttackPlace[]; outages?: Outage[]; countries?: CountryFeature[]; scans?: RecentScan[] }) {
    if (data.quakes) this.quakes = data.quakes;
    if (data.events) this.events = data.events;
    if (data.attacks) this.attacks = data.attacks;
    if (data.outages) this.outages = data.outages;
    if (data.countries) this.countries = data.countries;
    if (data.scans) this.scans = data.scans;
    this.refresh();
  }

  setServices(items: ServiceStatus[]) {
    this.services = items;
    const byPlace = new Map<string, number>();
    for (const s of items) {
      const key = `${s.lat},${s.lng}`;
      const k = byPlace.get(key) ?? 0;
      byPlace.set(key, k + 1);
      // Várias empresas na mesma cidade: espiral ao redor da sede, para os logos não se sobreporem.
      const angle = k * 2.399963;
      const radius = k === 0 ? 0 : 1.9 * Math.sqrt(k);
      const marker = this.serviceMarkers.get(s.id) ?? { kind: 'service', alt: 0.012 };
      Object.assign(marker, { service: s, lat: s.lat + radius * Math.sin(angle), lng: s.lng + (radius * Math.cos(angle)) / Math.max(0.3, Math.cos((s.lat * Math.PI) / 180)) });
      this.serviceMarkers.set(s.id, marker);
      this.paintService(marker);
    }
    this.refresh();
  }

  setTarget(target: { host: string; place: ServerPlace; from?: string | null } | null) {
    this.target = target;
    if (target && Number.isFinite(target.place.lat)) {
      this.globe.controls().autoRotate = false;
      this.flyTo(target.place.lat!, target.place.lng!, 1.45);
    }
    this.refresh();
  }

  flyTo(lat: number, lng: number, altitude = 1.6) {
    this.globe.controls().autoRotate = false;
    this.globe.pointOfView({ lat, lng, altitude }, 1600);
  }

  resetView() {
    this.globe.pointOfView({ lat: -12, lng: -48, altitude: this.homeAltitude() }, 1400);
    this.globe.controls().autoRotate = true;
  }

  private centroid(iso?: string | null) {
    const f = iso ? this.countries.find((c) => c.properties.iso === iso) : undefined;
    return f ? { lat: f.properties.lat, lng: f.properties.lng } : null;
  }

  private refresh() {
    const L = this.layers;
    const points: PointItem[] = [
      ...(L.has('quakes') ? this.quakes.map((item) => ({ type: 'quake' as const, lat: item.lat, lng: item.lng, item })) : []),
      ...(L.has('events') ? this.events.map((item) => ({ type: 'event' as const, lat: item.lat, lng: item.lng, item })) : []),
      ...(L.has('attacks') ? this.attacks.map((item) => ({ type: 'attack' as const, lat: item.lat, lng: item.lng, item })) : []),
    ];
    this.globe.pointsData(points);

    const now = Date.now();
    const rings: any[] = [];
    if (L.has('quakes')) {
      for (const q of this.quakes.filter((q) => now - q.time < 6 * 3600_000 || q.mag >= 5.5)) {
        rings.push({ lat: q.lat, lng: q.lng, color: '#ff8a3d', radius: 1.5 + q.mag * 0.9, speed: 2.4, period: 1800 + Math.random() * 1200 });
      }
    }
    if (L.has('attacks')) {
      for (const a of this.attacks.slice(0, 12)) rings.push({ lat: a.lat, lng: a.lng, color: '#ff3b5c', radius: 3.2, speed: 3, period: 1400 + Math.random() * 900 });
    }
    if (this.target?.place.lat !== undefined) {
      const color = '#38e1ff';
      rings.push({ lat: this.target.place.lat, lng: this.target.place.lng, color, radius: 6, speed: 4, period: 900 });
    }
    this.globe.ringsData(rings);

    // Países pintados: queda de internet (magenta) e sede de serviço com problema (cor da gravidade).
    const outageIso = new Set(L.has('outages') ? this.outages.map((o) => o.iso) : []);
    const rank = { minor: 1, maintenance: 1, major: 2, critical: 3 } as Record<string, number>;
    const serviceIso = new Map<string, string>();
    if (L.has('services')) {
      for (const s of this.services) {
        if (!s.iso || !rank[s.indicator]) continue;
        const current = serviceIso.get(s.iso);
        if (!current || rank[s.indicator] > rank[current]) serviceIso.set(s.iso, s.indicator);
      }
    }
    this.globe
      .polygonCapColor((f: any) => (outageIso.has(f.properties.iso) ? 'rgba(255,79,216,0.28)' : `${SERVICE_COLORS[serviceIso.get(f.properties.iso) || 'minor']}33`))
      .polygonStrokeColor((f: any) => (outageIso.has(f.properties.iso) ? '#ff4fd8' : SERVICE_COLORS[serviceIso.get(f.properties.iso) || 'minor']))
      .polygonSideColor(() => 'rgba(0,0,0,0)')
      .polygonsData(this.countries.filter((c) => outageIso.has(c.properties.iso) || serviceIso.has(c.properties.iso)));

    this.globe.pathsData(L.has('events') ? this.events.filter((e) => e.track).map((e) => ({ points: e.track })) : []);

    const arcs: any[] = [];
    if (L.has('scans')) {
      for (const s of this.scans) {
        const from = this.centroid(s.from);
        if (from) arcs.push({ fromLat: from.lat, fromLng: from.lng, toLat: s.lat, toLng: s.lng, color: GRADE_COLORS[s.grade] || '#8fa2ff' });
      }
    }
    if (this.target?.place.lat !== undefined) {
      const from = this.centroid(this.target.from) || { lat: -14.2, lng: -51.9 };
      arcs.push({ fromLat: from.lat, fromLng: from.lng, toLat: this.target.place.lat, toLng: this.target.place.lng, color: '#38e1ff', current: true });
    }
    this.globe.arcsData(arcs);

    this.refreshMarkers();
  }

  private issMarker = { lat: 0, lng: 0, alt: 0, kind: 'iss', label: 'ISS · Estação Espacial' };
  private targetMarker = { lat: 0, lng: 0, alt: 0.02, kind: 'target', label: '' };

  // Os marcadores são objetos fixos (só a posição muda), para o globo mover o elemento em vez de recriá-lo.
  private refreshMarkers() {
    const markers: any[] = [];
    if (this.layers.has('satellites') && this.iss) {
      Object.assign(this.issMarker, this.iss);
      markers.push(this.issMarker);
    }
    if (this.target?.place.lat !== undefined) {
      Object.assign(this.targetMarker, { lat: this.target.place.lat, lng: this.target.place.lng, label: this.target.host });
      markers.push(this.targetMarker);
    }
    if (this.layers.has('services')) markers.push(...this.serviceMarkers.values());
    this.globe.htmlElementsData(markers);
  }

  // Reposicionar ~7 mil aviões e ~1,8 mil satélites de uma vez travava a tela por ~60 ms a cada segundo. Agora o trabalho é
  // dividido em fatias: a cada 250 ms uma fatia de 1/8 de cada camada (todos se movem a cada 2 s, cada fatia cabe num quadro).
  // Com a aba escondida nada é calculado.
  private flightCursor = 0;
  private satCursor = 0;
  private static readonly SLICES = 8;

  private tick() {
    if (document.hidden) return;
    const slices = GlobeController.SLICES;
    if (this.layers.has('flights') && this.flights.length) {
      const attr = this.flightsPoints.geometry.getAttribute('position') as THREE.BufferAttribute;
      const arr = attr.array as Float32Array;
      const elapsed = Math.min(20 * 60, Math.max(0, (Date.now() - this.flightsAt) / 1000));
      const step = Math.ceil(this.flights.length / slices);
      const end = Math.min(this.flights.length, this.flightCursor + step);
      for (let i = this.flightCursor; i < end; i++) {
        const [lat, lng, altKm, speed, heading] = this.flights[i];
        const [la, lo] = speed > 0 ? advance(lat, lng, heading, speed * elapsed) : [lat, lng];
        const c = this.globe.getCoords(la, lo, 0.006 + (altKm / 6371) * 1.6);
        arr[i * 3] = c.x;
        arr[i * 3 + 1] = c.y;
        arr[i * 3 + 2] = c.z;
      }
      this.flightCursor = end >= this.flights.length ? 0 : end;
      attr.needsUpdate = true;
    }
    if (this.layers.has('satellites') && this.sats.length) {
      const date = new Date();
      const gmst = gstime(date);
      const starAttr = this.starlinkPoints.geometry.getAttribute('position') as THREE.BufferAttribute;
      const satAttr = this.satPoints.geometry.getAttribute('position') as THREE.BufferAttribute;
      const step = Math.ceil(this.sats.length / slices);
      const end = Math.min(this.sats.length, this.satCursor + step);
      for (let i = this.satCursor; i < end; i++) {
        const s = this.sats[i];
        const pv = propagate(s.rec, date);
        const position = pv && typeof pv.position === 'object' ? pv.position : null;
        let x = 0, y = 0, z = 0;
        if (position) {
          const geo = eciToGeodetic(position, gmst);
          const lat = degreesLat(geo.latitude);
          const lng = degreesLong(geo.longitude);
          const alt = satelliteAltitude(geo.height);
          const c = this.globe.getCoords(lat, lng, alt);
          x = c.x; y = c.y; z = c.z;
          if (s.name.startsWith('ISS')) {
            this.iss = { lat, lng, alt };
            this.refreshMarkers();
          }
        }
        const arr = (s.starlink ? starAttr.array : satAttr.array) as Float32Array;
        arr[s.slot * 3] = x;
        arr[s.slot * 3 + 1] = y;
        arr[s.slot * 3 + 2] = z;
      }
      this.satCursor = end >= this.sats.length ? 0 : end;
      starAttr.needsUpdate = true;
      satAttr.needsUpdate = true;
    }
  }

  destroy() {
    this.timers.forEach((t) => window.clearInterval(t));
    window.clearTimeout(this.idleTimer);
    this.resizeObserver.disconnect();
    this.globe._destructor();
  }
}
