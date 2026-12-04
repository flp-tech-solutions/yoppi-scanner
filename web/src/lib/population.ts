// Contadores do planeta como no Worldometer: estimativas contínuas a partir das projeções da ONU
// (World Population Prospects 2024, variante média). Não são contagens em tempo real e a tela diz isso.
const YEAR_SECONDS = 365.25 * 24 * 3600;
const BASE_TIME = Date.UTC(2025, 6, 1);
const BASE_POPULATION = 8_231_613_070;
const BIRTHS_PER_YEAR = 132_000_000;
const DEATHS_PER_YEAR = 62_900_000;

export const BIRTHS_PER_SECOND = BIRTHS_PER_YEAR / YEAR_SECONDS;
export const DEATHS_PER_SECOND = DEATHS_PER_YEAR / YEAR_SECONDS;

export function population(now = Date.now()) {
  const seconds = (now - BASE_TIME) / 1000;
  const todayStart = new Date(now);
  todayStart.setHours(0, 0, 0, 0);
  const today = (now - todayStart.getTime()) / 1000;
  const yearStart = new Date(new Date(now).getFullYear(), 0, 1).getTime();
  const year = (now - yearStart) / 1000;
  return {
    total: BASE_POPULATION + seconds * (BIRTHS_PER_SECOND - DEATHS_PER_SECOND),
    birthsToday: today * BIRTHS_PER_SECOND,
    deathsToday: today * DEATHS_PER_SECOND,
    growthToday: today * (BIRTHS_PER_SECOND - DEATHS_PER_SECOND),
    birthsYear: year * BIRTHS_PER_SECOND,
  };
}
