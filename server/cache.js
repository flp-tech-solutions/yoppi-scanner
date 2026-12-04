// Cache em memória para as fontes abertas: cada chave guarda o último valor bom e a hora em que foi obtido.
// Pedidos simultâneos dividem a mesma busca; se a fonte falhar, o último valor bom continua valendo (marcado como antigo).
const entries = new Map();

export async function cached(key, ttlMs, load) {
  const entry = entries.get(key);
  const now = Date.now();
  if (entry?.value !== undefined && now - entry.at < ttlMs) return entry.value;
  if (entry?.pending) return entry.pending;

  const pending = load()
    .then((value) => {
      entries.set(key, { value, at: Date.now() });
      return value;
    })
    .catch((error) => {
      entries.set(key, { ...entry, pending: undefined });
      if (entry?.value !== undefined) return { ...entry.value, stale: true };
      throw error;
    });
  entries.set(key, { ...entry, pending });
  return pending;
}

export async function fetchJson(url, { timeoutMs = 20000, ...options } = {}) {
  const response = await fetch(url, {
    ...options,
    headers: { 'User-Agent': 'YoppiScanner/3.0 (+https://scanner.yoppi.com.br)', ...options.headers },
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!response.ok) throw new Error(`${new URL(url).host} respondeu ${response.status}`);
  return response.json();
}

export async function fetchText(url, { timeoutMs = 20000 } = {}) {
  const response = await fetch(url, {
    headers: { 'User-Agent': 'YoppiScanner/3.0 (+https://scanner.yoppi.com.br)' },
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!response.ok) throw new Error(`${new URL(url).host} respondeu ${response.status}`);
  return response.text();
}
