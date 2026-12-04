<div align="center">

# Yoppi Scanner

**O planeta ao vivo num globo 3D, e a segurança do seu site em 21 verificações passivas.**

[English](README.md) · **Português** · [Español](README.es.md)

[![Licença: MIT](https://img.shields.io/badge/licen%C3%A7a-MIT-blue.svg)](LICENSE)
![Node 24](https://img.shields.io/badge/node-%E2%89%A524-339933)
![Sem chave de API](https://img.shields.io/badge/chave%20de%20API-n%C3%A3o%20precisa-success)
[![Ao vivo](https://img.shields.io/badge/ao%20vivo-scanner.yoppi.com.br-6366f1)](https://scanner.yoppi.com.br)

<img src="docs/images/demo.gif" alt="Yoppi Scanner: o globo voa até o servidor analisado e mostra a nota de segurança" width="800">

</div>

Digite um domínio e o globo voa até o servidor que responde por ele, enquanto 21 verificações vão acendendo:
certificado, TLS, **troca de chaves pós-quântica**, cabeçalhos de segurança, cookies, DNS, e-mail, reputação e
firewall. O resultado é uma nota de A a F com o que corrigir, em linguagem simples.

Em volta, o mundo agora: terremotos, incêndios e tempestades, aviões e satélites, quedas de internet, origem de
ciberataques, El Niño, clima espacial e a situação dos grandes serviços online. Cada número mostra a sua fonte.

## Destaques

- **Teste pós-quântico de verdade.** Confirma se o servidor negocia de fato a troca de chaves híbrida
  `X25519MLKEM768` (ML-KEM, FIPS 203), e não só se diz que aceita. Poucos analisadores mostram isso.
- **Passivo e seguro.** Sem varredura de portas e sem testes de invasão. Uma trava no processo recusa qualquer
  conexão para endereços internos, de loopback ou de metadados da nuvem, inclusive depois de redirecionamentos e
  em DNS rebinding.
- **Sem chave de API.** Todas as verificações funcionam sem configurar nada. As listas de ameaças (Google Safe
  Browsing, URLhaus) entram se você colocar as chaves.
- **Linha de comando para integração contínua.** `--min-grade B` quebra o build se a segurança do site piorar.
- **Servidor MCP.** O Claude e outros assistentes analisam um site e perguntam o que acontece no mundo.

## Começando

```bash
git clone https://github.com/flp-tech-solutions/yoppi-scanner.git
cd yoppi-scanner
npm ci && npm run build
npm start            # http://localhost:3000
```

Com Docker:

```bash
docker build -t yoppi-scanner .
docker run -p 3000:3000 yoppi-scanner
```

Precisa do Node.js 24 ou mais novo: ele traz o OpenSSL 3.5, usado no teste pós-quântico.

## Linha de comando

```bash
npm run scan -- exemplo.com.br
node bin/yoppi-scanner.js exemplo.com.br --all          # mostra também os aprovados
node bin/yoppi-scanner.js exemplo.com.br --json         # resultado completo em JSON
node bin/yoppi-scanner.js exemplo.com.br --min-grade B  # código 1 se a nota for pior que B
```

Códigos de saída: `0` ok · `1` nota abaixo do mínimo · `2` erro.

Exemplo no GitHub Actions:

```yaml
- uses: actions/setup-node@v4
  with: { node-version: 24 }
- run: |
    git clone --depth 1 https://github.com/flp-tech-solutions/yoppi-scanner.git /tmp/scanner
    cd /tmp/scanner && npm ci --omit=dev
    node bin/yoppi-scanner.js www.seusite.com.br --min-grade B
```

## Servidor MCP (Claude, Cursor e outros)

```bash
claude mcp add yoppi-scanner -- node /caminho/yoppi-scanner/bin/yoppi-scanner-mcp.js
```

Ou na configuração de um cliente MCP:

```json
{
  "mcpServers": {
    "yoppi-scanner": { "command": "node", "args": ["/caminho/yoppi-scanner/bin/yoppi-scanner-mcp.js"] }
  }
}
```

Ferramentas: `analisar_site` (análise de segurança de um domínio) e `mundo_agora` (o que acontece no mundo, com as
fontes).

## As 21 verificações

| Área | Verificações |
|---|---|
| Criptografia | Certificado (validade, cadeia, domínio, tamanho da chave) · versão do TLS, cifra, sigilo futuro, HTTP/2 · **troca de chaves pós-quântica** · HSTS · redirecionamento de HTTP para HTTPS |
| Cabeçalhos | CSP, X-Frame-Options, X-Content-Type-Options, Referrer-Policy, Permissions-Policy · cookies (Secure, HttpOnly, SameSite) · versão de software exposta |
| Página | Conteúdo misto · formulário que envia por HTTP · scripts de terceiros sem SRI |
| Domínio e DNS | DNSSEC · vencimento do registro (RDAP) · IPv6 · CAA |
| E-mail | SPF · DMARC · MTA-STS · TLS-RPT |
| Reputação | 8 DNS de proteção · Google Safe Browsing e URLhaus (chaves opcionais) |
| Proteção | Firewall de aplicação · security.txt |
| Disponibilidade | Tempo de resposta · HTTP/3 |
| Detalhes | Tecnologias (75 assinaturas: CMS, frameworks, CDNs, métricas e plataformas de loja brasileiras como VTEX, Nuvemshop, Tray e Loja Integrada) · título e metatags |

A nota começa em 100: cada item grave tira 25 pontos, cada problema 8 e cada atenção 3. Dicas não tiram pontos. Não
ter troca de chaves pós-quântica é dica, não falha: não é explorável hoje.

## Configuração

Tudo é opcional. Veja o [`.env.sample`](.env.sample).

| Variável | Para quê |
|---|---|
| `PORT` | Porta HTTP (padrão 3000) |
| `TRUST_PROXY` | Quantos proxies existem na frente do servidor, para o limite de requisições |
| `API_CORS_ORIGIN` | Origem que pode chamar a API a partir de outro site |
| `GOOGLE_SAFE_BROWSING_KEY` | Liga o Google Safe Browsing |
| `URLHAUS_AUTH_KEY` | Liga o URLhaus (abuse.ch) |

## Fontes de dados

USGS (terremotos) · NASA EONET e GIBS (eventos naturais e imagens) · OpenSky Network (voos) · CelesTrak (satélites) ·
NOAA SWPC e CPC (clima espacial e El Niño) · IODA, Georgia Tech (quedas de internet) · SANS ISC DShield e abuse.ch
Feodo Tracker (ataques) · Open-Meteo (clima) · páginas de status oficiais (serviços online) · ONU World Population
Prospects (estimativas) · ipwho.is e ip-api.com (localização do servidor). Todas são gratuitas; respeite os termos e
os limites de cada uma.

## Idioma

A interface e os achados estão em português do Brasil. Traduções para inglês e espanhol são bem-vindas: veja o
[CONTRIBUTING.md](CONTRIBUTING.md).

## Uso responsável

Analise só sites seus ou que você tem autorização para avaliar. As verificações leem o que qualquer navegador vê.
Para relatar uma falha no próprio Scanner, siga o [SECURITY.md](SECURITY.md).

## Licença

[MIT](LICENSE) © [Yoppi](https://yoppi.com.br). Versão hospedada: [scanner.yoppi.com.br](https://scanner.yoppi.com.br).
