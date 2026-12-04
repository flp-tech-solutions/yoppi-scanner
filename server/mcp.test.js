import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

test('servidor MCP responde initialize, tools/list e método desconhecido', async () => {
  const bin = fileURLToPath(new URL('../bin/yoppi-scanner-mcp.js', import.meta.url));
  const child = spawn(process.execPath, [bin], { stdio: ['pipe', 'pipe', 'ignore'] });
  let out = '';
  child.stdout.on('data', (d) => (out += d));
  const done = new Promise((resolve) => child.on('close', resolve));
  child.stdin.end([
    { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '1' } } },
    { jsonrpc: '2.0', method: 'notifications/initialized' },
    { jsonrpc: '2.0', id: 2, method: 'tools/list' },
    { jsonrpc: '2.0', id: 3, method: 'nao/existe' },
  ].map((m) => JSON.stringify(m)).join('\n') + '\n');
  await done;
  const replies = Object.fromEntries(out.trim().split('\n').map((l) => JSON.parse(l)).map((m) => [m.id, m]));
  assert.equal(replies[1].result.serverInfo.name, 'yoppi-scanner');
  assert.deepEqual(replies[2].result.tools.map((t) => t.name), ['analisar_site', 'mundo_agora']);
  assert.equal(replies[3].error.code, -32601);
  assert.equal(Object.keys(replies).length, 3);
});
