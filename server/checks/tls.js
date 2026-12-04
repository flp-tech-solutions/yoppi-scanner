// Conexão TLS direta: certificado, protocolo, cifra e a troca de chaves pós-quântica (precisa do OpenSSL 3.5, que vem
// no Node 24).
import tls from 'tls';

const PQ_GROUP = 'X25519MLKEM768';

function connect(host, options, timeoutMs) {
  return new Promise((resolve, reject) => {
    const socket = tls.connect({ host, port: 443, servername: host, rejectUnauthorized: false, ...options });
    const timer = setTimeout(() => {
      socket.destroy();
      reject(Object.assign(new Error('Tempo esgotado na conexão TLS.'), { code: 'ETIMEDOUT' }));
    }, timeoutMs);
    socket.once('secureConnect', () => {
      clearTimeout(timer);
      resolve(socket);
    });
    socket.once('error', (error) => {
      clearTimeout(timer);
      reject(error);
    });
  });
}

function certificateKey(cert) {
  if (cert.asn1Curve || cert.nistCurve) return { type: 'ECDSA', size: cert.bits, curve: cert.nistCurve || cert.asn1Curve };
  if (cert.modulus) return { type: 'RSA', size: cert.bits };
  if (cert.pubkey?.length === 32) return { type: 'Ed25519', size: 256 };
  return { type: 'desconhecido', size: cert.bits };
}

export async function tlsInfo(host, timeoutMs = 10000) {
  const socket = await connect(host, { ALPNProtocols: ['h2', 'http/1.1'] }, timeoutMs);
  try {
    const cert = socket.getPeerCertificate();
    const protocol = socket.getProtocol();
    const ephemeral = socket.getEphemeralKeyInfo() || {};
    return {
      authorized: socket.authorized,
      authorizationError: socket.authorizationError ? String(socket.authorizationError.code || socket.authorizationError) : null,
      issuer: cert.issuer?.O || cert.issuer?.CN || null,
      subject: cert.subject?.CN || null,
      validFrom: cert.valid_from || null,
      validTo: cert.valid_to || null,
      key: certificateKey(cert),
      protocol,
      cipher: socket.getCipher()?.name || null,
      alpn: socket.alpnProtocol || null,
      forwardSecrecy: protocol === 'TLSv1.3' || ['ECDH', 'DH'].includes(ephemeral.type),
    };
  } finally {
    socket.end();
  }
}

/** Oferece só o grupo híbrido X25519MLKEM768. Conectar prova que o servidor negociou a troca pós-quântica; um alerta
 *  de handshake mostra que ele não aceitou; outros erros ficam como inconclusivos. */
export async function postQuantumProbe(host, timeoutMs = 10000) {
  if (!opensslHasMlKem()) {
    return { result: 'untested', reason: 'O OpenSSL deste servidor não tem ML-KEM.' };
  }
  try {
    const socket = await connect(host, { ecdhCurve: PQ_GROUP, minVersion: 'TLSv1.3' }, timeoutMs);
    const protocol = socket.getProtocol();
    socket.end();
    return { result: 'confirmed', group: PQ_GROUP, protocol };
  } catch (error) {
    const text = `${error.code || ''} ${error.message || ''}`;
    if (/HANDSHAKE_FAILURE|NO_SHARED_GROUP|alert handshake|unsupported protocol|WRONG_VERSION|TLSV1_ALERT_PROTOCOL_VERSION/i.test(text)) {
      return { result: 'not-negotiated', group: PQ_GROUP };
    }
    return { result: 'inconclusive', reason: String(error.code || error.message).slice(0, 120) };
  }
}

function opensslHasMlKem() {
  const [major, minor] = String(process.versions.openssl).split('.').map(Number);
  return major > 3 || (major === 3 && minor >= 5);
}
