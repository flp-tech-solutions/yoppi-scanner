import type { LayerId } from '../globe/controller';

export interface LayerInfo {
  id: LayerId;
  label: string;
  color: string;
  group: 'Planeta' | 'Movimento' | 'Eventos' | 'Internet';
  source: string;
  hint: string;
}

export const LAYERS: LayerInfo[] = [
  { id: 'daynight', label: 'Dia e noite', color: '#ffd36b', group: 'Planeta', source: 'Cálculo solar', hint: 'Onde é dia e onde é noite agora, com as luzes das cidades.' },
  { id: 'rain', label: 'Chuva', color: '#39d98a', group: 'Planeta', source: 'NASA IMERG (a cada 30 min)', hint: 'Chuva medida por satélite no planeta inteiro.' },
  { id: 'sst', label: 'El Niño (mar)', color: '#ff5a5f', group: 'Planeta', source: 'NASA GHRSST (diário)', hint: 'Anomalia da temperatura do mar: vermelho é mais quente que o normal.' },
  { id: 'fires', label: 'Focos de calor', color: '#ff7a3c', group: 'Planeta', source: 'NASA VIIRS (diário)', hint: 'Incêndios e focos de calor detectados por satélite.' },
  { id: 'flights', label: 'Aviões', color: '#ffd76a', group: 'Movimento', source: 'OpenSky Network', hint: 'Aviões em voo, projetados pela velocidade e rumo informados.' },
  { id: 'satellites', label: 'Satélites', color: '#7dffb2', group: 'Movimento', source: 'CelesTrak', hint: 'Estação Espacial, GPS, meteorológicos e Starlink em órbita (altitudes fora de escala).' },
  { id: 'quakes', label: 'Terremotos', color: '#ff8a3d', group: 'Eventos', source: 'USGS', hint: 'Terremotos de magnitude 2,5 ou mais nas últimas 24 horas.' },
  { id: 'events', label: 'Eventos naturais', color: '#6ec1ff', group: 'Eventos', source: 'NASA EONET', hint: 'Incêndios, tempestades, vulcões e enchentes em andamento.' },
  { id: 'services', label: 'Serviços online', color: '#ffb547', group: 'Internet', source: 'Páginas de status oficiais', hint: 'Logo de cada serviço na sede da empresa: verde funcionando, amarelo instável, laranja com falha, vermelho fora do ar.' },
  { id: 'outages', label: 'Quedas de internet', color: '#ff4fd8', group: 'Internet', source: 'IODA', hint: 'Países com queda de conectividade nas últimas 24 horas.' },
  { id: 'attacks', label: 'Ciberataques', color: '#ff3b5c', group: 'Internet', source: 'SANS ISC DShield', hint: 'De onde partem os ataques registrados pelos sensores do mundo todo.' },
  { id: 'scans', label: 'Análises', color: '#38e1ff', group: 'Internet', source: 'Yoppi Scanner', hint: 'Sites analisados por aqui: do país de quem pesquisou até onde o site está.' },
];

export const DEFAULT_LAYERS: LayerId[] = ['daynight', 'rain', 'flights', 'satellites', 'quakes', 'events', 'services', 'outages', 'attacks', 'scans'];
