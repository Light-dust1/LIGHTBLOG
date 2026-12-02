import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createCommentMarkdown} from '../templates/assets/butterfly/waline/comment-markdown.mjs';
import {MarkdownParser, mathExtensions, renderMath, renderMarkdown} from '../templates/assets/butterfly/waline/waline-halo.mjs';

const {markdown, displayMarkdown, usesDisplayMarkdown} = createCommentMarkdown(MarkdownParser, mathExtensions, renderMath);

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
  assert.match(displayMarkdown(draft), /<msup><mi>x<\/mi><mn>2<\/mn><\/msup>/u);
  assert.equal(renderMarkdown('H~2~O 19^th^', {emojiMap: {}, highlighter: null, texRenderer: null}),
    '<p>H<del>2</del>O 19^th^</p>\n');
});

test('published spoilers match Waline marker pairing while storage retains the Markdown', () => {
  const span = text => `<span class="spoiler" tabindex="-1">${text}</span>`;
  const fixtures = [
    ['!!a !!b!! c!!', span(`a ${span('b')} c`)],
    ['!!a!!!!b!!', span('a') + span('b')],
    ['!!!!a!!!!', span(span('a'))],
    ['!!!a!!!', '!' + span('a') + '!'],
    ['!!a!!!!!', span('a') + '!!!'],
    ['!!a !!b!!', '!!a ' + span('b')],
    ['!! a !! and !!!!', '!! a !! and !!!'],
    ['!!a **b!! c**', span('a **b') + ' c**'],
    ['**a !!b** c!!', '<strong>a !!b</strong> c!!'],
    ['!!a [b](https://example.org)!!', span('a <a href="https://example.org">b</a>')],
    [String.raw`\!!a!! or !!a\!!`, '!!a!! or !!a!!'],
    ['a!!(b)!!z', 'a!!(b)!!z'],
    ['中!!例!!文', '中' + span('例') + '文'],
    ['a!!(b)!!z and 中!!例!!文', 'a!!(b)' + span('z and 中') + '例!!文'],
    ['`!!a!!` and !!H~2~O!!', '<code>!!a!!</code> and ' + span('H<sub>2</sub>O')],
  ];
  for (const [raw, expected] of fixtures) assert.equal(displayMarkdown(raw), `<p>${expected}</p>\n`, raw);
  assert.equal(markdown('!!a **b**!!'), '<p>!!a <strong>b</strong>!!</p>\n');
});

test('published strikethrough pairs grouped tildes and keeps the remaining markers', () => {
  const fixtures = [
    ['a~~~b~~~c', 'a~<s>b</s>~c'],
    ['a~~b~~~c', 'a<s>b</s>~c'],
    ['a~~~b~~c', 'a~<s>b</s>c'],
    ['a~~~~b~~~~c', 'a<s><s>b</s></s>c'],
    ['a~~b~~ and H~2~O', 'a<s>b</s> and H<sub>2</sub>O'],
    ['!!a ~~b!! c~~', '<span class="spoiler" tabindex="-1">a ~~b</span> c~~'],
    ['~~a !!b~~ c!!', '<s>a !!b</s> c!!'],
    ['a `~~~b~~~` c', 'a <code>~~~b~~~</code> c'],
    [String.raw`a\~~~ b ~~~c`, 'a~~~ b ~~~c'],
  ];
  for (const [raw, expected] of fixtures) assert.equal(displayMarkdown(raw), `<p>${expected}</p>\n`, raw);
  assert.equal(markdown('a~~~b~~~c'), '<p>a~~~b~~~c</p>\n');
});

test('published typography follows Waline in text and leaves stored markup intact', () => {
  const fixtures = [
    ['(c) (R) (TM) +- ... ?!... !!!! a -- b --- c,,', '© ® ™ ± … ?!.. !!! a – b — c,'],
    ['a!!??!! or a?????', 'a!!! or a???'],
    ['a!!??!!', 'a!!??!!'],
    [`"hello **world**" and 'it' won't stop`, '“hello <strong>world</strong>” and ‘it’ won’t stop'],
    [`"hello\nworld"`, '“hello<br>world”'],
    ['a^"b"^ and ~(c)~', 'a<sup>&quot;b&quot;</sup> and <sub>©</sub>'],
    ['a ^"b"^', 'a <sup>“b”</sup>'],
    ['"[a--b](https://example.org/a--b)"', '“<a href="https://example.org/a--b">a–b</a>”'],
    ['`text... (tm)` and <https://example.org/a--b>', '<code>text... (tm)</code> and <a href="https://example.org/a--b">https://example.org/a--b</a>'],
    [String.raw`\"plain\" and \(c)`, '&quot;plain&quot; and (c)'],
  ];
  for (const [raw, expected] of fixtures) {
    assert.ok(usesDisplayMarkdown(raw), raw);
    assert.equal(displayMarkdown(raw), `<p>${expected}</p>\n`, raw);
  }
  assert.equal(markdown('"hello" -- (tm)...'), '<p>&quot;hello&quot; -- (tm)...</p>\n');
  assert.equal(usesDisplayMarkdown('普通评论'), false);
});
