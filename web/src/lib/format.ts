const number = new Intl.NumberFormat('pt-BR');
const compact = new Intl.NumberFormat('pt-BR', { notation: 'compact', maximumFractionDigits: 1 });

export const fmt = (n: number) => number.format(Math.round(n));
export const fmtCompact = (n: number) => compact.format(n);

export function ago(at: number | string, now = Date.now()) {
  const t = typeof at === 'string' ? Date.parse(at) : at;
  const s = Math.max(0, Math.round((now - t) / 1000));
  if (s < 60) return 'agora';
  const m = Math.round(s / 60);
  if (m < 60) return `há ${m} min`;
  const h = Math.round(m / 60);
  if (h < 48) return `há ${h} h`;
  return `há ${Math.round(h / 24)} dias`;
}

const regionNames = typeof Intl.DisplayNames === 'function' ? new Intl.DisplayNames(['pt-BR'], { type: 'region' }) : null;
export function countryName(iso?: string | null) {
  if (!iso) return '';
  try {
    return regionNames?.of(iso.toUpperCase()) || iso;
  } catch {
    return iso;
  }
}

// Códigos de tempo da OMM usados pelo Open-Meteo.
export function weatherLabel(code: number) {
  if (code === 0) return 'Céu limpo';
  if (code <= 2) return 'Poucas nuvens';
  if (code === 3) return 'Nublado';
  if (code <= 48) return 'Neblina';
  if (code <= 57) return 'Garoa';
  if (code <= 67) return 'Chuva';
  if (code <= 77) return 'Neve';
  if (code <= 82) return 'Pancadas de chuva';
  if (code <= 86) return 'Pancadas de neve';
  return 'Tempestade';
}

// "148 km WSW of Tual, Indonesia" → "148 km a OSO de Tual, Indonesia"
const DIRS: Record<string, string> = { N: 'N', NNE: 'NNE', NE: 'NE', ENE: 'ENE', E: 'L', ESE: 'LSE', SE: 'SE', SSE: 'SSE', S: 'S', SSW: 'SSO', SW: 'SO', WSW: 'OSO', W: 'O', WNW: 'ONO', NW: 'NO', NNW: 'NNO' };
export function placePt(place: string) {
  return place
    .replace(/^(\d+) km ([NSEW]{1,3}) of /, (_, km, dir) => `${km} km a ${DIRS[dir] || dir} de `)
    .replace(/^near the coast of /i, 'perto da costa de ')
    .replace(/ region$/i, ' (região)');
}
