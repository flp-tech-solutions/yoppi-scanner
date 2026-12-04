#!/usr/bin/env node
// Linha de comando: analisa um site e mostra a nota no terminal (ou em JSON para integração contínua).
// Uso: yoppi-scanner exemplo.com.br [--json] [--min-grade B]
import { installEgressGuard } from '../server/egress-guard.js';
import { scan, TOTAL_CHECKS } from '../server/scan.js';

const GRADES = ['A', 'B', 'C', 'D', 'E', 'F'];
const SEVERITY = {
  critical: ['GRAVE', '\x1b[31m'],
  issue: ['PROBLEMA', '\x1b[91m'],
  warning: ['ATENÇÃO', '\x1b[33m'],
  info: ['DICA', '\x1b[36m'],
  pass: ['OK', '\x1b[32m'],
};
const ORDER = ['critical', 'issue', 'warning', 'info', 'pass'];

const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const option = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const domain = args.find((a, i) => !a.startsWith('--') && args[i - 1] !== '--min-grade');

if (!domain || flag('--help') || flag('-h')) {
  console.log(`Yoppi Scanner: segurança de um site em ${TOTAL_CHECKS} verificações passivas.

Uso:  yoppi-scanner <domínio> [opções]

Opções:
  --json             resultado completo em JSON
  --min-grade <A-F>  termina com código 1 se a nota for pior (para integração contínua)
  --all              mostra também os itens aprovados

Códigos de saída: 0 ok · 1 nota abaixo do mínimo · 2 erro`);
  process.exit(domain ? 0 : 2);
}

const minGrade = option('--min-grade')?.toUpperCase();
if (minGrade && !GRADES.includes(minGrade)) {
  console.error('--min-grade aceita uma letra de A a F.');
  process.exit(2);
}

installEgressGuard();
const color = process.stdout.isTTY && !process.env.NO_COLOR;
const paint = (code, text) => (color ? `${code}${text}\x1b[0m` : text);

const state = { host: domain, checks: [], place: null, score: null };
try {
  await scan(domain, null, (event, data) => {
    if (event === 'start') state.host = data.host;
    if (event === 'location') state.place = data;
    if (event === 'check') {
      state.checks.push(data);
      if (!flag('--json') && process.stderr.isTTY) process.stderr.write(`\r  ${state.checks.length}/${TOTAL_CHECKS} verificações`);
    }
    if (event === 'done') state.score = data;
  });
} catch (error) {
  console.error(`Erro: ${error.message}`);
  process.exit(2);
}
if (process.stderr.isTTY && !flag('--json')) process.stderr.write('\r\x1b[K');

const below = minGrade && GRADES.indexOf(state.score.grade) > GRADES.indexOf(minGrade);

if (flag('--json')) {
  console.log(JSON.stringify({ host: state.host, grade: state.score.grade, score: state.score.value, server: state.place, checks: state.checks }, null, 2));
} else {
  const findings = state.checks.flatMap((c) => c.findings.map((f) => ({ ...f, category: c.category })));
  findings.sort((a, b) => ORDER.indexOf(a.severity) - ORDER.indexOf(b.severity));
  const where = state.place?.city ? ` · servidor em ${state.place.city}, ${state.place.country}${state.place.org ? ` (${state.place.org})` : ''}` : '';
  console.log(`\n  ${paint('\x1b[1m', state.host)}${where}`);
  console.log(`  Nota ${paint('\x1b[1m', state.score.grade)} · ${state.score.value} de 100\n`);
  for (const f of findings) {
    if (f.severity === 'pass' && !flag('--all')) continue;
    const [label, code] = SEVERITY[f.severity];
    console.log(`  ${paint(code, label.padEnd(9))} ${f.title}${f.detail ? `\n            ${paint('\x1b[2m', f.detail)}` : ''}`);
  }
  const passed = findings.filter((f) => f.severity === 'pass').length;
  if (!flag('--all')) console.log(`\n  ${passed} item(ns) aprovado(s) (use --all para ver)`);
  const failed = state.checks.filter((c) => !c.ok);
  if (failed.length) console.log(`  Sem resposta: ${failed.map((c) => c.id).join(', ')}`);
  console.log(`  Relatório com o globo: https://scanner.yoppi.com.br/?site=${encodeURIComponent(state.host)}\n`);
  if (below) console.error(`Nota ${state.score.grade} abaixo do mínimo ${minGrade}.`);
}
process.exit(below ? 1 : 0);
