const version = new URL(import.meta.url).search;
const [emoji, links] = await Promise.all([
  import(new URL('comment-emoji.mjs' + version, import.meta.url)),
  import(new URL('comment-links.mjs' + version, import.meta.url)),
]);
const {hasCommentEmoji, splitCommentEmoji} = emoji;
const {
  hasPublishedEmails, hasPublishedLinkSyntax, hasPublishedScriptLink, publishedWebLinks, splitPublishedEmails, splitPublishedScriptLinks,
} = links;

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
const pairedDelimiters = {
  '!': {pair: '!!', open: '<span class="spoiler" tabindex="-1">', close: '</span>',
    possibleCloser: /[^!\p{Zs}\t\n\f\r\v]!!/u},
  '~': {pair: '~~', open: '<s>', close: '</s>', possibleCloser: /[^~\p{Zs}\t\n\f\r\v]~~/u},
};

function delimiters(source, start, marker, previousRaw = '') {
  let end = start;
  while (source[end] === marker) end++;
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

function pairedToken(source, lexer, previous, syntax) {
  const marker = source[0];
  const first = delimiters(source, 0, marker, previous);
  let depth = first.count;
  let matched;
  if (first.opens && syntax.possibleCloser.test(source.slice(first.end))) {
    for (let index = first.end; index < source.length;) {
      if (!source.startsWith(syntax.pair, index)) {
        index += literalInlineLength(source.slice(index), lexer);
        continue;
      }
      const run = delimiters(source, index, marker);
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
  if (!matched) return {type: 'pairedText', raw: source.slice(0, first.end)};
  // Markdown-it moves any unmatched marker after the closing tags of its run.
  const inner = source.slice(matched.start + matched.nesting * 2, matched.index)
    + syntax.pair.repeat(matched.closed - matched.nesting);
  return {type: 'pairedText', syntax, raw: source.slice(0, matched.end), prefix: source.slice(0, matched.start),
    suffix: matched.odd ? marker : '', nesting: matched.nesting, tokens: lexer.inlineTokens(inner)};
}

const publicationPairs = {
  extensions: [{
    name: 'pairedText',
    level: 'inline',
    start: source => source.search(/!!|~~/u),
    tokenizer(source, tokens) {
      const syntax = pairedDelimiters[source[0]];
      if (syntax && source.startsWith(syntax.pair) && !this.lexer.state.inRawBlock) {
        return pairedToken(source, this.lexer, tokens.at(-1)?.raw, syntax);
      }
    },
    renderer({raw, prefix, suffix, nesting, syntax, tokens}) {
      if (!tokens) return raw;
      return prefix + syntax.open.repeat(nesting) + this.parser.parseInline(tokens) + syntax.close.repeat(nesting) + suffix;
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
    renderer({tag, text, tokens}) {
      if (tokens) return `<${tag}>${this.parser.parseInline(tokens)}</${tag}>`;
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

const listMarkdown = /\[[ xX]\] +\S|\b\d{1,9}[.)][ \t]+|<ol(?=[\s>])/iu;
const numberedLine = /\n[ \t>]*\d{1,9}[.)](?=[ \t]|\n|$)/u;
const literalLists = {
  tokenizer: {
    list(source) {
      // Keep table and link parsing enabled while parsing list markers as ordinary Markdown.
      const tokenizer = Object.create(this);
      tokenizer.options = {...this.options, gfm: false};
      return Object.getPrototypeOf(this).list.call(tokenizer, source);
    },
  },
};

const orderedContinuation = {
  tokenizer: {
    text(source) {
      const nextLine = source.indexOf('\n') + 1;
      const continues = /^ {0,3}(?:(?!0{0,8}1[.)])\d{1,9}[.)](?=[ \t]|\n|$)|0{0,8}1[.)](?=[ \t]*(?:\n|$)))/u;
      if (this.lexer.state.top || !nextLine || !continues.test(source.slice(nextLine))) return false;
      const paragraph = this.rules.block.paragraph.exec(source)?.[1];
      if (!paragraph) return false;
      // A zero-padded 1 can interrupt a paragraph just like 1. Leave math blocks for their tokenizer.
      const boundary = paragraph.search(/\n {0,3}(?:0{1,8}1[.)][ \t]+\S|\$\$)/u);
      const text = boundary < 0 ? paragraph : paragraph.slice(0, boundary);
      if (text.length <= nextLine) return false;
      return {type: 'text', raw: text, text, tokens: this.lexer.inline(text)};
    },
  },
};

function hasIndentedListContinuation(raw) {
  return /^[ \t>]*(?:[-+*]|\d{1,9}[.)])[ \t][ \t>]*(?: {4}|\t)\S/mu.test(raw) ||
    /^[ \t>]*(?:[-+*]|\d{1,9}[.)])[ \t]/mu.test(raw) && /^[ \t>]*(?: {4}|\t)\S/mu.test(raw);
}

const quotedIndentationTab = /^( {0,3}(?:(?:[-+*]|\d{1,9}[.)]) {1,4})?>(?: {0,4}(?:[-+*]|\d{1,9}[.)]))? {0,4})\t(?=[^\s>])/mu;
const quotedIndentationTabs = new RegExp(quotedIndentationTab.source, 'gmu');
const literalBlockSyntax = /[`<]|~{3}/u;

function expandQuotedIndentation(source) {
  return source.replace(quotedIndentationTabs, (_, beforeTab) => beforeTab + ' '.repeat(4 - beforeTab.length % 4));
}

function normalizeQuotedIndentation(raw, parser) {
  if (!quotedIndentationTab.test(raw)) return raw;
  // Count columns before Marked removes the outer quote or list marker.
  if (!literalBlockSyntax.test(raw)) return expandQuotedIndentation(raw);

  // Preserve literal tabs in code and HTML, even when other blocks in the comment contain quotes.
  const source = raw.replace(/\r\n?/gu, '\n');
  const blocks = parser.lexer(source);
  if (blocks.map(block => block.raw).join('') !== source) return raw;
  return blocks.map(({type, raw}) => {
    if ((type === 'blockquote' || type === 'list') && !literalBlockSyntax.test(raw)) return expandQuotedIndentation(raw);
    return raw;
  }).join('');
}

function readIndentation(text, indentation, column = 0) {
  let index = 0;
  let columns = 0;
  while (columns < indentation && (text[index] === ' ' || text[index] === '\t')) {
    columns += text[index] === '\t' ? 4 - (column + columns) % 4 : 1;
    index++;
  }
  return {index, columns};
}

function removeCodeIndentation(line, indentation) {
  const {index, columns} = readIndentation(line, indentation);
  return ' '.repeat(Math.max(0, columns - indentation)) + line.slice(index);
}

const publishedFences = {
  tokenizer: {
    fences(source) {
      const opener = /^( {0,3})(`{3,}|~{3,})([^\n]*)(?:\n|$)/u.exec(source);
      if (!opener) return false;
      const [opening, margin, marker, info] = opener;
      if (marker[0] === '`' && info.includes('`')) return false;

      const tail = source.slice(opening.length);
      const closers = /^ {0,3}(`{3,}|~{3,})[ \t]*$/gmu;
      let closing;
      for (const match of tail.matchAll(closers)) {
        if (!match[1].startsWith(marker)) continue;
        closing = match;
        break;
      }
      const raw = closing ? source.slice(0, opening.length + closing.index + closing[0].length) : source;
      const text = closing ? tail.slice(0, closing.index) : tail;
      const indentation = margin.length;
      const content = indentation ? text.split('\n').map(line => removeCodeIndentation(line, indentation)).join('\n') : text;
      const lang = info.trim().replace(this.rules.inline.anyPunctuation, '$1');
      return {type: 'code', raw, text: content, lang, publishedFence: {closing: closing?.[0], indentation, hasBody: tail.length > 0}};
    },
  },
  renderer: {
    code(token) {
      if (!token.publishedFence) return false;
      const language = token.lang.match(/\S+/u)?.[0];
      const escapedLanguage = language?.replace(/[<>"]|&(?!(?:#\d{1,7}|#[xX][a-f\d]{1,6}|\w+);)/giu, char => htmlEntities[char]);
      const attribute = language ? ` class="language-${escapedLanguage}"` : '';
      const text = token.text.replace(/[&<>"]/gu, char => htmlEntities[char]);
      return `<pre><code${attribute}>${text}</code></pre>\n`;
    },
  },
};

const listMarker = /^( {0,3}(?:[-+*]|\d{1,9}[.)]))(?=[ \t\n]|$)([ \t]*)/u;

function listItemIndentation(raw, base = 0) {
  const marker = listMarker.exec(raw);
  if (!marker) return 0;
  const [, bullet, padding] = marker;
  const {columns: width} = readIndentation(padding, Infinity, base + bullet.length);
  return bullet.length + (width >= 1 && width <= 4 ? width : 1);
}

function restoreListFence(token, trailing, breaks, listIndentation, quoteDepth, markerOnly) {
  const {closing, indentation, hasBody} = token.publishedFence;
  if (closing) {
    // A non-ASCII space makes a possible closing fence part of the code instead.
    if (!/[^ \t]/u.test(trailing)) return false;
    token.text += removeCodeIndentation(closing, indentation) + trailing;
    token.publishedFence.closing = undefined;
  } else if (hasBody && !markerOnly) {
    token.text += trailing;
  }
  const lines = breaks.match(/^[ \t]*\n/gmu) ?? [];
  // When the list ends at the opening marker, the first newline ends that marker.
  if (!hasBody && !closing) lines.shift();
  for (const line of quoteDepth ? lines.slice(0, 1) : lines) {
    token.text += removeCodeIndentation(line, listIndentation + indentation);
  }
  return hasBody || Boolean(closing);
}

const hasLeadingTab = /^[ \t]*\t/u;

function stripIndentationFromLine(row, indentation) {
  const {index, columns} = readIndentation(row.text, indentation, row.column);
  const removed = Math.min(indentation, columns);
  return {column: row.column + removed, offset: row.offset + removed,
    tabIndentation: row.tabIndentation || hasLeadingTab.test(row.text),
    text: ' '.repeat(Math.max(0, columns - indentation)) + row.text.slice(index)};
}

const lineCount = raw => raw.split('\n').length;
const withoutIndent = text => text.replace(/^[ \t]*/u, '');
const tokenSource = token => (token.sourcePrefix ?? '') + token.raw;

function restoreFenceTabs(block, rows) {
  if (!rows[0] || withoutIndent(rows[0].text) !== withoutIndent(block.raw.split('\n')[0])) return;
  const source = block.text.split('\n');
  const bodyLength = lineCount(block.raw) - 1 - Number(Boolean(block.publishedFence.closing));
  for (let index = 0; index < Math.min(source.length, bodyLength); index++) {
    const row = rows[index + 1];
    if (!row || !(row.tabIndentation || hasLeadingTab.test(row.text))) continue;
    const original = stripIndentationFromLine(row, block.publishedFence.indentation).text;
    if (withoutIndent(original) === withoutIndent(source[index])) source[index] = original;
  }
  block.text = source.join('\n');
}

function restoreFenceContainer(block, rows) {
  if (block.publishedFence) {
    restoreFenceTabs(block, rows);
    return;
  }
  if (block.type === 'blockquote') {
    const content = rows.map(row => {
      const marker = /^ {0,3}>/u.exec(row.text)?.[0];
      if (!marker) return row;
      const next = row.text[marker.length];
      const hasPadding = next === ' ' || next === '\t';
      const consumesPadding = next === ' ' || next === '\t' && (row.column + marker.length) % 4 === 3;
      // Markdown-it restarts the tab offset at each quote using indentation since its parent quote.
      return {text: row.text.slice(marker.length + Number(consumesPadding)),
        column: row.offset + marker.length + Number(hasPadding), offset: 0,
        tabIndentation: row.tabIndentation || next === '\t'};
    });
    restoreFenceChildren(block.tokens, content, block.text);
  } else if (block.type === 'list') {
    let offset = 0;
    for (const item of block.items) {
      const count = lineCount(item.raw);
      const source = rows.slice(offset, offset + count);
      offset += count - 1;
      const marker = listMarker.exec(source[0]?.text ?? '')?.[1];
      if (!marker) continue;
      const indentation = listItemIndentation(source[0].text, source[0].column);
      const [first, ...continuation] = source;
      const firstContent = stripIndentationFromLine({text: first.text.slice(marker.length),
        column: first.column + marker.length, offset: first.offset + marker.length,
        tabIndentation: first.tabIndentation}, indentation - marker.length);
      const content = [firstContent, ...continuation.map(row => stripIndentationFromLine(row, indentation))];
      restoreFenceChildren(item.tokens, content, item.text);
    }
  }
}

function matchesContainerSource(tokens, text) {
  return tokens.map(tokenSource).join('').trimEnd() === text.trimEnd();
}

function restoreFenceChildren(tokens, rows, text) {
  // Verify positions before replacing leading whitespace in a code token.
  if (!matchesContainerSource(tokens, text)) return;
  let offset = 0;
  for (const block of tokens) {
    const count = lineCount(tokenSource(block));
    restoreFenceContainer(block, rows.slice(offset, offset + count));
    offset += count - 1;
  }
}

const sourceFenceTabs = {
  hooks: {
    processAllTokens(tokens) {
      for (const block of tokens) {
        if ((block.type === 'blockquote' || block.type === 'list') && block.raw.includes('\t')) {
          restoreFenceContainer(block, block.raw.split('\n').map(text => ({text, column: 0, offset: 0})));
        }
      }
      return tokens;
    },
  },
};

function outdentedFenceLine(list) {
  let itemOffset = 0;
  for (const item of list.items) {
    if (item.tokens.some(token => token.publishedFence) && matchesContainerSource(item.tokens, item.text)) {
      const rows = item.raw.split('\n');
      const indentation = listItemIndentation(item.raw);
      let rowOffset = 0;
      for (const token of item.tokens) {
        const consumed = lineCount(tokenSource(token));
        if (token.publishedFence) {
          const end = rowOffset + consumed - Number(token.raw.endsWith('\n'));
          for (let lineIndex = rowOffset + 1; lineIndex < end; lineIndex++) {
            const line = rows[lineIndex];
            if (!line || /^[ \t]*$/u.test(line)) continue;
            if (readIndentation(line, indentation).columns < indentation) {
              return itemOffset + rows.slice(0, lineIndex).join('\n').length + 1;
            }
          }
        }
        rowOffset += consumed - 1;
      }
    }
    itemOffset += item.raw.length;
  }
}

function tokenizePublishedList(source) {
  const {lexer} = this;
  const {state, inlineQueue, tokens} = lexer;
  const stateBefore = {...state};
  const queued = inlineQueue.length;
  const linksBefore = new Set(Object.keys(tokens.links));
  const list = literalLists.tokenizer.list.call(this, source);
  if (!list) return;
  const cutoff = outdentedFenceLine(list);
  if (cutoff === undefined || cutoff >= list.raw.length) return list;
  // Outdented prose cannot continue a fence. Discard the first pass before lexing the shorter list.
  inlineQueue.length = queued;
  for (const tag of Object.keys(tokens.links)) {
    if (!linksBefore.has(tag)) delete tokens.links[tag];
  }
  Object.assign(state, stateBefore);
  return literalLists.tokenizer.list.call(this, source.slice(0, cutoff));
}

const publishedListContinuation = {
  tokenizer: {
    list(source) {
      if (!this.rules.block.list.test(source)) return;
      const list = tokenizePublishedList.call(this, source);
      if (!list) return;
      const tail = source.slice(list.raw.length);
      const trailing = /^[^\S\n]*(?=\n|$)/u.exec(tail)?.[0];
      if (trailing === undefined || !tail) return list;

      // Marked trims the final item before parsing it. Recover text that belongs inside the list.
      let last = list;
      let quoteDepth = 0;
      let listIndentation = 0;
      while (last?.type === 'list' || last?.type === 'blockquote') {
        if (last.type === 'blockquote') {
          quoteDepth++;
          last = last.tokens.at(-1);
        } else {
          const item = last.items.at(-1);
          listIndentation += listItemIndentation(item.raw);
          last = item.tokens.at(-1);
        }
      }
      const lastLine = list.raw.slice(list.raw.lastIndexOf('\n') + 1);
      const markerOnly = /^[ \t>]*$/u.test(lastLine) && lastLine.replace(/[^>]/gu, '').length <= quoteDepth;
      if (last?.publishedFence) {
        const breaks = tail.slice(trailing.length).match(/^(?:\n[ \t]*)+/u)?.[0] ?? '';
        if (restoreListFence(last, trailing, breaks, listIndentation, quoteDepth, markerOnly)) list.raw += trailing;
        return list;
      }
      if (!trailing || markerOnly) return list;
      if (last?.type === 'code' && last.codeBlockStyle === 'indented') {
        last.text = last.text.replace(/\n$/u, '') + trailing;
      } else if ((last?.type === 'text' || last?.type === 'paragraph') && /[^ \t]/u.test(trailing)) {
        const pending = this.lexer.inlineQueue.at(-1);
        if (pending?.tokens !== last.tokens) return list;
        last.text += trailing;
        pending.src = last.text;
      } else return list;

      list.raw += trailing;
      return list;
    },
  },
  extensions: [{
    name: 'indentedListContinuation',
    level: 'block',
    tokenizer(source, tokens) {
      const previous = tokens.at(-1);
      if (this.lexer.state.top || previous?.type !== 'text' || !previous.raw.endsWith('\n') || previous.raw.endsWith('\n\n')) return;
      if (!/^(?: {4}| {0,3}\t)/u.test(source)) return;
      const code = this.lexer.tokenizer.code(source);
      if (!code) return;

      // Leave the entire blank line for the lexer so code after it can start a new block.
      let raw = code.raw;
      const blank = raw.search(/\n[ \t]*\n/u);
      if (blank >= 0) raw = raw.slice(0, blank);
      else if (raw.endsWith('\n') && /^[ \t]*\n/u.test(source.slice(raw.length))) raw = raw.slice(0, -1);

      // Reuse the pending inline parse so emphasis can span the original and continued lines.
      const inline = this.lexer.inlineQueue.at(-1);
      if (!inline || inline.tokens !== previous.tokens) return;
      const continued = raw.replace(/\n$/u, '').replace(/^[ \t]+/gmu, '');
      const text = `${previous.text}\n${continued}`;
      tokens.pop();
      inline.src = text;
      // The lexer advances by raw alone. Keep the already consumed prefix for locating later blocks.
      return {type: 'text', raw, text, tokens: previous.tokens, sourcePrefix: tokenSource(previous)};
    },
  }],
};

const borderlessTable = /^( {0,3}(?![ \t])[^\n]*\|[^\n]*\n)( {0,3}:?-+:?[ \t]*)(?=\n|$)/u;
const borderlessTableLines = new RegExp(borderlessTable.source, 'gmu');
const hasBorderlessTable = /\|[^\n]*\r?\n[ >\t]*:?-+:?[ \t]*(?=\r?\n|$)/u;

function isSingleColumnTable(match) {
  if (!match || match[2].trim() === '-') return false;
  const header = match[1].trim();
  if (header === '|') return false;
  for (let index = 1; index < header.length - 1; index++) {
    if (header[index] === '|' && header[index - 1] !== '\\') return false;
  }
  return true;
}

const publishedTables = {
  tokenizer: {
    lheading(source) {
      if (!source.includes('|')) return false;
      const heading = this.rules.block.lheading.exec(source);
      const startOfHeader = heading ? heading[1].lastIndexOf('\n') + 1 : 0;
      if (!startOfHeader || !isSingleColumnTable(borderlessTable.exec(source.slice(startOfHeader)))) return false;

      // The last line of a multiline heading is actually the header of the next table.
      const raw = source.slice(0, startOfHeader);
      const text = raw.slice(0, -1);
      const type = this.lexer.state.top ? 'paragraph' : 'text';
      return {type, raw, text, tokens: this.lexer.inline(text)};
    },
  },
  extensions: [{
    name: 'borderlessCommentTable',
    level: 'block',
    start(source) {
      for (const match of source.matchAll(borderlessTableLines)) {
        if (match.index > 0 && isSingleColumnTable(match)) return match.index;
      }
    },
    tokenizer(source) {
      const match = borderlessTable.exec(source);
      if (!isSingleColumnTable(match)) return;
      const [raw, header, divider] = match;
      const cell = divider.trim();
      // Marked needs pipes in the divider. Pass a framed divider to its regular table tokenizer.
      const framed = `${header}|${cell}|${source.slice(raw.length)}`;
      const table = this.lexer.tokenizer.table(framed);
      if (!table) return;
      table.raw = source.slice(0, table.raw.length - (framed.length - source.length));
      return table;
    },
  }],
};

export function createCommentMarkdown(MarkdownParser, mathExtensions, renderMath) {
  const previous = new MarkdownParser({breaks: true}, publicationScripts);
  const previousNumbered = new MarkdownParser({breaks: true}, publicationScripts, literalLists);
  const stored = new MarkdownParser({breaks: true}, publicationScripts, literalLists, orderedContinuation);
  const displayed = new MarkdownParser({breaks: true}, publicationScripts, publicationPairs, literalLists, orderedContinuation,
    publishedListContinuation, publishedFences, publishedTables, publishedWebLinks, sourceFenceTabs,
    {extensions: mathExtensions(renderMath), walkTokens: applyPublicationTypography});
  return {
    usesDisplayMarkdown: raw => /(?:^[ \t]|[^\S\n]$)/mu.test(raw) || quotedIndentationTab.test(raw) || hasIndentedListContinuation(raw) ||
      /^[ \t>]*(?:(?:[-+*]|\d{1,9}[.)])[ \t>]+)*(?:`{3,}|~{3,})/mu.test(raw) ||
      hasBorderlessTable.test(raw) || listMarkdown.test(raw) || numberedLine.test(raw) ||
      /[$~^'"]|!!|\((?:c|r|tm)\)/iu.test(raw) || rarePunctuation.test(raw) || hasCommentEmoji(raw) || hasPublishedLinkSyntax(raw),
    previousListMarkdown: raw => listMarkdown.test(raw) ? previous.parse(raw) : undefined,
    previousNumberedMarkdown: raw => numberedLine.test(raw) ? previousNumbered.parse(raw) : undefined,
    markdown: raw => stored.parse(raw),
    displayMarkdown: raw => displayed.parse(normalizeQuotedIndentation(raw, displayed)),
  };
}

const abbreviations = {c: '©', r: '®', tm: '™'};
const rarePunctuation = /\+-|\.\.|\?{4}|!{4}|,,|--/;

function replacePunctuation(text) {
  const expanded = text.replace(/\((c|r|tm)\)/gi, (_, abbreviation) => abbreviations[abbreviation.toLowerCase()]);
  if (!rarePunctuation.test(expanded)) return expanded;
  return expanded.replace(/\+-/g, '±').replace(/\.{2,}/g, '…').replace(/([?!])…/g, '$1..')
    .replace(/([?!]){4,}/g, '$1$1$1').replace(/,{2,}/g, ',')
    .replace(/(^|[^-])---(?=[^-]|$)/g, '$1—').replace(/(^|\s)--(?=\s|$)/g, '$1–')
    .replace(/(^|[^-\s])--(?=[^-\s]|$)/g, '$1–');
}

function applyPublicationTypography(block) {
  if (block.type === 'table') {
    for (const cell of [...block.header, ...block.rows.flat()]) formatInlineTypography(cell.tokens, cell.text);
  } else if (['paragraph', 'heading', 'text'].includes(block.type) && block.tokens) {
    const first = block.tokens[0];
    if (first?.type === 'text' && !first.escaped) {
      const leading = /^[ \t]+/u.exec(first.raw)?.[0];
      if (leading && first.text.startsWith(leading)) first.text = first.text.slice(leading.length);
    }
    const last = block.tokens.at(-1);
    if (last?.type === 'text' && !last.escaped) {
      const trailing = /[ \t\n]+$/u.exec(last.raw)?.[0];
      if (trailing && last.text.endsWith(trailing)) last.text = last.text.slice(0, -trailing.length);
    }
    formatInlineTypography(block.tokens, block.text);
  }
}

function formatInlineTypography(tokens, source) {
  // The reference checks the source block before scanning its decoded text for quotes.
  const smartQuotes = /['"]/u.test(source);
  const emailLinks = hasPublishedEmails(source);
  const nodes = [];
  const fields = [];
  let rawTag;
  let scriptLinks;

  function plainText(token) {
    return token?.type === 'text' && !token.escaped && !token.tokens;
  }

  function visitText(token, level, insideScript = token.type === 'scriptText') {
    const automaticLink = token.autolink === true;
    const depth = level + (token.type === 'scriptText' || automaticLink ? 1 : 0);
    // Waline applies smart quotes to link labels and skips punctuation replacements there.
    const lines = token.text.split('\n').map(line => {
      const parts = automaticLink ? [{text: line}] : splitCommentEmoji(line, !insideScript);
      return parts.map(({text, literal}) => ({
        level: depth, text: automaticLink || literal ? text : replacePunctuation(text),
        changes: literal || !smartQuotes ? undefined : [],
      }));
    });
    for (const [index, parts] of lines.entries()) {
      if (index) nodes.push({level: depth, boundary: true});
      for (const part of parts) nodes.push(part);
    }
    fields.push({token, lines});
    if (depth !== level) nodes.push({level});
  }

  function visit(items, level, insideLink = false) {
    // The paired-delimiter tokenizer keeps unmatched runs separate from surrounding text.
    if (items.some(token => token.type === 'pairedText' && !token.tokens)) {
      let position = 0;
      for (const token of items) {
        if (token.type === 'pairedText' && !token.tokens) {
          token.type = 'text';
          token.text = token.raw;
        }
        const preceding = items[position - 1];
        if (plainText(preceding) && plainText(token)) {
          preceding.text += token.text;
          preceding.raw += token.raw;
        } else {
          items[position++] = token;
        }
      }
      items.length = position;
    }
    let htmlLink = false;
    for (let index = 0; index < items.length; index++) {
      const token = items[index];
      if (token.type === 'html') {
        if (/^<\/?a(?=[\s>])/iu.test(token.raw)) htmlLink = token.inLink;
        if (!token.inRawBlock) rawTag = undefined;
        else rawTag ??= /^<(pre|code|kbd|script)(?=[\s>])/i.exec(token.raw)?.[1].toLowerCase();
      }
      const codeText = token.type === 'text' && token.escaped && rawTag && rawTag !== 'script';
      if (plainText(token) || codeText || token.type === 'scriptText') {
        let pieces;
        if (!insideLink && !htmlLink) {
          if (token.type === 'scriptText') {
            // Markdown-it checks the source block before linkifying the literal content of scripts.
            scriptLinks ??= hasPublishedScriptLink(source);
            if (scriptLinks) pieces = splitPublishedScriptLinks(token.text);
          } else if (emailLinks && token.text.includes('@')) {
            pieces = splitPublishedEmails(token.text, items[index - 1]?.type === 'escape');
          }
        }
        if (!pieces) {
          visitText(token, level);
        } else if (token.type === 'scriptText') {
          token.tokens = pieces;
          for (const part of pieces) visitText(part, level + 1, true);
          nodes.push({level});
        } else {
          items.splice(index, 1, ...pieces);
          index += pieces.length - 1;
          for (const part of pieces) visitText(part, level);
        }
      } else if (token.autolink === true) {
        visitText(token, level);
      } else if (token.tokens && token.type !== 'image') {
        if (token.prefix) nodes.push({level, text: token.prefix});
        visit(token.tokens, level + (token.nesting || 1), insideLink || htmlLink || token.type === 'link');
        nodes.push({level, text: token.suffix});
      } else {
        nodes.push({level, text: token.text, boundary: token.type === 'br'});
      }
    }
  }

  function adjacent(index, direction) {
    for (let next = index + direction; nodes[next] && !nodes[next].boundary; next += direction) {
      const text = nodes[next].text;
      if (text) return direction < 0 ? text.at(-1) : text[0];
    }
    return ' ';
  }

  visit(tokens, 0);
  const openers = [];
  for (const [index, node] of nodes.entries()) {
    while (openers.length && openers.at(-1).node.level > node.level) openers.pop();
    if (!node.changes) continue;
    for (const match of node.text.matchAll(/['"]/g)) {
      const position = match.index;
      const single = match[0] === "'";
      const before = node.text[position - 1] || adjacent(index, -1);
      const after = node.text[position + 1] || adjacent(index, 1);
      const beforeSpace = whitespace.test(before);
      const afterSpace = whitespace.test(after);
      const beforePunct = punctuation.test(before);
      const afterPunct = punctuation.test(after);
      if (!single && after === '"' && /[0-9]/.test(before)) continue;
      let opens = !afterSpace && (!afterPunct || beforeSpace || beforePunct);
      let closes = !beforeSpace && (!beforePunct || afterSpace || afterPunct);
      if (opens && closes) [opens, closes] = [beforePunct, afterPunct];
      if (closes) {
        const opener = openers.findLastIndex(item => item.single === single && item.node.level === node.level);
        if (opener !== -1) {
          const start = openers[opener];
          start.node.changes.push([start.position, single ? '‘' : '“']);
          node.changes.push([position, single ? '’' : '”']);
          openers.length = opener;
          continue;
        }
      }
      if (opens) openers.push({node, position, single});
      else if (single) node.changes.push([position, '’']);
    }
  }

  for (const {token, lines} of fields) {
    token.text = lines.map(parts => parts.map(({text, changes}) => {
      if (!changes?.length) return text;
      const quotes = new Map(changes);
      return text.replace(/['"]/g, (quote, position) => quotes.get(position) || quote);
    }).join('')).join('\n');
  }
}
