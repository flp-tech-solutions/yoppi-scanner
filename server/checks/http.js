// Busca uma página seguindo os redirecionamentos um a um, para registrar o caminho completo. Cada salto passa pela
// trava de saída (server/egress-guard.js), então um redirecionamento para a rede interna é recusado na conexão.
export const USER_AGENT = 'Mozilla/5.0 (compatible; YoppiScanner/3; +https://scanner.yoppi.com.br)';
const MAX_BODY_BYTES = 2_000_000;

async function readText(response, limit) {
  if (!response.body) return '';
  const reader = response.body.getReader();
  const chunks = [];
  let size = 0;
  while (size < limit) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    size += value.length;
  }
  await reader.cancel().catch(() => {});
  return new TextDecoder('utf-8', { fatal: false }).decode(Buffer.concat(chunks).subarray(0, limit));
}

export async function fetchPage(url, { maxRedirects = 10, timeoutMs = 15000, bodyLimit = MAX_BODY_BYTES } = {}) {
  const signal = AbortSignal.timeout(timeoutMs);
  const chain = [url];
  let current = url;
  const started = performance.now();
  for (let hop = 0; hop <= maxRedirects; hop++) {
    const response = await fetch(current, {
      redirect: 'manual',
      signal,
      headers: { 'user-agent': USER_AGENT, accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.8' },
    });
    const location = response.headers.get('location');
    if (response.status >= 300 && response.status < 400 && location) {
      await response.body?.cancel().catch(() => {});
      const next = new URL(location, current);
      if (next.protocol !== 'http:' && next.protocol !== 'https:') break;
      current = next.href;
      chain.push(current);
      continue;
    }
    const ms = Math.round(performance.now() - started);
    const body = bodyLimit > 0 ? await readText(response, bodyLimit) : (await response.body?.cancel().catch(() => {}), '');
    return { url: current, chain, status: response.status, headers: response.headers, setCookies: response.headers.getSetCookie(), body, ms };
  }
  throw new Error('Redirecionamentos demais.');
}

export async function fetchJson(url, { timeoutMs = 10000, headers = {}, method = 'GET', body } = {}) {
  const response = await fetch(url, { method, body, signal: AbortSignal.timeout(timeoutMs), headers: { 'user-agent': USER_AGENT, accept: 'application/json', ...headers } });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json();
}
