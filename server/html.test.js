import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseHtml } from './html.js';

test('lê título, atributos e entidades, mesmo em HTML malformado', () => {
  const html = parseHtml('<!doctype html><head><title> Olá &amp; oi </title><META Property="og:title" CONTENT="A &quot;B&quot;"><p>um<p>dois<script src=http://a/b.js></script>');
  assert.equal(html.text('title').trim(), 'Olá & oi');
  assert.equal(html.attr('meta[property="og:title"]', 'content'), 'A "B"');
  assert.equal(html.all('p').length, 2);
  assert.equal(html.all('script[src]')[0].attribs.src, 'http://a/b.js');
  assert.equal(html.attr('meta[name="description"]', 'content'), undefined);
  assert.equal(parseHtml('').text('title'), '');
});
