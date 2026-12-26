// Quantas pessoas estao com o Scanner aberto agora. Cada aba mantem uma conexao SSE leve; o servidor so conta as
// conexoes abertas e avisa todos quando o numero muda. Nada e gravado: nem IP, nem cookie, nem historico. O IP so e
// usado em memoria, enquanto a conexao existe, para limitar quantas abas uma mesma origem soma ao contador.
const MAX_PER_IP = 3;
// Conexoes abertas aceitas por origem: folga para escritorios e operadoras moveis atras de um IP so, sem deixar uma
// origem ocupar todas as vagas.
const MAX_CONNECTIONS_PER_IP = 50;
const MAX_TOTAL = 5000;
// Atras de proxy (Cloudflare) o servidor so percebe a aba fechada quando escreve na conexao: 10 s deixa o numero
// quase instantaneo, a poucos bytes por visitante.
const HEARTBEAT_MS = 10000;

const clients = new Set();
const perIp = new Map();
let lastSent = -1;
let pending = null;

const counted = () => [...perIp.values()].reduce((sum, n) => sum + Math.min(n, MAX_PER_IP), 0);

export const viewersNow = () => counted();

function broadcast() {
  pending = null;
  const now = counted();
  if (now === lastSent) return;
  lastSent = now;
  const message = `event: presence\ndata: ${JSON.stringify({ now })}\n\n`;
  for (const res of clients) res.write(message);
}

// Junta varias entradas e saidas em uma so mensagem (abrir muitas abas de uma vez nao vira uma enxurrada).
const schedule = () => {
  pending ??= setTimeout(broadcast, 1000);
};

export function presenceHandler(req, res) {
  if (clients.size >= MAX_TOTAL) return res.status(503).end();
  const ip = req.ip || 'desconhecido';
  if ((perIp.get(ip) || 0) >= MAX_CONNECTIONS_PER_IP) return res.status(429).end();
  res.set({
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-store',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  res.flushHeaders();
  clients.add(res);
  perIp.set(ip, (perIp.get(ip) || 0) + 1);
  res.write(`event: presence\ndata: ${JSON.stringify({ now: counted() })}\n\n`);
  schedule();

  const heartbeat = setInterval(() => res.write(': ok\n\n'), HEARTBEAT_MS);
  req.on('close', () => {
    clearInterval(heartbeat);
    clients.delete(res);
    const left = (perIp.get(ip) || 1) - 1;
    if (left > 0) perIp.set(ip, left);
    else perIp.delete(ip);
    schedule();
  });
}
