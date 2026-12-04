import { test } from 'node:test';
import assert from 'node:assert/strict';
import { detectFirewall, detectTechnologies } from './checks/signatures.js';
import { CHECKS } from './checks/index.js';
import { rules } from './rules.js';

const page = (headers, body = '', setCookies = []) => ({ url: 'https://exemplo.com.br/', headers: new Headers(headers), body, setCookies });

test('tecnologias por cabeçalho, cookie e HTML, com versão quando o site anuncia', () => {
  const found = detectTechnologies(page(
    { server: 'nginx/1.24.0', 'x-powered-by': 'PHP/8.2.1', 'cf-ray': 'abc' },
    '<meta name="generator" content="WordPress 6.5.2"><script src="/wp-includes/js/jquery/jquery.min.js"></script><script src="https://flow.yoppi.com.br/widget.js"></script><a href="https://wa.me/5511999999999">',
    ['PHPSESSID=1; path=/'],
  ));
  const byName = Object.fromEntries(found.map((t) => [t.name, t]));
  assert.equal(byName.Nginx.version, '1.24.0');
  assert.equal(byName.PHP.version, '8.2.1');
  assert.equal(byName.WordPress.version, '6.5.2');
  for (const name of ['Cloudflare', 'jQuery', 'Yoppi Flow', 'Botão do WhatsApp']) assert.ok(byName[name], name);
  assert.equal(detectTechnologies(page({}, '<p>olá</p>')).length, 0);
});

test('firewall por cabeçalho e cookie', () => {
  assert.equal(detectFirewall(page({ 'cf-ray': 'x' })), 'Cloudflare');
  assert.equal(detectFirewall(page({}, '', ['incap_ses_123=abc'])), 'Imperva Incapsula');
  assert.equal(detectFirewall(page({ server: 'Apache' })), null);
});

test('conteúdo misto, formulário inseguro e scripts sem SRI', async () => {
  const html = `<html><body>
    <img src="http://exemplo.com.br/logo.png"><script src="http://cdn.velho.com/a.js"></script>
    <script src="https://cdn.terceiro.com/b.js"></script><script src="https://cdn.terceiro.com/c.js" integrity="sha384-x"></script>
    <script src="/local.js"></script><form action="http://exemplo.com.br/login"></form></body></html>`;
  const check = CHECKS.find((c) => c.id === 'page-content');
  const data = await check.run({ page: async () => ({ ...page({ 'content-type': 'text/html' }, html), url: 'https://exemplo.com.br/' }) });
  assert.equal(data.mixedCount, 2);
  assert.equal(data.insecureForms, 1);
  assert.equal(data.externalWithoutSri, 2);
  const severities = rules['page-content'](data).map((f) => f.severity);
  assert.deepEqual(severities, ['issue', 'critical', 'info']);
});

test('pós-quântico: confirmado é ok, não negociado é só dica (sem perder nota)', () => {
  assert.equal(rules['post-quantum']({ result: 'confirmed' })[0].severity, 'pass');
  assert.equal(rules['post-quantum']({ result: 'not-negotiated' })[0].severity, 'info');
  assert.deepEqual(rules['post-quantum']({ result: 'inconclusive' }), []);
});

test('versão exposta, IPv6, CAA, e-mail e cookies', () => {
  assert.equal(rules.headers({ server: 'Apache/2.4.41 (Ubuntu)' })[0].severity, 'warning');
  assert.deepEqual(rules.headers({ server: 'cloudflare' }), []);
  assert.equal(rules.dns({ aaaa: ['2606:4700::1'] })[0].severity, 'pass');
  assert.equal(rules.caa({ count: 0, issuers: [] })[0].severity, 'info');
  const mail = rules['mail-config']({ mx: ['mx.exemplo.com'], spf: 'v=spf1 include:_spf.google.com ~all', dmarc: 'v=DMARC1; p=none', mtaSts: false, tlsRpt: true });
  assert.deepEqual(mail.map((f) => f.severity), ['pass', 'warning', 'info']);
  const cookies = rules.cookies({ cookies: [{ name: 'sessao', secure: false, httpOnly: true, sameSite: null }] });
  assert.deepEqual(cookies.map((f) => f.severity), ['issue', 'info']);
});

test('todas as verificações têm regra ou são só informativas', () => {
  const informative = new Set(['tech-stack', 'social-tags']);
  for (const check of CHECKS) assert.ok(rules[check.id] || informative.has(check.id), check.id);
  assert.equal(new Set(CHECKS.map((c) => c.id)).size, CHECKS.length);
});
