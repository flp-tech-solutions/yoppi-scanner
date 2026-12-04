// Validação do endereço pesquisado: só domínios públicos. Endereços internos (rede local, nuvem, loopback) são recusados
// antes de qualquer verificação, para o Scanner não servir de ponte para dentro de redes privadas.
import { promises as dns } from 'dns';
import net from 'net';

const PRIVATE_V4 = [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12],
  ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24],
  ['203.0.113.0', 24], ['224.0.0.0', 4], ['240.0.0.0', 4],
];

const toInt = (ip) => ip.split('.').reduce((acc, part) => (acc << 8) + Number(part), 0) >>> 0;

// IPv6 por extenso em 8 grupos de 16 bits (aceita "::" e o final em IPv4, como ::ffff:127.0.0.1).
function ipv6Groups(ip) {
  let text = ip.toLowerCase().split('%')[0];
  const v4 = /(\d+\.\d+\.\d+\.\d+)$/.exec(text);
  if (v4) {
    const n = toInt(v4[1]);
    text = text.slice(0, -v4[1].length) + `${(n >>> 16).toString(16)}:${(n & 0xffff).toString(16)}`;
  }
  const [head, tail] = text.split('::');
  const left = head ? head.split(':') : [];
  const right = tail ? tail.split(':') : [];
  const groups = text.includes('::') ? [...left, ...Array(8 - left.length - right.length).fill('0'), ...right] : left;
  return groups.map((g) => parseInt(g, 16));
}

const v4From = (high, low) => [high >> 8, high & 0xff, low >> 8, low & 0xff].join('.');

export function isPrivateAddress(ip) {
  if (net.isIPv4(ip)) {
    const value = toInt(ip);
    return PRIVATE_V4.some(([base, bits]) => (value >>> (32 - bits)) === (toInt(base) >>> (32 - bits)));
  }
  if (!net.isIPv6(ip)) return true;
  const g = ipv6Groups(ip);
  if (g.slice(0, 5).every((x) => x === 0) && g[5] === 0xffff) return isPrivateAddress(v4From(g[6], g[7])); // ::ffff:a.b.c.d
  if (g.slice(0, 6).every((x) => x === 0)) return true; // ::, ::1 e o antigo ::a.b.c.d
  if (g[0] === 0x64 && g[1] === 0xff9b) return g[2] !== 0 || isPrivateAddress(v4From(g[6], g[7])); // NAT64
  if (g[0] === 0x2002) return isPrivateAddress(v4From(g[1], g[2])); // 6to4
  if (g[0] === 0x2001 && g[1] === 0x0db8) return true; // documentação
  if (g[0] === 0x0100 && g.slice(1, 4).every((x) => x === 0)) return true; // descarte
  return (g[0] & 0xfe00) === 0xfc00 || (g[0] & 0xffc0) === 0xfe80 || (g[0] & 0xff00) === 0xff00;
}

export class TargetError extends Error {}

export function normalizeHost(input) {
  const raw = String(input ?? '').trim();
  if (!raw) throw new TargetError('Informe o endereço de um site, por exemplo yoppi.com.br.');
  if (raw.length > 253) throw new TargetError('Endereço longo demais.');
  let url;
  try {
    url = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
  } catch {
    throw new TargetError('Endereço inválido. Use o formato exemplo.com.br.');
  }
  const host = url.hostname.toLowerCase().replace(/\.$/, '');
  if (net.isIP(host.replace(/^\[|\]$/g, ''))) throw new TargetError('Pesquise pelo domínio do site, não pelo número IP.');
  if (!/^(?=.{1,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{1,62}$/.test(host)) {
    throw new TargetError('Endereço inválido. Use o formato exemplo.com.br.');
  }
  if (/(^|\.)(localhost|local|internal|intranet|lan|home|corp)$/.test(host)) {
    throw new TargetError('Só é possível analisar sites públicos.');
  }
  return host;
}

export async function resolvePublic(host) {
  let addresses;
  try {
    addresses = await dns.lookup(host, { all: true });
  } catch {
    throw new TargetError(`Não encontramos o domínio ${host}. Confira se está escrito certo.`);
  }
  if (!addresses.length || addresses.some((a) => isPrivateAddress(a.address))) {
    throw new TargetError('Só é possível analisar sites públicos.');
  }
  return addresses.find((a) => a.family === 4)?.address || addresses[0].address;
}
