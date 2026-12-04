// Regras de análise: transformam o resultado de cada verificação em achados com gravidade, em português.
// Gravidades: critical (grave), issue (problema), warning (atenção), info (dica) e pass (ok).

const daysUntil = (raw) => {
  const t = typeof raw === 'string' || typeof raw === 'number' ? Date.parse(raw) : NaN;
  return Number.isFinite(t) ? Math.floor((t - Date.now()) / 86_400_000) : null;
};

const f = (severity, title, detail) => ({ severity, title, ...(detail ? { detail } : {}) });

const SECURITY_HEADERS = [
  ['content-security-policy', 'Content-Security-Policy', 'issue', 'Define de onde o navegador pode carregar scripts e reduz ataques de injeção (XSS).'],
  ['strict-transport-security', 'Strict-Transport-Security', 'issue', 'Obriga o navegador a usar sempre HTTPS.'],
  ['x-content-type-options', 'X-Content-Type-Options', 'issue', 'Impede o navegador de "adivinhar" o tipo do arquivo.'],
  ['x-frame-options', 'X-Frame-Options', 'issue', 'Impede que o site seja embutido em outro para enganar cliques (clickjacking).'],
  ['referrer-policy', 'Referrer-Policy', 'warning', 'Controla quais dados do endereço vão para outros sites.'],
  ['permissions-policy', 'Permissions-Policy', 'warning', 'Limita câmera, microfone e localização para scripts de terceiros.'],
];

const CERT_ERRORS = [
  [/EXPIRED/i, 'O certificado está vencido.'],
  [/ALTNAME|HOSTNAME|does not match/i, 'O certificado não é deste domínio.'],
  [/SELF_SIGNED/i, 'Certificado autoassinado: nenhuma autoridade confiável o emitiu.'],
  [/UNABLE_TO_(GET_ISSUER|VERIFY_LEAF)|CHAIN/i, 'A cadeia de certificados está incompleta no servidor.'],
  [/NOT_YET_VALID/i, 'O certificado ainda não começou a valer.'],
  [/REVOKED/i, 'O certificado foi revogado.'],
];

const explainCert = (code) => CERT_ERRORS.find(([pattern]) => pattern.test(String(code)))?.[1] || 'O navegador vai alertar os visitantes.';
const versionIn = (value) => /\d+\.\d+/.test(String(value || ''));

export const rules = {
  ssl(d) {
    const out = [];
    if (d.valid === false) out.push(f('critical', 'Certificado SSL inválido', explainCert(d.error)));
    else if (d.valid === true) out.push(f('pass', 'Certificado SSL válido', d.issuer ? `Emitido por ${d.issuer}` : undefined));
    const days = daysUntil(d.validTo);
    if (days !== null) {
      if (days < 0) out.push(f('critical', 'Certificado SSL vencido', `Venceu há ${-days} dia(s).`));
      else if (days <= 7) out.push(f('critical', 'Certificado vence nesta semana', `Faltam ${days} dia(s): renove agora.`));
      else if (days <= 14) out.push(f('issue', 'Certificado vence em breve', `Faltam ${days} dia(s).`));
      else if (days <= 30) out.push(f('warning', 'Certificado vence neste mês', `Faltam ${days} dia(s).`));
    }
    if (d.key?.type === 'RSA' && d.key.size < 2048) out.push(f('critical', `Chave RSA fraca (${d.key.size} bits)`, 'Use pelo menos 2048 bits, ou ECDSA.'));
    return out;
  },
  'tls-connection'(d) {
    const out = [];
    const protocol = String(d.protocol || '');
    if (/^SSLv|^TLSv1(\.0|\.1)?$/.test(protocol)) out.push(f('critical', `Protocolo antigo em uso: ${protocol}`, 'Desative TLS 1.0 e 1.1 no servidor.'));
    else if (protocol === 'TLSv1.2') out.push(f('info', 'TLS 1.2 em uso', 'Ative também o TLS 1.3, mais rápido e seguro.'));
    else if (protocol === 'TLSv1.3') out.push(f('pass', 'TLS 1.3, o protocolo mais moderno'));
    if (d.forwardSecrecy === false) out.push(f('warning', 'Sem sigilo futuro (forward secrecy)', 'Prefira cifras ECDHE.'));
    if (d.alpn === 'h2') out.push(f('pass', 'HTTP/2 ativo'));
    return out;
  },
  'post-quantum'(d) {
    if (d.result === 'confirmed') {
      return [f('pass', 'Troca de chaves pós-quântica (X25519MLKEM768)', 'Conexões gravadas hoje continuam protegidas contra um futuro computador quântico. O certificado ainda usa assinatura clássica, como em toda a web por enquanto.')];
    }
    if (d.result === 'not-negotiated') {
      return [f('info', 'Sem troca de chaves pós-quântica', 'Não é uma falha explorável hoje. Ative o grupo X25519MLKEM768 (OpenSSL 3.5+, nginx/Caddy recentes ou uma CDN como a Cloudflare) para proteger os dados contra "guardar agora, decifrar depois".')];
    }
    return [];
  },
  hsts(d) {
    if (!d.header) return [f('issue', 'Sem HSTS', 'Sem ele, o primeiro acesso pode ser desviado para HTTP sem criptografia.')];
    const header = String(d.header).toLowerCase();
    const maxAge = Number(header.match(/max-age=(\d+)/)?.[1] || 0);
    const out = [f('pass', 'HSTS ativo')];
    if (maxAge < 15552000) out.push(f('warning', 'HSTS com validade curta', `max-age de ${maxAge} s; o recomendado é pelo menos 6 meses.`));
    if (!header.includes('includesubdomains')) out.push(f('info', 'HSTS não cobre os subdomínios', 'Adicione includeSubDomains.'));
    return out;
  },
  redirects(d) {
    if (!d.httpAvailable) return [f('pass', 'Atende só por HTTPS', 'A porta HTTP não responde.')];
    const chain = Array.isArray(d.chain) ? d.chain : [];
    if (!chain.length) return [];
    const out = [];
    const hops = chain.length - 1;
    if (hops >= 4) out.push(f('warning', `Muitos redirecionamentos (${hops})`, 'Cada salto deixa o site mais lento.'));
    const endsHttps = /^https:\/\//i.test(chain[chain.length - 1]);
    out.push(endsHttps ? f('pass', 'HTTP redireciona para HTTPS') : f('critical', 'O site não obriga HTTPS', 'Crie um redirecionamento permanente de http:// para https://.'));
    return out;
  },
  'http-security'(d) {
    return SECURITY_HEADERS.map(([key, label, severity, why]) =>
      d.present?.[key] ? f('pass', `${label} presente`) : f(severity, `Falta o cabeçalho ${label}`, why),
    );
  },
  cookies(d) {
    const cookies = Array.isArray(d.cookies) ? d.cookies : [];
    if (!cookies.length) return [];
    const names = (list) => list.slice(0, 4).map((c) => c.name).join(', ');
    const insecure = cookies.filter((c) => !c.secure);
    const script = cookies.filter((c) => !c.httpOnly);
    const noSameSite = cookies.filter((c) => !c.sameSite);
    const out = [];
    if (insecure.length) out.push(f('issue', `${insecure.length} cookie(s) sem a marca Secure`, `Podem trafegar sem criptografia: ${names(insecure)}.`));
    if (script.length) out.push(f('warning', `${script.length} cookie(s) acessíveis por scripts`, `Sem HttpOnly: ${names(script)}.`));
    if (noSameSite.length) out.push(f('info', `${noSameSite.length} cookie(s) sem SameSite`, `Defina SameSite=Lax ou Strict para reduzir ataques entre sites: ${names(noSameSite)}.`));
    if (!out.length) out.push(f('pass', 'Cookies protegidos'));
    return out;
  },
  headers(d) {
    const exposed = [d.server, d.poweredBy, d.aspnetVersion].filter(versionIn);
    return exposed.length
      ? [f('warning', 'Versão do software exposta', `${exposed.join(' · ')}. Esconder a versão dificulta a busca por falhas conhecidas.`)]
      : [];
  },
  'page-content'(d) {
    if (!d.analyzed) return [];
    const out = [];
    if (d.mixedCount) out.push(f('issue', `${d.mixedCount} recurso(s) carregado(s) por HTTP`, `Conteúdo misto: o navegador bloqueia ou alerta. Ex.: ${d.mixedContent.slice(0, 2).join(', ')}.`));
    if (d.insecureForms) out.push(f('critical', 'Formulário envia dados por HTTP', 'Os dados digitados trafegam sem criptografia.'));
    if (d.externalWithoutSri) out.push(f('info', `${d.externalWithoutSri} script(s) de terceiros sem verificação de integridade`, 'Com o atributo integrity (SRI), o navegador recusa o script se o fornecedor for adulterado.'));
    if (!out.length) out.push(f('pass', 'Página sem conteúdo misto'));
    return out;
  },
  dnssec(d) {
    return d.validated
      ? [f('pass', 'DNSSEC ativo')]
      : [f('warning', 'DNSSEC desativado', 'Assinar o DNS impede respostas falsas que desviam visitantes.')];
  },
  whois(d) {
    const days = daysUntil(d.expires);
    if (days === null) return [];
    if (days < 0) return [f('critical', 'Registro do domínio vencido', `Venceu há ${-days} dia(s).`)];
    if (days <= 30) return [f('warning', 'Domínio vence em breve', `Faltam ${days} dia(s) para renovar.`)];
    return [f('pass', 'Registro do domínio em dia', `Vence em ${Math.round(days / 30)} meses.`)];
  },
  dns(d) {
    return d.aaaa?.length ? [f('pass', 'Acessível por IPv6')] : [f('info', 'Sem IPv6', 'Publicar um endereço IPv6 (AAAA) melhora o acesso em redes móveis modernas.')];
  },
  caa(d) {
    return d.count
      ? [f('pass', 'CAA define quem emite certificados', d.issuers.length ? `Autorizadas: ${[...new Set(d.issuers)].slice(0, 4).join(', ')}.` : undefined)]
      : [f('info', 'Sem registro CAA', 'O registro CAA diz quais autoridades podem emitir certificados para o domínio e impede emissões indevidas.')];
  },
  'mail-config'(d) {
    if (!d.mx?.length && !d.spf && !d.dmarc) return [];
    const out = [];
    if (!d.spf) out.push(f('issue', 'Sem SPF', 'Qualquer um pode enviar e-mails fingindo ser este domínio.'));
    else if (/[+?]all\b/i.test(d.spf)) out.push(f('warning', 'SPF permissivo', 'Troque o final por ~all ou -all.'));
    else out.push(f('pass', 'SPF publicado'));
    const policy = d.dmarc?.match(/p=(\w+)/i)?.[1]?.toLowerCase();
    if (!d.dmarc) out.push(f('issue', 'Sem DMARC', 'Os provedores não sabem o que fazer com e-mails falsos deste domínio.'));
    else if (policy === 'none') out.push(f('warning', 'DMARC só monitora', 'Passe de p=none para quarantine ou reject.'));
    else out.push(f('pass', `DMARC com política ${policy}`));
    if (d.mx?.length && !d.mtaSts) out.push(f('info', 'Sem MTA-STS', 'Obriga outros servidores a entregar os e-mails deste domínio com TLS.'));
    if (d.mx?.length && !d.tlsRpt) out.push(f('info', 'Sem relatórios TLS (TLS-RPT)', 'Avisa quando a entrega segura de e-mails falha.'));
    return out;
  },
  threats(d) {
    const sources = Array.isArray(d.sources) ? d.sources : [];
    const listed = sources.filter((s) => s.listed);
    if (listed.length) return listed.map((s) => f('critical', `Listado em ${s.name}`, 'Malware, golpe ou software indesejado.'));
    if (sources.length) return [f('pass', `Nenhuma lista de ameaças cita o site`, `Consultadas: ${sources.map((s) => s.name).join(', ')}.`)];
    return [];
  },
  'block-lists'(d) {
    if (!Array.isArray(d.resolvers) || !d.resolvers.length) return [];
    const blocked = d.resolvers.filter((b) => b.blocked);
    if (!blocked.length) return [f('pass', `Liberado em ${d.resolvers.length} DNS de proteção`)];
    return [f(blocked.length >= 3 ? 'critical' : 'issue', `Bloqueado por ${blocked.length} DNS de proteção`, blocked.map((b) => b.name).join(', '))];
  },
  firewall(d) {
    return d.waf
      ? [f('pass', `Firewall de aplicação: ${d.waf}`)]
      : [f('warning', 'Nenhum firewall de aplicação (WAF) detectado', 'Um WAF filtra ataques antes de chegarem ao servidor.')];
  },
  'security-txt'(d) {
    if (!d.present) return [f('info', 'Sem security.txt', 'Publique /.well-known/security.txt com um contato para relatar falhas.')];
    const days = daysUntil(d.expires);
    if (days !== null && days < 0) return [f('warning', 'security.txt vencido', 'Atualize o campo Expires.')];
    return [f('pass', 'security.txt publicado')];
  },
  status(d) {
    const out = [];
    const t = Number(d.ms);
    if (Number.isFinite(t) && t > 0) {
      if (t >= 5000) out.push(f('warning', `Resposta lenta: ${(t / 1000).toFixed(1)} s`));
      else out.push(f('pass', `No ar, respondeu em ${Math.round(t)} ms`));
    }
    if (d.http3) out.push(f('pass', 'HTTP/3 disponível'));
    return out;
  },
};

const PENALTY = { critical: 25, issue: 8, warning: 3, info: 0, pass: 0 };

export function score(findings) {
  const value = Math.max(0, Math.min(100, 100 - findings.reduce((sum, x) => sum + PENALTY[x.severity], 0)));
  const grade = value >= 90 ? 'A' : value >= 80 ? 'B' : value >= 65 ? 'C' : value >= 50 ? 'D' : value >= 35 ? 'E' : 'F';
  return { value, grade };
}
