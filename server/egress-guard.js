// Trava de saída do processo: nenhuma conexão TCP sai para rede interna (loopback, rede local, nuvem, contêineres).
// A checagem fica no próprio socket, depois da resolução de DNS usada de fato na conexão. Assim vale para qualquer
// verificação (fetch, https, tls), para cada redirecionamento e contra DNS rebinding.
import dns from 'dns';
import net from 'net';
import { isPrivateAddress } from './target.js';

export class BlockedAddressError extends Error {
  constructor(host) {
    super(`Conexão com endereço interno bloqueada (${host}): o Scanner só acessa sites públicos.`);
    this.code = 'EBLOCKEDADDR';
  }
}

export function guardLookup(lookup = dns.lookup) {
  return function safeLookup(hostname, options, callback) {
    if (typeof options === 'function') [callback, options] = [options, {}];
    if (typeof options === 'number') options = { family: options };
    const wantsAll = Boolean(options?.all);
    lookup(hostname, { ...options, all: true }, (error, addresses) => {
      if (error) return callback(error);
      const list = Array.isArray(addresses) ? addresses : [{ address: addresses, family: net.isIP(addresses) }];
      if (!list.length || list.some((a) => isPrivateAddress(a.address))) return callback(new BlockedAddressError(hostname));
      if (wantsAll) return callback(null, list);
      callback(null, list[0].address, list[0].family);
    });
  };
}

function connectTarget(args) {
  if (Array.isArray(args[0])) return { options: args[0][0], args };
  if (args[0] !== null && typeof args[0] === 'object') return { options: args[0], args };
  if (typeof args[0] === 'string' && Number.isNaN(Number(args[0]))) return { options: { path: args[0] }, args };
  const options = { port: args[0], ...(typeof args[1] === 'string' ? { host: args[1] } : {}) };
  const callback = args.find((a) => typeof a === 'function');
  return { options, args: callback ? [options, callback] : [options] };
}

let installed = false;

export function installEgressGuard() {
  if (installed) return;
  installed = true;
  const originalConnect = net.Socket.prototype.connect;
  net.Socket.prototype.connect = function guardedConnect(...rawArgs) {
    const { options, args } = connectTarget(rawArgs);
    if (options.path) return originalConnect.apply(this, args);
    const host = String(options.host ?? 'localhost').replace(/^\[|\]$/g, '');
    if (net.isIP(host)) {
      if (isPrivateAddress(host)) {
        process.nextTick(() => this.destroy(new BlockedAddressError(host)));
        return this;
      }
    } else {
      options.lookup = guardLookup(options.lookup);
    }
    return originalConnect.apply(this, args);
  };}
