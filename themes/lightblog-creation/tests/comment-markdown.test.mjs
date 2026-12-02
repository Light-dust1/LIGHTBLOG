import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createCommentMarkdown} from '../templates/assets/butterfly/waline/comment-markdown.mjs';
import {MarkdownParser, mathExtensions, renderMath, renderMarkdown} from '../templates/assets/butterfly/waline/waline-halo.mjs';

const {markdown, markdownWithMath} = createCommentMarkdown(MarkdownParser, mathExtensions, renderMath);

test('comment publication recognizes script notation from Waline', () => {
  const fixtures = [
    ['H~2~O and 19^th^', 'H<sub>2</sub>O and 19<sup>th</sup>'],
    ['H~one*2*~O and **x^2^**', 'H<sub>one*2*</sub>O and <strong>x<sup>2</sup></strong>'],
    [String.raw`H~two\ words~O and 19^some\ text^`, 'H<sub>two words</sub>O and 19<sup>some text</sup>'],
    [String.raw`H\~2~O and 19\^th^`, 'H~2~O and 19^th^'],
    ['H~two words~O and 19^some text^', 'H~two words~O and 19^some text^'],
    ['H~a^2^b~O', 'H<sub>a^2^b</sub>O'],
    ['x^`a^b`^', 'x<sup>`a^b`</sup>'],
    ['`H~2~O` and [x^2^](https://example.org)', '<code>H~2~O</code> and <a href="https://example.org">x<sup>2</sup></a>'],
    ['~~removed~~, H~2~O and lone ^', '<s>removed</s>, H<sub>2</sub>O and lone ^'],
    ['a ^<b>x</b>^', 'a <sup>&lt;b&gt;x&lt;/b&gt;</sup>'],
  ];
  for (const [raw, expected] of fixtures) assert.equal(markdown(raw), `<p>${expected}</p>\n`, raw);
});

test('publication keeps formula rendering and fenced code separate from script notation', () => {
  const draft = 'H~2~O and $x^2$\n\n```md\nH~2~O 19^th^\n```';
  const safeForStorage = markdown(draft);
  assert.match(safeForStorage, /H<sub>2<\/sub>O and \$x\^2\$/u);
  assert.match(safeForStorage, /<code class="language-md">H~2~O 19\^th\^\n<\/code>/u);
  assert.match(markdownWithMath(draft), /<msup><mi>x<\/mi><mn>2<\/mn><\/msup>/u);
  assert.equal(renderMarkdown('H~2~O 19^th^', {emojiMap: {}, highlighter: null, texRenderer: null}),
    '<p>H<del>2</del>O 19^th^</p>\n');
});
