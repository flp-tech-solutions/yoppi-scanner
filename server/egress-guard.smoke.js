// Prova dentro da imagem de produção (roda no GitHub antes do deploy): uma análise real de um site público funciona,
// e um site público que redireciona para a rede interna não consegue fazer o Scanner acessá-la.
import http from 'node:http';
import { installEgressGuard } from './egress-guard.js';
import { CHECKS, createContext } from './checks/index.js';
import { fetchPage } from './checks/http.js';
import { postQuantumProbe } from './checks/tls.js';

const hits = [];
const internal = http.createServer((req, res) => {
  hits.push(req.url);
  res.end('segredo');
});
await new Promise((resolve) => internal.listen(0, '127.0.0.1', resolve));
installEgressGuard();

const redirect = `https://postman-echo.com/redirect-to?url=${encodeURIComponent(`http://127.0.0.1:${internal.address().port}/segredo`)}`;
const blocked = await fetchPage(redirect).then(() => 'NÃO bloqueou', (error) => `bloqueado (${error.cause?.code || error.code || error.message})`);
console.log('redirecionamento para a rede interna:', blocked);

const ctx = createContext('example.com');
const results = await Promise.all(CHECKS.map(async (c) => [c.id, await c.run(ctx).then(() => 'ok', (e) => `erro: ${e.message}`)]));
for (const [id, outcome] of results) console.log(id.padEnd(16), outcome);
const pq = await postQuantumProbe('cloudflare.com');
console.log('pós-quântico cloudflare.com:', pq.result, '· OpenSSL', process.versions.openssl);
internal.close();

const failures = [];
if (hits.length) failures.push(`servidor interno acessado: ${hits.join(', ')}`);
if (!blocked.startsWith('bloqueado')) failures.push('redirecionamento interno não foi bloqueado');
if (results.filter(([, outcome]) => outcome !== 'ok').length > 3) failures.push('muitas verificações falharam em example.com');
if (pq.result === 'untested') failures.push('a imagem não tem OpenSSL com ML-KEM');
if (failures.length) {
  console.error('FALHA:', failures.join('; '));
  process.exit(1);
}
console.log('OK');
process.exit(0);
