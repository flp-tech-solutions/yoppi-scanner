import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { contentSecurityPolicy, inlineScriptHashes, securityHeaders } from './security-headers.js';

const html = '<script type="application/ld+json">{"a":1}</script><script type="module" src="/a.js"></script><script>go()</script>';
const hash = `'sha256-${crypto.createHash('sha256').update('go()').digest('base64')}'`;

test('a CSP libera pelo hash só o script embutido do index.html', () => {
  assert.deepEqual(inlineScriptHashes(html), [hash]);
  assert.deepEqual(inlineScriptHashes('<script>a\r\nb</script>'), inlineScriptHashes('<script>a\nb</script>'));
  const script = contentSecurityPolicy(html).split('; ').find((part) => part.startsWith('script-src'));
  assert.ok(script.includes(hash));
  assert.ok(!script.includes('unsafe'));
});

test('HSTS só em HTTPS; os outros cabeçalhos em toda resposta', () => {
  const headersFor = (secure) => {
    const sent = {};
    securityHeaders(html)({ secure }, { set: (name, value) => Object.assign(sent, typeof name === 'string' ? { [name]: value } : name) }, () => {});
    return sent;
  };
  assert.equal(headersFor(true)['Strict-Transport-Security'], 'max-age=31536000');
  assert.equal(headersFor(false)['Strict-Transport-Security'], undefined);
  assert.equal(headersFor(false)['X-Content-Type-Options'], 'nosniff');
});
