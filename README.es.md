<div align="center">

# Yoppi Scanner

**El planeta en vivo en un globo 3D, y la seguridad de tu sitio en 21 verificaciones pasivas.**

[English](README.md) · [Português](README.pt-BR.md) · **Español**

[![Licencia: MIT](https://img.shields.io/badge/licencia-MIT-blue.svg)](LICENSE)
![Node 24](https://img.shields.io/badge/node-%E2%89%A524-339933)
![Sin claves de API](https://img.shields.io/badge/claves%20de%20API-no%20necesarias-success)
[![En vivo](https://img.shields.io/badge/en%20vivo-scanner.yoppi.com.br-6366f1)](https://scanner.yoppi.com.br)

<img src="docs/images/demo.gif" alt="Yoppi Scanner: el globo vuela hasta el servidor analizado y muestra la nota de seguridad" width="800">

</div>

Escribe un dominio y el globo vuela hasta el servidor que lo responde mientras se encienden 21 verificaciones:
certificado, TLS, **intercambio de claves poscuántico**, cabeceras de seguridad, cookies, DNS, correo, reputación y
firewall. El resultado es una nota de la A a la F con lo que hay que corregir, en lenguaje sencillo.

Alrededor, el mundo ahora: terremotos, incendios y tormentas, aviones y satélites, caídas de internet, origen de
ciberataques, El Niño, clima espacial y el estado de los grandes servicios en línea. Cada número muestra su fuente.

## Destacados

- **Prueba poscuántica real.** Confirma si el servidor negocia de verdad el intercambio de claves híbrido
  `X25519MLKEM768` (ML-KEM, FIPS 203), no solo si dice aceptarlo. Pocos analizadores lo muestran todavía.
- **Pasivo y seguro.** Sin escaneo de puertos ni pruebas de intrusión. Un bloqueo en el proceso rechaza cualquier
  conexión a direcciones internas, de loopback o de metadatos de la nube, incluso después de redirecciones y ante DNS
  rebinding.
- **Sin claves de API.** Todas las verificaciones funcionan sin configurar nada. Las listas de amenazas (Google Safe
  Browsing, URLhaus) se activan si agregas sus claves.
- **Línea de comandos para integración continua.** `--min-grade B` rompe el build si la seguridad del sitio empeora.
- **Servidor MCP.** Claude y otros asistentes pueden analizar un sitio y preguntar qué pasa en el mundo.

## Inicio rápido

```bash
git clone https://github.com/flp-tech-solutions/yoppi-scanner.git
cd yoppi-scanner
npm ci && npm run build
npm start            # http://localhost:3000
```

Con Docker:

```bash
docker build -t yoppi-scanner .
docker run -p 3000:3000 yoppi-scanner
```

Necesita Node.js 24 o más reciente: incluye OpenSSL 3.5, que usa la prueba poscuántica.

## Línea de comandos

```bash
npm run scan -- ejemplo.com
node bin/yoppi-scanner.js ejemplo.com --all          # muestra también lo aprobado
node bin/yoppi-scanner.js ejemplo.com --json         # resultado completo en JSON
node bin/yoppi-scanner.js ejemplo.com --min-grade B  # código 1 si la nota es peor que B
```

Códigos de salida: `0` ok · `1` nota por debajo del mínimo · `2` error.

Ejemplo en GitHub Actions:

```yaml
- uses: actions/setup-node@v4
  with: { node-version: 24 }
- run: |
    git clone --depth 1 https://github.com/flp-tech-solutions/yoppi-scanner.git /tmp/scanner
    cd /tmp/scanner && npm ci --omit=dev
    node bin/yoppi-scanner.js www.tu-sitio.com --min-grade B
```

## Servidor MCP (Claude, Cursor y otros)

```bash
claude mcp add yoppi-scanner -- node /ruta/yoppi-scanner/bin/yoppi-scanner-mcp.js
```

O en la configuración de un cliente MCP:

```json
{
  "mcpServers": {
    "yoppi-scanner": { "command": "node", "args": ["/ruta/yoppi-scanner/bin/yoppi-scanner-mcp.js"] }
  }
}
```

Herramientas: `analisar_site` (análisis de seguridad de un dominio) y `mundo_agora` (qué pasa en el mundo, con
fuentes).

## Las 21 verificaciones

| Área | Verificaciones |
|---|---|
| Cifrado | Certificado (validez, cadena, dominio, tamaño de clave) · versión de TLS, cifrado, secreto hacia adelante, HTTP/2 · **intercambio de claves poscuántico** · HSTS · redirección de HTTP a HTTPS |
| Cabeceras | CSP, X-Frame-Options, X-Content-Type-Options, Referrer-Policy, Permissions-Policy · cookies (Secure, HttpOnly, SameSite) · versión de software expuesta |
| Página | Contenido mixto · formularios que envían por HTTP · scripts de terceros sin SRI |
| Dominio y DNS | DNSSEC · vencimiento del registro (RDAP) · IPv6 · CAA |
| Correo | SPF · DMARC · MTA-STS · TLS-RPT |
| Reputación | 8 DNS de protección · Google Safe Browsing y URLhaus (claves opcionales) |
| Protección | Firewall de aplicaciones · security.txt |
| Disponibilidad | Tiempo de respuesta · HTTP/3 |
| Detalles | Tecnologías (75 firmas: CMS, frameworks, CDN, analítica y plataformas de comercio de Brasil) · título y metaetiquetas |

La nota empieza en 100: cada ítem grave resta 25 puntos, cada problema 8 y cada advertencia 3. Los consejos no restan
puntos. No tener intercambio de claves poscuántico es un consejo, no una falla: hoy no es explotable.

## Configuración

Todo es opcional. Mira [`.env.sample`](.env.sample).

| Variable | Para qué |
|---|---|
| `PORT` | Puerto HTTP (por defecto 3000) |
| `TRUST_PROXY` | Cuántos proxies hay delante del servidor, para el límite de solicitudes |
| `API_CORS_ORIGIN` | Origen que puede llamar a la API desde otro sitio |
| `GOOGLE_SAFE_BROWSING_KEY` | Activa Google Safe Browsing |
| `URLHAUS_AUTH_KEY` | Activa URLhaus (abuse.ch) |

## Fuentes de datos

USGS (terremotos) · NASA EONET y GIBS (eventos naturales e imágenes) · OpenSky Network (vuelos) · CelesTrak
(satélites) · NOAA SWPC y CPC (clima espacial y El Niño) · IODA, Georgia Tech (caídas de internet) · SANS ISC DShield
y abuse.ch Feodo Tracker (ataques) · Open-Meteo (clima) · páginas de estado oficiales (servicios en línea) · ONU World
Population Prospects (estimaciones) · ipwho.is e ip-api.com (ubicación del servidor). Todas son gratuitas; respeta los
términos y límites de cada una.

## Idioma

La interfaz y los hallazgos están hoy en portugués de Brasil. Las traducciones al inglés y al español son
bienvenidas: mira [CONTRIBUTING.md](CONTRIBUTING.md).

## Uso responsable

Analiza solo sitios propios o que tengas autorización para evaluar. Las verificaciones leen lo que ve cualquier
navegador. Para reportar una falla en el propio escáner, sigue [SECURITY.md](SECURITY.md).

## Licencia

[MIT](LICENSE) © [Yoppi](https://yoppi.com.br). Versión alojada: [scanner.yoppi.com.br](https://scanner.yoppi.com.br).
