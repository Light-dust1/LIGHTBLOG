const scriptTags = {'~': 'sub', '^': 'sup'};
const unescapedSpace = /(?:^|[^\\])(?:\\\\)*\s/u;
const escapedCharacter = /\\([ !"#$%&'()*+,./:;<=>?@[\]\\^_`{|}~-])/gu;
const htmlEntities = {'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'};

function enclosedText(source, lexer) {
  const marker = source[0];
  const {tokenizer} = lexer;
  for (let end = 1; end < source.length;) {
    if (source[end] === marker) {
      const text = source.slice(1, end);
      if (!text || unescapedSpace.test(text)) return;
      return {type: 'scriptText', tag: scriptTags[marker], raw: source.slice(0, end + 1),
        text: text.replace(escapedCharacter, '$1')};
    }
    const tail = source.slice(end);
    let token;
    switch (tail[0]) {
      case '\\':
        token = tokenizer.escape(tail);
        if (!token && tail[1] === ' ') {
          end += 2;
          continue;
        }
        break;
      case '`':
        token = tokenizer.codespan(tail);
        break;
      case '[':
      case '!': {
        const state = {...lexer.state};
        token = tokenizer.link(tail) || tokenizer.reflink(tail, lexer.tokens.links);
        Object.assign(lexer.state, state);
        break;
      }
      case '<':
        end += (tokenizer.rules.inline.autolink.exec(tail) || tokenizer.rules.inline.tag.exec(tail))?.[0].length || 1;
        continue;
    }
    end += token?.raw.length || 1;
  }
}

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
  const displayed = new MarkdownParser({breaks: true}, publicationScripts, {extensions: mathExtensions(renderMath)});
  return {
    markdown: raw => stored.parse(raw),
    markdownWithMath: raw => displayed.parse(raw),
  };
}
