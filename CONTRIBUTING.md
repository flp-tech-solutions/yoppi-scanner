# Contributing

[Português abaixo](#português)

Thanks for helping! Good first contributions:

- **Translations.** The interface (`web/src`) and the findings (`server/rules.js`) are in Brazilian Portuguese.
  English and Spanish versions are very welcome.
- **Technology signatures.** Add entries to `server/checks/signatures.js`. Use only public, passive signals
  (headers, cookies, HTML) and add a test in `server/checks.test.js`.
- **New checks.** They must stay passive: no port scans, no brute force, no intrusive requests. Each check lives in
  `server/checks/index.js`, with its rule in `server/rules.js`.

Before opening a pull request:

```bash
npm ci
npm test
npm run typecheck
```

Keep the code readable, with precise names and small functions. Network access always goes through the egress guard
(`server/egress-guard.js`); never bypass it.

## Português

Obrigado por ajudar! Boas primeiras contribuições: traduções da interface e dos achados, novas assinaturas de
tecnologia (só sinais públicos e passivos, com teste) e novas verificações passivas. Rode `npm test` e
`npm run typecheck` antes de abrir o pull request.
