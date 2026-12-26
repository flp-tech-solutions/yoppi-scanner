// Leitura do HTML dos sites analisados: nada é executado, só se consulta a árvore por seletor CSS.
import { selectAll } from 'css-select';
import { textContent } from 'domutils';
import { parseDocument } from 'htmlparser2';

export function parseHtml(body) {
  const document = parseDocument(body);
  const all = (selector) => selectAll(selector, document);
  return {
    all,
    attr: (selector, name) => all(selector)[0]?.attribs[name],
    text: (selector) => {
      const element = all(selector)[0];
      return element ? textContent(element) : '';
    },
  };
}
