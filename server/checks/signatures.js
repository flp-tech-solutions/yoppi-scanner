// Assinaturas próprias para reconhecer tecnologias e firewalls pelo que o site já entrega: cabeçalhos, cookies e HTML.
// Cada item é um sinal público e passivo; nada é sondado. Versão só quando o próprio site a anuncia.
//   headers: { nome: /regex com versão opcional no grupo 1/ }   html: [/regex/]   cookies: /nome do cookie/

export const TECHNOLOGIES = [
  // Entrega e hospedagem
  { name: 'Cloudflare', category: 'CDN', headers: { 'cf-ray': /./, server: /^cloudflare/i } },
  { name: 'Amazon CloudFront', category: 'CDN', headers: { 'x-amz-cf-id': /./, via: /cloudfront/i } },
  { name: 'Fastly', category: 'CDN', headers: { 'x-fastly-request-id': /./, 'x-served-by': /^cache-/i } },
  { name: 'Akamai', category: 'CDN', headers: { server: /akamai/i, 'x-akamai-transformed': /./ } },
  { name: 'Vercel', category: 'Hospedagem', headers: { 'x-vercel-id': /./, server: /^vercel/i } },
  { name: 'Netlify', category: 'Hospedagem', headers: { 'x-nf-request-id': /./, server: /^netlify/i } },
  { name: 'GitHub', category: 'Hospedagem', headers: { server: /^github\.com/i } },
  { name: 'Azure', category: 'Hospedagem', headers: { 'x-azure-ref': /./, 'x-ms-request-id': /./ } },
  { name: 'Google Cloud', category: 'Hospedagem', headers: { via: /1\.1 google/i, server: /^gws|^gse|^Google Frontend/i } },
  { name: 'Hostinger', category: 'Hospedagem', headers: { platform: /hostinger/i, server: /hcdn/i } },
  { name: 'Varnish', category: 'Cache', headers: { 'x-varnish': /./, via: /varnish/i } },
  // Servidores web
  { name: 'Nginx', category: 'Servidor web', headers: { server: /^nginx(?:\/([\d.]+))?/i } },
  { name: 'OpenResty', category: 'Servidor web', headers: { server: /^openresty(?:\/([\d.]+))?/i } },
  { name: 'Apache', category: 'Servidor web', headers: { server: /^apache(?:\/([\d.]+))?/i } },
  { name: 'Microsoft IIS', category: 'Servidor web', headers: { server: /^microsoft-iis(?:\/([\d.]+))?/i } },
  { name: 'LiteSpeed', category: 'Servidor web', headers: { server: /litespeed/i } },
  { name: 'Caddy', category: 'Servidor web', headers: { server: /^caddy/i } },
  // Linguagens e frameworks de servidor
  { name: 'PHP', category: 'Linguagem', headers: { 'x-powered-by': /php(?:\/([\d.]+))?/i }, cookies: /^PHPSESSID$/ },
  { name: 'ASP.NET', category: 'Framework', headers: { 'x-powered-by': /asp\.net/i, 'x-aspnet-version': /([\d.]+)/ }, cookies: /^(ASP\.NET_SessionId|\.AspNetCore\.)/ },
  { name: 'Java', category: 'Linguagem', cookies: /^JSESSIONID$/ },
  { name: 'Express', category: 'Framework', headers: { 'x-powered-by': /^express/i } },
  { name: 'Laravel', category: 'Framework', cookies: /^laravel_session$/ },
  { name: 'Django', category: 'Framework', html: [/csrfmiddlewaretoken/], cookies: /^csrftoken$/ },
  { name: 'Ruby on Rails', category: 'Framework', html: [/<meta name="csrf-param" content="authenticity_token"/] },
  // Interface
  { name: 'Next.js', category: 'Framework JavaScript', headers: { 'x-powered-by': /next\.js/i }, html: [/\/_next\/static\//, /__NEXT_DATA__/] },
  { name: 'Nuxt', category: 'Framework JavaScript', html: [/\/_nuxt\//, /__NUXT__/] },
  { name: 'React', category: 'Framework JavaScript', html: [/data-reactroot/, /react-dom(?:\.production)?(?:\.min)?\.js/] },
  { name: 'Vue.js', category: 'Framework JavaScript', html: [/\sdata-v-[0-9a-f]{8}/, /vue(?:\.global)?(?:\.prod)?(?:\.min)?\.js/] },
  { name: 'Angular', category: 'Framework JavaScript', html: [/ng-version="([\d.]+)"/] },
  { name: 'Svelte', category: 'Framework JavaScript', html: [/class="[^"]*svelte-[a-z0-9]+/] },
  { name: 'Astro', category: 'Framework JavaScript', html: [/<astro-island/, /data-astro-cid-/] },
  { name: 'Gatsby', category: 'Framework JavaScript', html: [/id="___gatsby"/] },
  { name: 'jQuery', category: 'Biblioteca JavaScript', html: [/jquery[.-]([\d.]+)(?:\.min)?\.js/i, /jquery(?:\.min)?\.js/i] },
  { name: 'Bootstrap', category: 'Framework CSS', html: [/bootstrap[.-]([\d.]+)(?:\.min)?\.(?:css|js)/i, /bootstrap(?:\.bundle)?(?:\.min)?\.(?:css|js)/i] },
  { name: 'Font Awesome', category: 'Ícones', html: [/font-?awesome/i] },
  { name: 'Google Fonts', category: 'Fontes', html: [/fonts\.googleapis\.com/] },
  // Gerenciadores de conteúdo e lojas
  { name: 'WordPress', category: 'CMS', html: [/<meta name="generator" content="WordPress ?([\d.]+)?/i, /\/wp-content\//, /\/wp-includes\//] },
  { name: 'WooCommerce', category: 'Loja virtual', html: [/woocommerce/i] },
  { name: 'Elementor', category: 'Construtor de páginas', html: [/elementor-kit-|\/elementor\/assets\//] },
  { name: 'Drupal', category: 'CMS', headers: { 'x-generator': /drupal ?([\d.]+)?/i }, html: [/Drupal\.settings|\/sites\/default\/files\//] },
  { name: 'Joomla', category: 'CMS', html: [/<meta name="generator" content="Joomla/i, /\/media\/jui\//] },
  { name: 'Ghost', category: 'CMS', html: [/<meta name="generator" content="Ghost ?([\d.]+)?/i] },
  { name: 'Wix', category: 'Criador de sites', headers: { 'x-wix-request-id': /./ }, html: [/static\.wixstatic\.com/] },
  { name: 'Squarespace', category: 'Criador de sites', html: [/static1\.squarespace\.com/] },
  { name: 'Webflow', category: 'Criador de sites', html: [/data-wf-page=/] },
  { name: 'Shopify', category: 'Loja virtual', headers: { 'x-shopid': /./ }, html: [/cdn\.shopify\.com/, /Shopify\.theme/] },
  { name: 'Magento', category: 'Loja virtual', html: [/Mage\.Cookies|\/static\/version\d+\/frontend\//] },
  { name: 'PrestaShop', category: 'Loja virtual', html: [/prestashop/i] },
  { name: 'VTEX', category: 'Loja virtual', headers: { 'x-vtex-cache-status': /./ }, html: [/vteximg\.com\.br|vtexassets\.com|io\.vtex\.com/] },
  { name: 'Nuvemshop', category: 'Loja virtual', html: [/nuvemshop|tiendanube/i] },
  { name: 'Tray', category: 'Loja virtual', html: [/tray\.com\.br|traycdn/i] },
  { name: 'Loja Integrada', category: 'Loja virtual', html: [/lojaintegrada/i] },
  // Medição e marketing
  { name: 'Google Analytics', category: 'Análise de visitas', html: [/googletagmanager\.com\/gtag\/js|google-analytics\.com\/(?:analytics|ga)\.js/] },
  { name: 'Google Tag Manager', category: 'Gerenciador de tags', html: [/googletagmanager\.com\/gtm\.js|GTM-[A-Z0-9]{5,}/] },
  { name: 'Meta Pixel', category: 'Publicidade', html: [/connect\.facebook\.net\/[^"']+\/fbevents\.js|fbq\(['"]init/] },
  { name: 'TikTok Pixel', category: 'Publicidade', html: [/analytics\.tiktok\.com/] },
  { name: 'LinkedIn Insight', category: 'Publicidade', html: [/snap\.licdn\.com/] },
  { name: 'Hotjar', category: 'Análise de visitas', html: [/static\.hotjar\.com/] },
  { name: 'Microsoft Clarity', category: 'Análise de visitas', html: [/clarity\.ms\/tag/] },
  { name: 'RD Station', category: 'Automação de marketing', html: [/rdstation|d335luupugsy2\.cloudfront\.net/i] },
  { name: 'HubSpot', category: 'Automação de marketing', html: [/js\.hs-scripts\.com|js\.hs-analytics\.net/] },
  // Atendimento
  { name: 'Yoppi Flow', category: 'Chat', html: [/flow\.yoppi\.com\.br\/widget\.js/] },
  { name: 'Zendesk', category: 'Chat', html: [/static\.zdassets\.com/] },
  { name: 'Intercom', category: 'Chat', html: [/widget\.intercom\.io|intercomcdn\.com/] },
  { name: 'JivoChat', category: 'Chat', html: [/code\.jivosite\.com|code\.jivo\.ru/] },
  { name: 'Tawk.to', category: 'Chat', html: [/embed\.tawk\.to/] },
  { name: 'Crisp', category: 'Chat', html: [/client\.crisp\.chat/] },
  { name: 'Botão do WhatsApp', category: 'Chat', html: [/https?:\/\/(?:wa\.me|api\.whatsapp\.com)\//] },
  // Segurança e pagamento
  { name: 'reCAPTCHA', category: 'Proteção contra robôs', html: [/google\.com\/recaptcha|recaptcha\.net/] },
  { name: 'hCaptcha', category: 'Proteção contra robôs', html: [/hcaptcha\.com/] },
  { name: 'Cloudflare Turnstile', category: 'Proteção contra robôs', html: [/challenges\.cloudflare\.com\/turnstile/] },
  { name: 'Stripe', category: 'Pagamento', html: [/js\.stripe\.com/] },
  { name: 'Mercado Pago', category: 'Pagamento', html: [/sdk\.mercadopago\.com/] },
  { name: 'PagSeguro', category: 'Pagamento', html: [/pagseguro/i] },
  { name: 'PayPal', category: 'Pagamento', html: [/paypal\.com\/sdk\/js/] },
];

export const FIREWALLS = [
  { name: 'Cloudflare', headers: { 'cf-ray': /./ } },
  { name: 'Sucuri', headers: { 'x-sucuri-id': /./, server: /sucuri/i } },
  { name: 'Imperva Incapsula', headers: { 'x-iinfo': /./, 'x-cdn': /incapsula|imperva/i }, cookies: /^(incap_ses_|visid_incap_)/ },
  { name: 'Akamai', headers: { server: /akamaighost/i, 'akamai-grn': /./ } },
  { name: 'AWS WAF', headers: { 'x-amzn-waf-action': /./ }, cookies: /^aws-waf-token$/ },
  { name: 'Azure Front Door', headers: { 'x-azure-ref': /./ } },
  { name: 'F5 BIG-IP', headers: { server: /big-?ip/i }, cookies: /^(BIGipServer|TS01[0-9a-f]{6})/ },
  { name: 'Fastly Next-Gen WAF', headers: { 'x-sigsci-requestid': /./ } },
  { name: 'Vercel Firewall', headers: { 'x-vercel-id': /./ } },
  { name: 'DDoS-Guard', headers: { server: /ddos-guard/i } },
  { name: 'StackPath', headers: { 'x-sp-waf': /./, server: /stackpath/i } },
  { name: 'Fortinet FortiWeb', cookies: /^FORTIWAFSID$/ },
  { name: 'Barracuda', cookies: /^barra_counter_session$/ },
];

const cookieNames = (setCookies) => setCookies.map((c) => c.split('=')[0].trim());

/** Devolve o primeiro sinal que bate: a versão (quando anunciada) ou true. */
function matchSignature(sig, page, names) {
  for (const [header, pattern] of Object.entries(sig.headers || {})) {
    const value = page.headers.get(header);
    const m = value !== null ? pattern.exec(value) : null;
    if (m) return m[1] || true;
  }
  if (sig.cookies && names.some((n) => sig.cookies.test(n))) return true;
  for (const pattern of sig.html || []) {
    const m = pattern.exec(page.body);
    if (m) return m[1] || true;
  }
  return null;
}

export function detectTechnologies(page) {
  const names = cookieNames(page.setCookies || []);
  return TECHNOLOGIES.flatMap((sig) => {
    const hit = matchSignature(sig, page, names);
    return hit ? [{ name: sig.name, category: sig.category, ...(typeof hit === 'string' ? { version: hit } : {}) }] : [];
  });
}

export function detectFirewall(page) {
  const names = cookieNames(page.setCookies || []);
  return FIREWALLS.find((sig) => matchSignature(sig, { ...page, body: '' }, names))?.name || null;
}
