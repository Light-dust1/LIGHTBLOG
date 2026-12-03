import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createCommentMarkdown} from '../templates/assets/butterfly/waline/comment-markdown.mjs';
import {MarkdownParser, mathExtensions, renderMath, renderMarkdown} from '../templates/assets/butterfly/waline/waline-halo.mjs';

const {markdown, displayMarkdown, usesDisplayMarkdown, previousListMarkdown, previousNumberedMarkdown} =
  createCommentMarkdown(MarkdownParser, mathExtensions, renderMath);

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

test('typography applies to automatic link labels and inline HTML code text', () => {
  const url = "https://example.org/a--b/it's";
  const link = '<a href="https://example.org/a--b/it&#39;s">https://example.org/a--b/it’s</a>';
  assert.equal(displayMarkdown(`' <${url}> '${url}`), `<p>’ ${link} &#39;${link}</p>\n`);
  assert.equal(displayMarkdown(`'<${url}>' and ${url}`), `<p>‘${link}’ and ${link}</p>\n`);
  assert.match(markdown(url), /a--b\/it&#39;s">https:\/\/example\.org\/a--b\/it&#39;s<\/a>/u);

  const fixtures = [
    ["'one <CODE data-title='word'>... -- 'box'</CODE> two'", "‘one <CODE data-title='word'>… – ‘box’</CODE> two’"],
    ["a <code>(tm)...\n'clip' --- 'box'</code>", 'a <code>™…<br>‘clip’ — ‘box’</code>'],
    ['a <code>x... <b>y---z</b></code>', 'a <code>x… <b>y—z</b></code>'],
    ['a <kbd>(tm)...</kbd> and <pre> y -- z</pre> b', 'a <kbd>™…</kbd> and <pre> y – z</pre> b'],
    ["a <code>... '<code>inner...</code>'</code>", 'a <code>… ‘<code>inner…</code>’</code>'],
  ];
  for (const [raw, expected] of fixtures) assert.equal(displayMarkdown(raw), `<p>${expected}</p>\n`, raw);
  assert.equal(displayMarkdown('<pre><code>plain... --</code></pre>'), '<pre><code>plain... --</code></pre>');
  assert.equal(displayMarkdown("a <script>const value = 'literal...';</script> b"),
    "<p>a <script>const value = 'literal...';</script> b</p>\n");
});

test('comment publication keeps literal task markers and resolves reference links inside lists', () => {
  const raw = '3. [ ] pending\n4. [X]   **done**\n   - [x] nested';
  const expected = '<ol start="3">\n<li>[ ] pending</li>\n<li>[X]   <strong>done</strong><ul>\n' +
    '<li>[x] nested</li>\n</ul>\n</li>\n</ol>\n';
  assert.equal(markdown(raw), expected);
  assert.equal(displayMarkdown(raw), expected);
  assert.ok(usesDisplayMarkdown(raw));
  assert.match(previousListMarkdown(raw), /<input checked="" disabled="" type="checkbox">/u);
  assert.equal(previousListMarkdown('simple comment'), undefined);
  assert.equal(displayMarkdown('- [x] note\n\n[x]: https://example.org'),
    '<ul>\n<li><a href="https://example.org">x</a> note</li>\n</ul>\n');
  assert.match(displayMarkdown('7) [X] code `[ ]`\n   | one | two |\n   | --- | --- |\n   | 1 | 2 |'),
    /^<ol start="7">\n<li>\[X\] code <code>\[ \]<\/code><table>/u);
});

test('nested numbered lines continue a paragraph unless they open a list under CommonMark', () => {
  const raw = '4) first\n   8. second\n   9. **third**';
  const expected = '<ol start="4">\n<li>first<br>8. second<br>9. <strong>third</strong></li>\n</ol>\n';
  assert.equal(markdown(raw), expected);
  assert.equal(displayMarkdown(raw), expected);
  assert.match(previousNumberedMarkdown(raw), /<ol start="8">/u);
  assert.equal(previousNumberedMarkdown('3. one item'), undefined);
  assert.equal(displayMarkdown('- first\n  1.'), '<ul>\n<li>first<br>1.</li>\n</ul>\n');
  assert.equal(displayMarkdown('- first\n  001. nested'), '<ul>\n<li>first<ol>\n<li>nested</li>\n</ol>\n</li>\n</ul>\n');
  assert.equal(displayMarkdown('- first\n\n  8. nested'), '<ul>\n<li><p>first</p>\n<ol start="8">\n<li>nested</li>\n</ol>\n</li>\n</ul>\n');
  assert.match(displayMarkdown('- first\n  8. continuation\n  $$\n  x^2\n  $$'), /first<br>8\. continuation[\s\S]*<math[^>]* display="block"/u);
});

test('published comments resolve Unicode emoji shortcodes and bounded shortcuts', () => {
  const fixtures = [
    ['A :smile::heart: :) abc:) :unknown: B', 'A 😄❤️ 😃 abc:) :unknown: B'],
    ['A :100: :+1: :england: B', 'A 💯 👍 🏴󠁧󠁢󠁥󠁮󠁧󠁿 B'],
    ['A **:smile:** !!:wave:!! ~~:joy:~~ B',
      'A <strong>😄</strong> <span class="spoiler" tabindex="-1">👋</span> <s>😂</s> B'],
    ['A <:> :unknown:smile: and :ocean: B', 'A &lt;:&gt; :unknown😄 and 🌊 B'],
    ['H~:smile:~ and x^:star:^', 'H<sub>😄</sub> and x<sup>⭐</sup>'],
    ['A [:smile:](https://example.org) <https://example.org/:heart:> B',
      'A <a href="https://example.org">😄</a> <a href="https://example.org/:heart:">https://example.org/:heart:</a> B'],
    ['A `:smile:` ![:heart:](https://example.org/a.png) B',
      'A <code>:smile:</code> <img src="https://example.org/a.png" alt=":heart:"> B'],
    [String.raw`A \:smile: :smile\: <\3 </3 B`, String.raw`A :smile: :smile: &lt;\3 💔 B`],
  ];
  for (const [raw, expected] of fixtures) {
    assert.ok(usesDisplayMarkdown(raw), raw);
    assert.equal(displayMarkdown(raw), `<p>${expected}</p>\n`, raw);
  }
  assert.equal(markdown('A :smile: :) B'), '<p>A :smile: :) B</p>\n');
  assert.equal(displayMarkdown('```md\n:smile: :)\n```'), '<pre><code class="language-md">:smile: :)\n</code></pre>\n');
});

test('published bare links follow the reference URL boundaries', () => {
  const testCases = [
    ['A https://example.org/:smile:。下一句', 'A <a href="https://example.org/:smile:">https://example.org/:smile:</a>。下一句'],
    ['地址 https://example.org/route_:?a=b~#part:！',
      '地址 <a href="https://example.org/route_:?a=b~#part:">https://example.org/route_:?a=b~#part:</a>！'],
    ['A https://example.org/route:) B', 'A <a href="https://example.org/route:">https://example.org/route:</a>) B'],
    ['A https://example.org:/path B', 'A <a href="https://example.org">https://example.org</a>:/path B'],
    ['A (https://example.org/a[b]c{d}(e)f), B',
      'A (<a href="https://example.org/a%5Bb%5Dc%7Bd%7D(e)f">https://example.org/a[b]c{d}(e)f</a>), B'],
    ['A https://示例.测试/路径: B', 'A <a href="https://xn--fsq092h.xn--0zwm56d/%E8%B7%AF%E5%BE%84:">https://示例.测试/路径:</a> B'],
    ['A http://[::1]:8080/path: B', 'A <a href="http://[::1]:8080/path:">http://[::1]:8080/path:</a> B'],
    ['A //example.org/path: and www.example.org', 'A <a href="//example.org/path:">//example.org/path:</a> and www.example.org'],
    ['A prefixhttps://example.org/path: and `https://example.org/test:`', 'A prefixhttps://example.org/path: and <code>https://example.org/test:</code>'],
    ['A [https://example.org/path:](https://example.org/) B', 'A <a href="https://example.org/">https://example.org/path:</a> B'],
  ];
  for (const [raw, expected] of testCases) {
    assert.ok(usesDisplayMarkdown(raw), raw);
    assert.equal(displayMarkdown(raw), `<p>${expected}</p>\n`, raw);
  }
  assert.equal(markdown('A https://example.org/route: B'), '<p>A <a href="https://example.org/route">https://example.org/route</a>: B</p>\n');
});

test('published URL labels decode international domains and encoded paths independently of the address', () => {
  const destination = 'https://xn--fsq092h.xn--0zwm56d/%E8%B7%AF%E5%BE%84%20x%2f%25:';
  const label = 'https://示例.测试/路径 x%2F%25:';
  const anchor = `<a href="${destination}">${label}</a>`;
  assert.equal(displayMarkdown(destination), `<p>${anchor}</p>\n`);
  assert.equal(displayMarkdown(`<${destination}>`), `<p>${anchor}</p>\n`);
  const authoredLabel = destination.replaceAll('--', '–');
  assert.equal(displayMarkdown(`[${destination}](${destination})`), `<p><a href="${destination}">${authoredLabel}</a></p>\n`);
  assert.equal(displayMarkdown('https://example.org/%E3%80'), '<p><a href="https://example.org/%E3%80">https://example.org/��</a></p>\n');
});

test('explicit URLs retain punctuation just before closing asterisk emphasis', () => {
  assert.equal(displayMarkdown('See **https://example.org/path?**!'),
    '<p>See <strong><a href="https://example.org/path?">https://example.org/path?</a></strong>!</p>\n');
  assert.equal(displayMarkdown('See *https://example.org/#*'),
    '<p>See <em><a href="https://example.org/#">https://example.org/#</a></em></p>\n');
  assert.equal(displayMarkdown('See **//example.org/path?**!'),
    '<p>See <strong><a href="//example.org/path">//example.org/path</a>?</strong>!</p>\n');
});

test('decoded URL quotes follow the literal quote context of their own block', () => {
  const url = 'https://example.org/it%27s';
  const straight = `<a href="${url}">https://example.org/it&#39;s</a>`;
  const curly = `<a href="${url}">https://example.org/it’s</a>`;
  assert.equal(displayMarkdown(url), `<p>${straight}</p>\n`);
  assert.equal(displayMarkdown(`<${url}> and &quot;title&quot;`), `<p>${straight} and &quot;title&quot;</p>\n`);
  assert.equal(displayMarkdown(`"title" ${url}`), `<p>“title” ${curly}</p>\n`);
  assert.equal(displayMarkdown(`"title"\n\n${url}`), `<p>“title”</p>\n<p>${straight}</p>\n`);
  assert.match(displayMarkdown(`| ${url} | "title" |\n| - | - |`), new RegExp(`<th>${straight}</th>\\s*<th>“title”</th>`, 'u'));
});

test('publication does not create an email link immediately after a colon', () => {
  const adjacent = 'Note:person@example.org';
  assert.ok(usesDisplayMarkdown(adjacent));
  assert.equal(displayMarkdown(adjacent), `<p>${adjacent}</p>\n`);
  assert.equal(displayMarkdown('Note: person@example.org'), '<p>Note: <a href="mailto:person@example.org">person@example.org</a></p>\n');
  assert.equal(displayMarkdown('https://x:y@example.org/a'), '<p><a href="https://x">https://x</a>:y@example.org/a</p>\n');
  assert.equal(markdown(adjacent), '<p>Note:<a href="mailto:person@example.org">person@example.org</a></p>\n');
});

test('published email links use parsed text boundaries and preserve international display names', () => {
  const address = '!reader@例子.中国';
  const link = '<a href="mailto:!reader@xn--fsqu00a.xn--fiqs8s">!reader@例子.中国</a>';
  assert.ok(usesDisplayMarkdown(address));
  assert.equal(displayMarkdown(address), `<p>${link}</p>\n`);
  assert.equal(displayMarkdown(`See **${address}**.`), `<p>See <strong>${link}</strong>.</p>\n`);
  assert.equal(displayMarkdown(`See [${address}](/).`), `<p>See <a href="/">${address}</a>.</p>\n`);
  assert.equal(displayMarkdown(`See <a href="/">${address}</a>.`), `<p>See <a href="/">${address}</a>.</p>\n`);
  assert.equal(displayMarkdown(`See \`${address}\`.`), `<p>See <code>${address}</code>.</p>\n`);
  assert.equal(displayMarkdown(`正文${address}`), `<p>正文${address}</p>\n`);
  assert.equal(displayMarkdown('See &quot;mailto:reader@example.org&quot;'), '<p>See &quot;mailto:reader@example.org&quot;</p>\n');
  assert.equal(displayMarkdown('See <reader@localhost>.'), '<p>See <a href="mailto:reader@localhost">reader@localhost</a>.</p>\n');
  assert.equal(displayMarkdown('<mailto:reader@BÜCHER.de>'), '<p><a href="mailto:reader@xn--BCHER-2pa.de">mailto:reader@BÜCHER.de</a></p>\n');
  const longHost = 'mailto:reader@' + '例'.repeat(64) + '.中国';
  assert.equal(displayMarkdown(`<${longHost}>`), `<p><a href="${encodeURI(longHost)}">${longHost}</a></p>\n`);
  assert.equal(displayMarkdown(`H~${address}~O`), `<p>H<sub>${link}</sub>O</p>\n`);
  assert.equal(displayMarkdown(`H^(${address})^`), `<p>H<sup>(${link})</sup></p>\n`);
  assert.equal(displayMarkdown('ftp://example.org/path'), '<p><a href="ftp://example.org/path">ftp://example.org/path</a></p>\n');
  assert.equal(markdown(address), `<p>${address}</p>\n`);
});

test('published links and images keep literal backticks and respect code spanning the label', () => {
  const raw = '[笔记`原文](/archives "标题")';
  assert.ok(usesDisplayMarkdown(raw));
  assert.equal(displayMarkdown(raw), '<p><a href="/archives" title="标题">笔记`原文</a></p>\n');
  assert.equal(markdown(raw), '<p>[笔记`原文](/archives &quot;标题&quot;)</p>\n');
  assert.equal(displayMarkdown('![图`像](/cover.png)'), '<p><img src="/cover.png" alt="图`像"></p>\n');
  assert.equal(displayMarkdown('[a`b``](/) trailing ` c'), '<p>[a<code>b``](/) trailing </code> c</p>\n');
  assert.equal(displayMarkdown('[a`b``](/) trailing `` c'), '<p>[a`b<code>](/) trailing </code> c</p>\n');
  assert.equal(displayMarkdown(String.raw`[a\`b](/archives)`), '<p><a href="/archives">a`b</a></p>\n');
});

test('published email recognizes HTML declarations and keeps a trailing backtick outside the encoded host', () => {
  const declaration = 'This <!note@例子.中国> remains';
  assert.ok(usesDisplayMarkdown('This <!note> remains'));
  assert.equal(displayMarkdown(declaration), `<p>${declaration}</p>\n`);
  assert.equal(displayMarkdown('This <!person@example.org> remains'),
    '<p>This <a href="mailto:!person@example.org">!person@example.org</a> remains</p>\n');
  assert.equal(displayMarkdown('See `a`bc@例子.中国`'),
    '<p>See <code>a</code><a href="mailto:bc@xn--fsqu00a.xn--fiqs8s%60">bc@例子.中国`</a></p>\n');
});

test('published URLs inside superscripts and subscripts follow the source block link boundary', () => {
  const url = 'https://example.org/路径?item=1&sort=2';
  const link = '<a href="https://example.org/%E8%B7%AF%E5%BE%84?item=1&amp;sort=2">https://example.org/路径?item=1&amp;sort=2</a>';
  assert.equal(displayMarkdown(`H~${url}~O`), '<p>H<sub>https://example.org/路径?item=1&amp;sort=2</sub>O</p>\n');
  assert.equal(displayMarkdown(`H~(${url})~O`), `<p>H<sub>(${link})</sub>O</p>\n`);
  assert.equal(displayMarkdown(`X^<${url}>^`), `<p>X<sup>&lt;${link}&gt;</sup></p>\n`);
  assert.equal(displayMarkdown(`[X^(${url})^](/archives)`), '<p><a href="/archives">X<sup>(https://example.org/路径?item=1&amp;sort=2)</sup></a></p>\n');
  assert.equal(displayMarkdown('X^https://a.example.org,https://b.example.org^'),
    '<p>X<sup><a href="https://a.example.org">https://a.example.org</a>,<a href="https://b.example.org">https://b.example.org</a></sup></p>\n');
  assert.equal(displayMarkdown('X^(http://[::00001])^'), '<p>X<sup>(http://[::00001])</sup></p>\n');
  assert.equal(markdown(`H~(${url})~O`), '<p>H<sub>(https://example.org/路径?item=1&amp;sort=2)</sub>O</p>\n');
});

test('published single-column tables accept a divider without pipes', () => {
  const raw = '| 单列表 |\n---\n首行\n| 次行 |';
  assert.equal(markdown(raw), '<h2>| 单列表 |</h2>\n<p>首行<br>| 次行 |</p>\n');
  assert.match(displayMarkdown(raw), /^<table>\s*<thead>\s*<tr>\s*<th>单列表<\/th>[\s\S]*<td>首行<\/td>[\s\S]*<td>次行<\/td>[\s\S]*<\/table>\n$/u);
  const quote = '> | 单列 |\r\n> ---\r\n> 正文';
  assert.ok(usesDisplayMarkdown(quote));
  assert.match(displayMarkdown(quote), /^<blockquote>\n<table>[\s\S]*<th>单列<\/th>[\s\S]*<td>正文<\/td>[\s\S]*<\/blockquote>\n$/u);
  assert.match(displayMarkdown('- 标题 |\n  ---\n  正文'), /^<table>[\s\S]*<th>- 标题<\/th>[\s\S]*<td>正文<\/td>/u);
  assert.equal(displayMarkdown('标题\n---'), '<h2>标题</h2>\n');
  assert.equal(displayMarkdown('| 列 |\n-'), '<h2>| 列 |</h2>\n');
  assert.equal(displayMarkdown('| A | B |\n---'), '<h2>| A | B |</h2>\n');
});

test('published single-column tables can interrupt the preceding paragraph', () => {
  const raw = '表格前言\n| 单列表 |\n---\n首行\n| 次行 |';
  assert.equal(markdown(raw), '<h2>表格前言<br>| 单列表 |</h2>\n<p>首行<br>| 次行 |</p>\n');
  assert.match(displayMarkdown(raw), /^<p>表格前言<\/p>\n<table>[\s\S]*<th>单列表<\/th>[\s\S]*<td>首行<\/td>[\s\S]*<td>次行<\/td>/u);
  assert.match(displayMarkdown('> 引言\n> | 单列 |\n> ---\t\n> 正文'),
    /^<blockquote>\n<p>引言<\/p>\n<table>[\s\S]*<td>正文<\/td>[\s\S]*<\/blockquote>\n$/u);
  assert.match(displayMarkdown('- 引言\n  | 列 |\n  ---\n  正文'), /^<ul>\n<li>引言<table>[\s\S]*<\/li>\n<\/ul>\n$/u);
  assert.equal(displayMarkdown('引言\n| A | B |\n---'), '<h2>引言<br>| A | B |</h2>\n');
  assert.equal(displayMarkdown('第一行\n第二行\n---'), '<h2>第一行<br>第二行</h2>\n');
});

test('published indented list text stays in its paragraph and real code stays separate', () => {
  const raw = '- 列表正文\n      缩进续行\n  列表尾';
  assert.ok(usesDisplayMarkdown(raw));
  assert.equal(markdown(raw), '<ul>\n<li>列表正文<br>缩进续行<br><br>列表尾</li>\n</ul>\n');
  assert.equal(displayMarkdown(raw), '<ul>\n<li>列表正文<br>缩进续行<br>列表尾</li>\n</ul>\n');
  assert.equal(displayMarkdown('- **加粗\n      续行**\n  列表尾'), '<ul>\n<li><strong>加粗<br>续行</strong><br>列表尾</li>\n</ul>\n');
  assert.match(displayMarkdown('- 列表正文\n\n      独立代码\n  列表尾'), /<pre><code>独立代码\n<\/code><\/pre>/u);
  assert.match(displayMarkdown('- 列表正文\n      缩进续行\n\n  第二段'), /<p>列表正文<br>缩进续行<\/p>\n<p>第二段<\/p>/u);
});

test('published list code preserves trailing spaces after an indented paragraph continuation', () => {
  const raw = '1. First\n       continuation  \n\n       code one  \n       code two  \n\nAfter';
  assert.equal(markdown(raw), '<ol>\n<li>First<br>continuation<br><br>code one<br>code two</li>\n</ol>\n<p>After</p>\n');
  assert.equal(displayMarkdown(raw), '<ol>\n<li><p>First<br>continuation</p>\n<pre><code>code one  \ncode two  \n</code></pre>\n</li>\n</ol>\n<p>After</p>\n');
  assert.match(displayMarkdown('- > Intro\n  >\n  >     first  \n  >     >  \n  >     '),
    /<pre><code>first  \n&gt;  \n<\/code><\/pre>/u);
  const sameLine = '- >     a\u00a0';
  assert.ok(usesDisplayMarkdown(sameLine));
  assert.match(displayMarkdown(sameLine), /<pre><code>a\u00a0\n<\/code><\/pre>/u);
  assert.equal(displayMarkdown('- test\n      \u00a0run\n  afterwards'), '<ul>\n<li>test<br>\u00a0run<br>afterwards</li>\n</ul>\n');
});

test('published quotes resolve tabs before stripping list markers and retain literal tabs', () => {
  const raw = '> - \t引用代码\n\n引文之后';
  assert.ok(usesDisplayMarkdown(raw));
  assert.equal(markdown(raw), '<blockquote>\n<ul>\n<li>引用代码</li>\n</ul>\n</blockquote>\n<p>引文之后</p>\n');
  assert.match(displayMarkdown(raw), /<blockquote>\n<ul>\n<li><pre><code>引用代码\n<\/code><\/pre>/u);
  const paragraph = '1. > - 引文\n   >   \n   >   \t正文';
  assert.match(displayMarkdown(paragraph), /<p>引文<\/p>\n<p>正文<\/p>/u);
  assert.doesNotMatch(displayMarkdown(paragraph), /<pre>/u);
  const mixed = `普通  \r\n\r\n${raw.replaceAll('\n', '\r\n')}\r\n\r\n\`\`\`\r\n> \t真实制表符\r\n\`\`\``;
  assert.match(displayMarkdown(mixed), /^<p>普通<\/p>\n<blockquote>[\s\S]*?<code>引用代码\n<\/code>[\s\S]*?<code>&gt; \t真实制表符\n<\/code>/u);
  assert.equal(displayMarkdown('    > \t真实制表符'), '<pre><code>&gt; \t真实制表符\n</code></pre>\n');
});

test('published code fences recognize only matching closing markers and preserve the exact code', () => {
  const closed = '~~~\n围栏正文\t \n~~~\t\n\n围栏后续';
  assert.ok(usesDisplayMarkdown(closed));
  assert.equal(markdown(closed), '<pre><code>围栏正文\t \n~~~\t\n\n围栏后续\n</code></pre>\n');
  assert.equal(displayMarkdown(closed), '<pre><code>围栏正文\t \n</code></pre>\n<p>围栏后续</p>\n');
  assert.equal(displayMarkdown('```\ncode\n```~\ntext\n```'), '<pre><code>code\n```~\ntext\n</code></pre>\n');
  assert.match(displayMarkdown('- ```\n  one  \n  ```\u00a0\n\noutside'), /<pre><code>one  \n```\u00a0\n\n<\/code><\/pre>/u);
  assert.match(displayMarkdown('- ```\n  one  '), /<pre><code>one  <\/code><\/pre>/u);
  assert.match(displayMarkdown('- ```\n   \n   '), /<pre><code> \n<\/code><\/pre>/u);
});

test('published list text retains a nonbreaking space at the end of the item', () => {
  const raw = '- 尾部空格\u00a0\n\n空格之后';
  assert.ok(usesDisplayMarkdown(raw));
  assert.equal(markdown(raw), '<ul>\n<li>尾部空格</li>\n</ul>\n<p>\u00a0</p>\n<p>空格之后</p>\n');
  assert.equal(displayMarkdown(raw), '<ul>\n<li>尾部空格\u00a0</li>\n</ul>\n<p>空格之后</p>\n');
});

test('published nested fences preserve literal tabs without changing neighboring space indentation', () => {
  const raw = '> - ```text\n>   \t嵌套代码\n>   ```';
  assert.ok(usesDisplayMarkdown(raw));
  assert.match(markdown(raw), /<code class="language-text"> {4}嵌套代码\n<\/code>/u);
  assert.match(displayMarkdown(raw), /<code class="language-text">\t嵌套代码\n<\/code>/u);
  const siblings = '- ```\n  \t同一行\n  ```\n- ```\n      同一行\n  ```';
  const content = [...displayMarkdown(siblings).matchAll(/<pre><code>([^<]*)<\/code><\/pre>/gu)];
  assert.deepEqual(content.map(match => match[1]), ['\t同一行\n', '    同一行\n']);
  assert.match(displayMarkdown('> >  ```\n> > \tx\n> >  ```'), /<pre><code> x\n<\/code><\/pre>/u);
});

test('published list fences end before outdented prose and keep later link definitions', () => {
  const raw = '-  ```\n    围栏内\n  围栏外\n\n[链接]: /example\n\n[链接]';
  assert.match(markdown(raw), /<pre><code> 围栏内\n {2}围栏外\n<\/code>/u);
  assert.equal(displayMarkdown(raw),
    '<ul>\n<li><pre><code> 围栏内\n</code></pre>\n</li>\n</ul>\n<p>围栏外</p>\n<p><a href="/example">链接</a></p>\n');
});

test('published fences after a list continuation keep their own source rows', () => {
  const raw = '- intro\n      continuation\n    continuation\n  \n  ```text\n  \tx\n  ```\n  \n  ```text\n      x\n  ```';
  assert.ok(usesDisplayMarkdown(raw));
  assert.match(markdown(raw), /<code class="language-text"> {2}x\n<\/code>/u);
  assert.equal(displayMarkdown(raw), '<ul>\n<li><p>intro<br>continuation<br>continuation</p>\n' +
    '<pre><code class="language-text">\tx\n</code></pre>\n<pre><code class="language-text">    x\n</code></pre>\n</li>\n</ul>\n');
});

test('published fences account for a tab partly consumed by list indentation', () => {
  const raw = '- > -  ```text\n  >   \tx\n  >    ```\n  >   \n  >    ```text\n  >       x\n  >    ```';
  const code = [...displayMarkdown(raw).matchAll(/<pre><code class="language-text">([^<]*)<\/code><\/pre>/gu)];
  assert.deepEqual(code.map(match => match[1]), [' x\n', '   x\n']);
});
