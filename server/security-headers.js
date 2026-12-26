// Cabeçalhos de segurança de todas as respostas. A política de conteúdo (CSP) libera só as origens que a página usa;
// os scripts escritos no próprio index.html entram pelo hash, então nenhum outro script embutido roda.
import crypto from 'node:crypto';

const FLOW = 'https://flow.yoppi.com.br';
const CLOUDFLARE = 'https://static.cloudflareinsights.com';

export function inlineScriptHashes(html) {
  // O navegador troca CRLF por LF antes de calcular o hash (o git no Windows grava CRLF).
  return [...html.replace(/\r\n?/g, '\n').matchAll(/<script(?![^>]*\bsrc=)([^>]*)>([\s\S]*?)<\/script>/g)]
    .filter(([, attributes]) => !/type="application\/ld\+json"/.test(attributes))
    .map(([, , code]) => `'sha256-${crypto.createHash('sha256').update(code).digest('base64')}'`);
}

export function contentSecurityPolicy(html = '') {
  return [
    "default-src 'self'",
    ["script-src 'self'", FLOW, CLOUDFLARE, ...inlineScriptHashes(html)].join(' '),
    // O globo e o React ajustam estilos no próprio elemento.
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' data: https://fonts.gstatic.com",
    "img-src 'self' data: blob: https://gibs.earthdata.nasa.gov",
    `connect-src 'self' ${FLOW} https://cloudflareinsights.com`,
    "worker-src 'self' blob:",
    `frame-src ${FLOW}`,
    "frame-ancestors 'self'",
    "base-uri 'self'",
    "form-action 'self'",
    "object-src 'none'",
  ].join('; ');
}

export function securityHeaders(html) {
  const policy = contentSecurityPolicy(html);
  return (req, res, next) => {
    res.set({
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'strict-origin-when-cross-origin',
      'X-Frame-Options': 'SAMEORIGIN',
      'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
      'Content-Security-Policy': policy,
    });
    // Só faz sentido em HTTPS: em http://localhost prenderia o navegador de quem roda o projeto na própria máquina.
    if (req.secure) res.set('Strict-Transport-Security', 'max-age=31536000');
    next();
  };
}
