const prefix = /^(?:https?:)?\/\//iu;
const domainCharacter = String.raw`[^\p{P}\p{Z}\p{Cc}<>｜\s]`;
const label = `(?:${domainCharacter}(?:${domainCharacter}|-){0,61})?${domainCharacter}`;
const authorityPattern = new RegExp(`^((?:${label}\\.){0,10}${label}|\\[[\\da-f:.]+\\])(?::(\\d{1,5}))?`, 'iu');
const space = /[\p{Z}\p{Cc}]/u;
const pathSeparator = /[\p{P}\p{Z}\p{Cc}<>｜]/u;
const pathPunctuation = new Set('\\/:%@#&=_~*-');
const pairs = new Map([['[', ']'], ['(', ')'], ['{', '}'], ['"', '"'], ["'", "'"]]);
const entities = {'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'};

export const hasBareWebLink = raw => /https?:\/\/|\/\/|\bwww\./iu.test(raw);

function pairedEnd(text, start, open, close) {
  const limit = Math.min(text.length, start + (open === close ? 102 : 1002));
  let depth = 1;
  for (let index = start + 1; index < limit; index++) {
    const character = text[index];
    if (space.test(character)) return start;
    if (character === close) {
      if (--depth === 0) return index + 1;
    } else if (character === open && ++depth > 4) {
      return start;
    }
  }
  return start;
}

function webPath(source) {
  if (!/^[/#?]/u.test(source)) return '';
  const text = source.slice(0, 10000);
  let index = 1;
  while (index < text.length) {
    const character = text[index];
    const next = text[index + 1];
    const close = pairs.get(character);
    if (close) {
      const end = pairedEnd(text, index, character, close);
      if (end > index) {
        index = end;
        continue;
      }
      if (character !== "'" || !next || (pathSeparator.test(next) && next !== '-')) break;
    } else if (character === '.' && next === '.') {
      const range = /^\.{2,20}:?[a-z\d%/&]/iu.exec(text.slice(index))?.[0];
      if (!range) break;
      index += range.length;
      continue;
    } else if (character === '!') {
      const end = text.slice(index).search(/[^!]/u);
      if (end < 0 || space.test(text[index + end])) break;
      index += end;
      continue;
    } else if (character === '?' || character === '.' || character === ',' || character === ';') {
      if (!next || space.test(next) || character === '?' && next === '?') break;
    } else if (!pathPunctuation.has(character) && pathSeparator.test(character)) {
      break;
    }
    index++;
  }
  if (index === 1 && text[0] !== '/') return '';
  return text.slice(0, index).replace(/\*+$/u, '');
}

function parseBareWebLink(source, scheme) {
  const rest = source.slice(scheme.length);
  const authority = authorityPattern.exec(rest);
  if (!authority) return;
  const [rawAuthority, host, port] = authority;
  const tail = rest.slice(rawAuthority.length);
  if (tail && (!pathSeparator.test(tail[0]) || /^(?:[-_]|:\d|\.-|\.(?!$|[\p{P}\p{Z}\p{Cc}]))/u.test(tail))) return;
  if (port && (Number(port) > 65535 || /^0\d{4}$/u.test(port))) return;
  if (scheme === '//' && host.toLowerCase() !== 'localhost' && !host.includes('.') && !host.startsWith('[')) return;

  try {
    const address = new URL((scheme === '//' ? 'http:' : '') + scheme + rawAuthority);
    const hostname = /[^\u0000-\u007f]/u.test(host) ? address.hostname : host;
    const path = webPath(tail);
    const raw = scheme + rawAuthority + path;
    const href = scheme + hostname + (port ? ':' + port : '') + encodeURI(path).replace(/%25(?=[\da-f]{2})/giu, '%');
    return {type: 'bareWebLink', raw, text: raw, href, autolink: true};
  } catch {
    return undefined;
  }
}

const escape = text => text.replace(/[&<>"']/gu, character => entities[character]);

export const publishedWebLinks = {
  extensions: [{
    name: 'bareWebLink',
    level: 'inline',
    start: source => source.search(/(?:https?:)?\/\//iu),
    tokenizer(source, tokens) {
      const scheme = prefix.exec(source)?.[0];
      if (!scheme || this.lexer.state.inLink) return;
      const previous = tokens.at(-1);
      if (previous?.type === 'text' && (scheme === '//' ? /[\p{L}\p{N}:/]$/u : /[a-z\d]$/iu).test(previous.raw)) return;
      return parseBareWebLink(source, scheme);
    },
    renderer({href, text}) {
      return `<a href="${escape(href)}">${escape(text)}</a>`;
    },
  }],
  tokenizer: {
    url(source) {
      // The reference enables explicit URLs, while leaving fuzzy domain names as text.
      if (!/^(?:https?:\/\/|www\.)/iu.test(source)) return false;
    },
  },
};
