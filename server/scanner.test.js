import test from 'node:test';
import assert from 'node:assert/strict';
import { isPrivateAddress, normalizeHost, TargetError } from './target.js';
import { rules, score } from './rules.js';
import { cached } from './cache.js';

test('aceita domínios públicos e normaliza o endereço', () => {
  assert.equal(normalizeHost('https://Yoppi.com.br/precos?x=1'), 'yoppi.com.br');
  assert.equal(normalizeHost('  gestao.yoppi.com.br  '), 'gestao.yoppi.com.br');
});

test('recusa endereço vazio, IP, rede interna e formato inválido com mensagem em português', () => {
  for (const input of ['', '10.0.0.1', '127.0.0.1', '[::1]', 'localhost', 'intranet.local', 'servidor', 'a..b.com', 'x'.repeat(260)]) {
    assert.throws(() => normalizeHost(input), (e) => e instanceof TargetError && /[a-zà-ú]/i.test(e.message), input);
  }
});

test('identifica endereços privados e reservados', () => {
  for (const ip of ['10.1.2.3', '172.16.0.1', '172.31.255.255', '192.168.1.1', '127.0.0.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '::1', 'fd00::1', 'fe80::1', '::ffff:10.0.0.1']) {
    assert.equal(isPrivateAddress(ip), true, ip);
  }
  for (const ip of ['8.8.8.8', '104.21.66.39', '172.32.0.1', '2606:4700::1']) {
    assert.equal(isPrivateAddress(ip), false, ip);
  }
});

test('certificado vencido é grave e válido é aprovado', () => {
  assert.equal(rules.ssl({ valid: true, validTo: new Date(Date.now() - 86400000).toISOString() }).some((f) => f.severity === 'critical'), true);
  assert.deepEqual(rules.ssl({ valid: true, validTo: new Date(Date.now() + 90 * 86400000).toISOString() }).map((f) => f.severity), ['pass']);
});

test('site que não obriga HTTPS é grave', () => {
  const out = rules.redirects({ httpAvailable: true, chain: ['http://exemplo.com', 'http://exemplo.com/inicio'] });
  assert.equal(out[0].severity, 'critical');
});

test('cabeçalhos ausentes viram problemas', () => {
  const out = rules['http-security']({ present: { 'content-security-policy': true } });
  assert.equal(out.filter((f) => f.severity === 'issue').length, 3);
});

test('nota parte de 100 e desconta por gravidade', () => {
  assert.deepEqual(score([{ severity: 'pass' }]), { value: 100, grade: 'A' });
  assert.deepEqual(score([{ severity: 'critical' }, { severity: 'issue' }]), { value: 67, grade: 'C' });
  assert.equal(score(Array(10).fill({ severity: 'critical' })).grade, 'F');
});

test('cache divide buscas simultâneas e devolve o último valor bom se a fonte falhar', async () => {
  let calls = 0;
  const load = async () => {
    calls++;
    return { n: calls };
  };
  const [a, b] = await Promise.all([cached('t1', 60000, load), cached('t1', 60000, load)]);
  assert.equal(calls, 1);
  assert.equal(a, b);
  await cached('t2', 0, async () => ({ ok: true }));
  const stale = await cached('t2', 0, async () => {
    throw new Error('fora do ar');
  });
  assert.deepEqual(stale, { ok: true, stale: true });
});
