import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import tls from 'node:tls';
import { isPrivateAddress } from './target.js';
import { BlockedAddressError, guardLookup, installEgressGuard } from './egress-guard.js';

let internal;
let internalPort;

before(async () => {
  internal = http.createServer((req, res) => res.end('segredo interno'));
  await new Promise((resolve) => internal.listen(0, '127.0.0.1', resolve));
  internalPort = internal.address().port;
  installEgressGuard();
});

after(() => internal.close());

const fails = (promise) => assert.rejects(promise, (error) => {
  const text = `${error.message} ${error.cause?.message ?? ''} ${error.code ?? ''} ${error.cause?.code ?? ''}`;
  assert.match(text, /interno|EBLOCKEDADDR/);
  return true;
});

test('endereços internos em formas disfarçadas de IPv6', () => {
  for (const ip of ['::ffff:7f00:1', '::ffff:127.0.0.1', '::7f00:1', '64:ff9b::a00:1', '64:ff9b:1::1', '2002:7f00:1::1', '2001:db8::1', '100::1', 'fe80::1%eth0', 'abc']) {
    assert.equal(isPrivateAddress(ip), true, ip);
  }
  for (const ip of ['2606:4700::1111', '64:ff9b::808:808', '2002:808:808::1', '::ffff:8.8.8.8', '1.1.1.1']) {
    assert.equal(isPrivateAddress(ip), false, ip);
  }
});

test('fetch para loopback por IP e por nome é bloqueado', async () => {
  await fails(fetch(`http://127.0.0.1:${internalPort}/`));
  await fails(fetch(`http://localhost:${internalPort}/`));
  await fails(fetch(`http://[::ffff:7f00:1]:${internalPort}/`));
});

test('http, https e tls diretos também são bloqueados', async () => {
  await fails(new Promise((resolve, reject) => http.get(`http://127.0.0.1:${internalPort}/`, resolve).on('error', reject)));
  await fails(new Promise((resolve, reject) => https.get('https://169.254.169.254/', resolve).on('error', reject)));
  await fails(new Promise((resolve, reject) => tls.connect({ host: '10.0.0.1', port: 443 }, resolve).on('error', reject)));
  await fails(new Promise((resolve, reject) => net.connect(internalPort, '127.0.0.1', resolve).on('error', reject)));
});

test('DNS rebinding: nome público que passa a apontar para IP interno é recusado na conexão', async () => {
  const rebinding = (hostname, options, callback) => callback(null, [{ address: '127.0.0.1', family: 4 }]);
  await fails(new Promise((resolve, reject) =>
    net.connect({ host: 'site-publico.example', port: internalPort, lookup: rebinding }, resolve).on('error', reject)));
  await new Promise((resolve) => guardLookup(rebinding)('x.example', {}, (error) => {
    assert.ok(error instanceof BlockedAddressError);
    resolve();
  }));
});

test('redirecionamento de site público para endereço interno é bloqueado no segundo salto', async () => {
  // O primeiro salto é simulado: o fetch recebe o Location interno, como faria depois de um 302 de um site público.
  await fails(fetch(new URL(`http://127.0.0.1:${internalPort}/latest/meta-data/`), { redirect: 'follow' }));
});
