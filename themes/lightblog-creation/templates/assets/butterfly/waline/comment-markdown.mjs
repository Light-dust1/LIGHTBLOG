const scriptTags = {'~': 'sub', '^': 'sup'};
const unescapedSpace = /(?:^|[^\\])(?:\\\\)*\s/u;
const escapedCharacter = /\\([ !"#$%&'()*+,./:;<=>?@[\]\\^_`{|}~-])/gu;
const htmlEntities = {'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'};

function literalInlineLength(source, lexer) {
  const {tokenizer} = lexer;
  switch (source[0]) {
    case '\\':
      return tokenizer.escape(source)?.raw.length || (source[1] === ' ' ? 2 : 1);
    case '`':
      return tokenizer.codespan(source)?.raw.length || 1;
    case '[':
    case '!': {
      const state = {...lexer.state};
      const token = tokenizer.link(source) || tokenizer.reflink(source, lexer.tokens.links);
      Object.assign(lexer.state, state);
      return token?.raw.length || 1;
    }
    case '<':
      return (tokenizer.rules.inline.autolink.exec(source) || tokenizer.rules.inline.tag.exec(source))?.[0].length || 1;
    default:
      return 1;
  }
}

function enclosedText(source, lexer) {
  const marker = source[0];
  for (let end = 1; end < source.length;) {
    if (source[end] === marker) {
      const text = source.slice(1, end);
      if (!text || unescapedSpace.test(text)) return;
      return {type: 'scriptText', tag: scriptTags[marker], raw: source.slice(0, end + 1),
        text: text.replace(escapedCharacter, '$1')};
    }
    end += literalInlineLength(source.slice(end), lexer);
  }
}

const whitespace = /[\p{Zs}\t\n\f\r\v]/u;
const punctuation = /[\p{P}\p{S}]/u;
const possibleCloser = /[^!\p{Zs}\t\n\f\r\v]!!/u;

function spoilerDelimiters(source, start, previousRaw = '') {
  let end = start;
  while (source[end] === '!') end++;
  const before = start ? source.slice(Math.max(0, start - 2), start) : previousRaw.slice(-2);
  const left = before.match(/.$/su)?.[0] || ' ';
  const right = source.slice(end, end + 2).match(/^./su)?.[0] || ' ';
  return {
    end,
    count: Math.floor((end - start) / 2),
    odd: (end - start) % 2,
    opens: !whitespace.test(right) && (!punctuation.test(right) || whitespace.test(left) || punctuation.test(left)),
    closes: !whitespace.test(left) && (!punctuation.test(left) || whitespace.test(right) || punctuation.test(right)),
  };
}

function spoilerToken(source, lexer, previous) {
  const first = spoilerDelimiters(source, 0, previous);
  let depth = first.count;
  let matched;
  if (first.opens && possibleCloser.test(source.slice(first.end))) {
    for (let index = first.end; index < source.length;) {
      if (!source.startsWith('!!', index)) {
        index += literalInlineLength(source.slice(index), lexer);
        continue;
      }
      const run = spoilerDelimiters(source, index);
      const closed = run.closes ? Math.min(run.count, depth) : 0;
      depth -= closed;
      if (closed && depth < first.count && (!matched || depth < matched.unclosed)) {
        const nesting = Math.min(closed, first.count - depth);
        matched = {start: first.odd + depth * 2, unclosed: depth, index, closed, nesting, odd: run.odd,
          end: index + run.odd + closed * 2};
        if (!depth) break;
      }
      if (run.opens) depth += run.count - closed;
      index = run.end;
    }
  }
  if (!matched) return {type: 'spoilerText', raw: source.slice(0, first.end)};
  // In an odd closing run, move the unmatched marker after the paired spans.
  const inner = source.slice(matched.start + matched.nesting * 2, matched.index)
    + '!!'.repeat(matched.closed - matched.nesting);
  return {type: 'spoilerText', raw: source.slice(0, matched.end), prefix: source.slice(0, matched.start),
    suffix: matched.odd ? '!' : '', nesting: matched.nesting, tokens: lexer.inlineTokens(inner)};
}

const publicationSpoilers = {
  extensions: [{
    name: 'spoilerText',
    level: 'inline',
    start: source => source.indexOf('!!'),
    tokenizer(source, tokens) {
      if (source.startsWith('!!') && !this.lexer.state.inRawBlock) {
        return spoilerToken(source, this.lexer, tokens.at(-1)?.raw);
      }
    },
    renderer({raw, prefix, suffix, nesting, tokens}) {
      if (!tokens) return raw;
      const opened = '<span class="spoiler" tabindex="-1">'.repeat(nesting);
      return prefix + opened + this.parser.parseInline(tokens) + '</span>'.repeat(nesting) + suffix;
    },
  }],
};

const publicationScripts = {
  extensions: [{
    name: 'scriptText',
    level: 'inline',
    start: source => source.search(/[~^]/u),
    tokenizer(source, tokens) {
      const marker = source[0];
      if (!Object.hasOwn(scriptTags, marker)) return;
      const previous = tokens.at(-1);
      if (marker === '~' && (source[1] === '~' || (previous?.type === 'text' && previous.raw.endsWith('~')))) return;
      return enclosedText(source, this.lexer);
    },
    renderer({tag, text}) {
      return `<${tag}>${text.replace(/[&<>"]/gu, char => htmlEntities[char])}</${tag}>`;
    },
  }],
  tokenizer: {
    // Waline uses single tildes for subscripts and double tildes for strike-through.
    del(source) {
      if (source.startsWith('~~')) return false;
    },
  },
  renderer: {
    del({tokens}) {
      return `<s>${this.parser.parseInline(tokens)}</s>`;
    },
  },
};

export function createCommentMarkdown(MarkdownParser, mathExtensions, renderMath) {
  const stored = new MarkdownParser({breaks: true}, publicationScripts);
  const displayed = new MarkdownParser({breaks: true}, publicationScripts, publicationSpoilers,
    {extensions: mathExtensions(renderMath)});
  return {
    markdown: raw => stored.parse(raw),
    displayMarkdown: raw => displayed.parse(raw),
  };
}
