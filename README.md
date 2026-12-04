<div align="center">

# Yoppi Scanner

**The planet live on a 3D globe, and your website's security in 21 passive checks.**

**English** · [Português](README.pt-BR.md) · [Español](README.es.md)

[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
![Node 24](https://img.shields.io/badge/node-%E2%89%A524-339933)
![No API keys required](https://img.shields.io/badge/API%20keys-not%20required-success)
[![Live demo](https://img.shields.io/badge/demo-scanner.yoppi.com.br-6366f1)](https://scanner.yoppi.com.br)

<img src="docs/images/demo.gif" alt="Yoppi Scanner: the globe flies to the analyzed server and shows the security grade" width="800">

</div>

Type a domain and the globe flies to the server that answers it while 21 checks light up: certificate, TLS,
**post-quantum key exchange**, security headers, cookies, DNS, e-mail, reputation and firewall. The result is a grade
from A to F with what to fix, in plain language.

Around it, the world right now: earthquakes, wildfires and storms, flights and satellites, internet outages,
cyberattack origins, El Niño, space weather and the status of major online services. Every number shows its source.

## Highlights

- **Post-quantum ready check.** Confirms whether the server actually negotiates the hybrid `X25519MLKEM768` key
  exchange (ML-KEM, FIPS 203), not just whether it claims to. Few scanners show this yet.
- **Passive and safe by design.** No port scans and no intrusion tests. A process-wide egress guard refuses any
  connection to private, loopback or cloud-metadata addresses, including after redirects and under DNS rebinding.
- **No API keys required.** Every check works out of the box. Threat lists (Google Safe Browsing, URLhaus) light
  up if you add their keys.
- **CLI for CI pipelines.** `--min-grade B` fails the build when a site's security regresses.
- **MCP server.** Claude and other assistants can analyze a site and ask what is happening in the world.

## Quick start

```bash
git clone https://github.com/flp-tech-solutions/yoppi-scanner.git
cd yoppi-scanner
npm ci && npm run build
npm start            # http://localhost:3000
```

With Docker:

```bash
docker build -t yoppi-scanner .
docker run -p 3000:3000 yoppi-scanner
```

Node.js 24 or newer is required: it ships OpenSSL 3.5, which the post-quantum check needs.

## Command line

```bash
npm run scan -- example.com
node bin/yoppi-scanner.js example.com --all        # include passed items
node bin/yoppi-scanner.js example.com --json       # full result as JSON
node bin/yoppi-scanner.js example.com --min-grade B  # exit code 1 if worse than B
```

Exit codes: `0` ok · `1` grade below the minimum · `2` error.

GitHub Actions example:

```yaml
- uses: actions/setup-node@v4
  with: { node-version: 24 }
- run: |
    git clone --depth 1 https://github.com/flp-tech-solutions/yoppi-scanner.git /tmp/scanner
    cd /tmp/scanner && npm ci --omit=dev
    node bin/yoppi-scanner.js www.your-site.com --min-grade B
```

## MCP server (Claude, Cursor and others)

```bash
claude mcp add yoppi-scanner -- node /path/to/yoppi-scanner/bin/yoppi-scanner-mcp.js
```

Or in an MCP client config:

```json
{
  "mcpServers": {
    "yoppi-scanner": { "command": "node", "args": ["/path/to/yoppi-scanner/bin/yoppi-scanner-mcp.js"] }
  }
}
```

Tools: `analisar_site` (security analysis of a domain) and `mundo_agora` (what is happening in the world, with
sources).

## The 21 checks

| Area | Checks |
|---|---|
| Encryption | Certificate (validity, chain, hostname, key size) · TLS version, cipher, forward secrecy, HTTP/2 · **post-quantum key exchange** · HSTS · HTTP → HTTPS redirect |
| Headers | CSP, X-Frame-Options, X-Content-Type-Options, Referrer-Policy, Permissions-Policy · cookies (Secure, HttpOnly, SameSite) · exposed software versions |
| Page | Mixed content · forms posting over HTTP · third-party scripts without SRI |
| Domain and DNS | DNSSEC · registration expiry (RDAP) · IPv6 · CAA |
| E-mail | SPF · DMARC · MTA-STS · TLS-RPT |
| Reputation | 8 protective DNS resolvers · Google Safe Browsing and URLhaus (optional keys) |
| Protection | Web application firewall · security.txt |
| Availability | Response time · HTTP/3 |
| Details | Technologies (75 signatures: CMS, frameworks, CDNs, analytics, Brazilian e-commerce platforms) · title and social tags |

The grade starts at 100: each critical item costs 25 points, each problem 8 and each warning 3. Tips don't
cost points. A missing post-quantum key exchange is a tip, not a failure: it isn't exploitable today.

## Configuration

Everything is optional. See [`.env.sample`](.env.sample).

| Variable | Purpose |
|---|---|
| `PORT` | HTTP port (default 3000) |
| `TRUST_PROXY` | Proxies in front of the server, for the rate limiter |
| `API_CORS_ORIGIN` | Origin allowed to call the API from another site |
| `GOOGLE_SAFE_BROWSING_KEY` | Enables Google Safe Browsing |
| `URLHAUS_AUTH_KEY` | Enables URLhaus (abuse.ch) |

## Data sources

USGS (earthquakes) · NASA EONET and GIBS (natural events and imagery) · OpenSky Network (flights) · CelesTrak
(satellites) · NOAA SWPC and CPC (space weather and El Niño) · IODA, Georgia Tech (internet outages) · SANS ISC
DShield and abuse.ch Feodo Tracker (attacks) · Open-Meteo (weather) · official status pages (online services) · UN
World Population Prospects (estimates) · ipwho.is and ip-api.com (server location). All of them are free; please respect each
one's terms and rate limits.

## Language

The interface and the findings are in Brazilian Portuguese today. Translations into English and Spanish are welcome:
see [CONTRIBUTING.md](CONTRIBUTING.md).

## Responsible use

Analyze only sites you own or are allowed to evaluate. The checks read what any browser sees. Report
vulnerabilities in the scanner itself as described in [SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE) © [Yoppi](https://yoppi.com.br). Hosted version: [scanner.yoppi.com.br](https://scanner.yoppi.com.br).
