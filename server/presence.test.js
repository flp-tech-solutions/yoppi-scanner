import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { presenceHandler, viewersNow } from './presence.js';

function connect(ip) {
  const req = Object.assign(new EventEmitter(), { ip });
  const res = { writes: [], set() { return this; }, status(code) { this.code = code; return this; }, end() {}, flushHeaders() {}, write(m) { this.writes.push(m); } };
  presenceHandler(req, res);
  return { close: () => req.emit('close'), res };
}

test('conta pessoas agora, no máximo 3 abas por IP, e diminui quando a aba fecha', () => {
  const a = [1, 2, 3, 4].map(() => connect('203.0.113.7'));
  assert.equal(viewersNow(), 3, 'quatro abas do mesmo IP contam 3');
  const b = connect('198.51.100.9');
  assert.equal(viewersNow(), 4);
  assert.match(b.res.writes[0], /^event: presence\ndata: \{"now":4\}/);
  a.forEach((c) => c.close());
  assert.equal(viewersNow(), 1);
  b.close();
  assert.equal(viewersNow(), 0);
});

test('uma origem não ocupa mais de 50 conexões, e as outras continuam entrando', () => {
  const open = Array.from({ length: 50 }, () => connect('203.0.113.8'));
  assert.equal(connect('203.0.113.8').res.code, 429);
  const other = connect('198.51.100.10');
  assert.equal(other.res.code, undefined);
  [...open, other].forEach((c) => c.close());
  assert.equal(viewersNow(), 0);
});
