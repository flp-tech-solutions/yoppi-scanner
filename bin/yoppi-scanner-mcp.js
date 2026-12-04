#!/usr/bin/env node
// Servidor MCP (Model Context Protocol) por stdio: assistentes como o Claude podem analisar a segurança de um site e
// perguntar o que está acontecendo no mundo agora. Mensagens JSON-RPC, uma por linha; logs só no stderr.
import readline from 'node:readline';
import { createRequire } from 'node:module';
import { installEgressGuard } from '../server/egress-guard.js';
import { siteForAi, worldTextForAi } from '../server/ai.js';

const { version } = createRequire(import.meta.url)('../package.json');
installEgressGuard();

const TOOLS = [
  {
    name: 'analisar_site',
    description: 'Analisa a segurança de um site público (certificado, TLS, troca de chaves pós-quântica, cabeçalhos, cookies, DNS, e-mail, reputação e firewall) e devolve a nota de A a F com o que melhorar. Só verificações passivas.',
    inputSchema: {
      type: 'object',
      properties: { dominio: { type: 'string', description: 'Domínio do site, por exemplo exemplo.com.br' } },
      required: ['dominio'],
    },
  },
  {
    name: 'mundo_agora',
    description: 'Resumo do que está acontecendo no mundo agora, com a fonte de cada dado: terremotos, eventos naturais, El Niño, serviços online com problema, quedas de internet, ciberataques, clima espacial, voos e satélites.',
    inputSchema: {
      type: 'object',
      properties: { tema: { type: 'string', description: 'Opcional: terremotos, eventos, clima, servicos, internet, ataques, espaco, voos ou populacao' } },
    },
  },
];

async function callTool(name, args = {}) {
  if (name === 'analisar_site') {
    if (!args.dominio) throw new Error('Informe o domínio.');
    return JSON.stringify(await siteForAi(String(args.dominio), null, 60000), null, 2);
  }
  if (name === 'mundo_agora') return worldTextForAi(args.tema);
  throw Object.assign(new Error(`Ferramenta desconhecida: ${name}`), { code: -32602 });
}

const send = (message) => process.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', ...message })}\n`);

async function handle(message) {
  const { id, method, params } = message;
  switch (method) {
    case 'initialize':
      return {
        protocolVersion: params?.protocolVersion || '2025-06-18',
        capabilities: { tools: {} },
        serverInfo: { name: 'yoppi-scanner', version },
      };
    case 'ping':
      return {};
    case 'tools/list':
      return { tools: TOOLS };
    case 'tools/call':
      try {
        return { content: [{ type: 'text', text: await callTool(params?.name, params?.arguments) }] };
      } catch (error) {
        if (error.code === -32602) throw error;
        return { content: [{ type: 'text', text: error.message }], isError: true };
      }
    default:
      if (id === undefined) return undefined;
      throw Object.assign(new Error(`Método não suportado: ${method}`), { code: -32601 });
  }
}

const pending = new Set();
const lines = readline.createInterface({ input: process.stdin });
lines.on('line', (line) => {
  const task = respond(line).finally(() => pending.delete(task));
  pending.add(task);
});
lines.on('close', async () => {
  await Promise.allSettled([...pending]);
  process.exit(0);
});

async function respond(line) {
  if (!line.trim()) return;
  let message;
  try {
    message = JSON.parse(line);
  } catch {
    return send({ id: null, error: { code: -32700, message: 'JSON inválido' } });
  }
  try {
    const result = await handle(message);
    if (message.id !== undefined && result !== undefined) send({ id: message.id, result });
  } catch (error) {
    if (message.id !== undefined) send({ id: message.id, error: { code: error.code || -32603, message: error.message } });
  }
}
console.error(`yoppi-scanner MCP ${version} pronto (stdio)`);
