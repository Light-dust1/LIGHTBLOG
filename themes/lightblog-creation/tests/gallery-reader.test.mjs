import test from 'node:test';
import assert from 'node:assert/strict';
import {codeExample, renderProjectDetail, safeURL} from '../frontend/src/gallery/detail.js';
import {guide} from '../frontend/src/gallery/guide.js';

test('editor links can resolve relative to an article and only navigate to web URLs', () => {
  assert.equal(safeURL('../docs', 'https://site.example/posts/project'), 'https://site.example/docs');
  for (const input of ['', null, undefined, 'javascript:alert(1)', 'data:text/html,hello']) {
    assert.equal(safeURL(input, 'https://site.example/posts/project'), '');
  }
});

test('the guide includes all six sections in both navigation controls', () => {
  const html = renderProjectDetail({...guide, cover: '/guide.webp'});
  assert.equal((html.match(/class="detail-section"/g) || []).length, 6);
  assert.equal((html.match(/data-reader-link/g) || []).length, 6);
  assert.equal((html.match(/<option /g) || []).length, 6);
  assert.match(html, /data-guide-browse/);
  assert.ok(!html.includes('id="detail-demo"') && !html.includes('id="detail-source"'));
});

test('article code remains literal and optional source and demo links reflect the supplied fields', () => {
  const project = {title: '<story>', url: 'https://site.example/article', tags: [],
    sections: [{title: '使用', body: codeExample('a < b && c > d', 0)}]};
  const html = renderProjectDetail(project);
  assert.match(html, /&lt;story&gt;/);
  assert.match(html, /a &lt; b &amp;&amp; c &gt; d/);
  assert.match(html, /data-copy-section="0"/);
  assert.doesNotMatch(html, /id="detail-demo"|官方文档|源仓库/);
  const video = renderProjectDetail({...project, demo: {kind: 'video', url: 'https://site.example/demo.mp4'}});
  assert.match(video, /<video controls playsinline preload="none"/);
  assert.match(video, /id="detail-demo"/);
});
