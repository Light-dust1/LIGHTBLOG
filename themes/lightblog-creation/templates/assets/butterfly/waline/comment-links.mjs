const prefix = /^(?:https?:)?\/\//iu;
const domainCharacter = String.raw`[^\p{P}\p{Z}\p{Cc}<>｜\s]`;
const label = `(?:${domainCharacter}(?:${domainCharacter}|-){0,61})?${domainCharacter}`;
const authorityPattern = new RegExp(`^((?:${label}\\.){0,10}${label}|\\[[\\da-f:.]+\\])(?::(\\d{1,5}))?`, 'iu');
const space = /[\p{Z}\p{Cc}]/u;
const pathSeparator = /[\p{P}\p{Z}\p{Cc}<>｜]/u;
const hostEnd = /^(?=$|[\p{P}\p{Z}\p{Cc}<>｜])(?![-_]|:\d|\.-|\.(?!$|[\p{P}\p{Z}\p{Cc}]))/u;
const pathPunctuation = new Set('\\/:%@#&=_~*-');
const pairs = new Map([['[', ']'], ['(', ')'], ['{', '}'], ['"', '"'], ["'", "'"]]);
const entities = {'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'};
const emphasis = new WeakMap();
const escapedSeparators = new Set(';/?:@&=+$,#%');
const mailCharacter = "[!#$%&'*+/=?^_`{|}~a-zA-Z0-9-]";
const mailName = `${mailCharacter}(?:${mailCharacter}|\\.(?=${mailCharacter})){0,63}`;
const explicitMail = `(?<![^\\p{P}\\p{Z}\\p{Cc}<>｜]|_)(mailto:)${mailName}`;
const bareMail = `(?<![^\\p{Z}\\p{Cc}<>｜"(])${mailName}`;
const mailAddress = new RegExp(`(?:${explicitMail}|${bareMail})@`, 'giu');
const mailIpv6 = /^\[IPv6:([\da-f:.]+)\]/iu;
const explicitMailDomain = new RegExp(`^(?:${label}\\.){0,4}${label}`, 'iu');
const bareMailDomain = new RegExp(`^(?:${label}\\.){1,4}(?:xn--[a-z\\d-]{1,59}|${domainCharacter}{1,63})`, 'iu');
const asciiMailLabel = '[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?';
const angleEmail = new RegExp(`^<((?:${mailCharacter}|\\.)+@)(${asciiMailLabel}(?:\\.${asciiMailLabel})*)>`);
const angleMailto = /^(mailto:)([^\s]*@)(\[[\da-f:.]+\]|[^/?#\s]+)([/?#].*)?$/iu;
const trailingEntity = /&(?:#[\da-fx]{1,8}|[a-z][a-z\d]{1,31});$/iu;
const coreWebStart = /(?<![^\p{P}\p{Z}\p{Cc}<>｜]|_)(?:https?:\/\/|ftp:\/\/|\/\/)/giu;

export const hasPublishedLinkSyntax = raw => /@|\/\/|\bwww\.|<![a-z]/iu.test(raw) || (raw.includes('[') && raw.includes('`'));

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

function webPath(source, nextAfterSource) {
  if (!/^[/#?]/u.test(source)) return '';
  const text = source.slice(0, 10000);
  const boundary = text.length === source.length ? nextAfterSource : undefined;
  let index = 1;
  while (index < text.length) {
    const character = text[index];
    const next = text[index + 1] ?? boundary;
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
      if (end < 0) {
        if (boundary) index = text.length;
        break;
      }
      if (space.test(text[index + end])) break;
      index += end;
      continue;
    } else if (character === '?' || character === '.' || character === ',' || character === ';') {
      if (!next || space.test(next) || character === '?' && next === '?') break;
    } else if (!pathPunctuation.has(character) && pathSeparator.test(character)) {
      break;
    }
    index++;
  }
  if (index === 1 && text[0] !== '/' && !(boundary && text.length === 1)) return '';
  return text.slice(0, index).replace(/\*+$/u, '');
}

// RFC 3492 adaptation for successive encoded code points.
function adaptBias(delta, length, first) {
  delta = Math.floor(delta / (first ? 700 : 2));
  delta += Math.floor(delta / length);
  let bias = 0;
  while (delta > 455) {
    delta = Math.floor(delta / 35);
    bias += 36;
  }
  return bias + Math.floor(36 * delta / (delta + 38));
}

function unicodeLabel(label) {
  if (!label.startsWith('xn--')) return label;
  const encoded = label.slice(4).toLowerCase();
  const delimiter = encoded.lastIndexOf('-');
  const points = [...encoded.slice(0, Math.max(0, delimiter))].map(character => character.codePointAt(0));
  let offset = delimiter < 0 ? 0 : delimiter + 1;
  let codePoint = 128;
  let position = 0;
  let bias = 72;
  while (offset < encoded.length) {
    const start = position;
    let weight = 1;
    for (let step = 36; ; step += 36) {
      const code = encoded.charCodeAt(offset++);
      const digit = code >= 97 && code <= 122 ? code - 97 : code >= 48 && code <= 57 ? code - 22 : NaN;
      position += digit * weight;
      if (!Number.isSafeInteger(position)) return label;
      const threshold = Math.min(26, Math.max(1, step - bias));
      if (digit < threshold) break;
      weight *= 36 - threshold;
    }
    const length = points.length + 1;
    bias = adaptBias(position - start, length, start === 0);
    codePoint += Math.floor(position / length);
    if (codePoint > 0x10ffff || (codePoint >= 0xd800 && codePoint <= 0xdfff)) return label;
    position %= length;
    points.splice(position++, 0, codePoint);
  }
  return points.length ? String.fromCodePoint(...points) : label;
}

function asciiLabel(label) {
  if (!/[^\u0000-\u007f]/u.test(label)) return label;
  const points = [...label].map(character => character.codePointAt(0));
  const basic = points.filter(point => point < 128);
  const digit = value => String.fromCharCode(value < 26 ? 97 + value : 22 + value);
  let output = basic.length ? String.fromCodePoint(...basic) + '-' : '';
  let encoded = basic.length;
  let current = 128;
  let delta = 0;
  let bias = 72;
  while (encoded < points.length) {
    const next = Math.min(...points.filter(point => point >= current));
    delta += (next - current) * (encoded + 1);
    current = next;
    for (const point of points) {
      if (point < current) delta++;
      if (point !== current) continue;
      let value = delta;
      for (let step = 36; ; step += 36) {
        const threshold = Math.min(26, Math.max(1, step - bias));
        if (value < threshold) break;
        output += digit(threshold + (value - threshold) % (36 - threshold));
        value = Math.floor((value - threshold) / (36 - threshold));
      }
      output += digit(value);
      bias = adaptBias(delta, encoded + 1, encoded === basic.length);
      delta = 0;
      encoded++;
    }
    delta++;
    current++;
  }
  return 'xn--' + output;
}

function displayPath(path) {
  return path.replace(/(?:%[\da-f]{2})+/giu, run => {
    let text = '';
    for (let index = 0; index < run.length; index += 3) {
      const byte = Number.parseInt(run.slice(index + 1, index + 3), 16);
      if (byte < 128) {
        const character = String.fromCharCode(byte);
        text += escapedSeparators.has(character) ? run.slice(index, index + 3).toUpperCase() : character;
        continue;
      }
      const size = byte >= 0xf0 ? 4 : byte >= 0xe0 ? 3 : byte >= 0xc0 ? 2 : 1;
      try {
        text += decodeURIComponent(run.slice(index, index + size * 3));
        index += (size - 1) * 3;
      } catch {
        text += '\ufffd';
      }
    }
    return text;
  });
}

function encodeAddress(text) {
  return encodeURI(text.replace(/[\ud800-\udfff]/gu, '\ufffd')).replace(/%25(?=[\da-f]{2})/giu, '%');
}

function webLink(raw, scheme, authority, path) {
  const [rawAuthority, host, port] = authority;
  try {
    const address = new URL((scheme === '//' ? 'http:' : '') + scheme + rawAuthority);
    const hostname = /[^\u0000-\u007f]/u.test(host) ? address.hostname : host;
    const suffix = port ? ':' + port : '';
    const href = scheme + hostname + suffix + encodeAddress(path);
    const text = scheme + host.split('.').map(unicodeLabel).join('.') + suffix + displayPath(path);
    return {type: 'bareWebLink', raw, text, href, autolink: true};
  } catch {
    return undefined;
  }
}

function parseBareWebLink(source, scheme, boundary, normalize = webLink) {
  const rest = source.slice(scheme.length);
  const authority = authorityPattern.exec(rest);
  if (!authority) return;
  const [rawAuthority, host, port] = authority;
  const tail = rest.slice(rawAuthority.length);
  if (!hostEnd.test(tail)) return;
  if (port && (Number(port) > 65535 || /^0\d{4}$/u.test(port))) return;
  if (scheme === '//' && host.toLowerCase() !== 'localhost' && !host.includes('.') && !host.startsWith('[')) return;
  const path = webPath(tail, boundary);
  return normalize(scheme + rawAuthority + path, scheme, authority, path);
}

const escape = text => text.replace(/[&<>"']/gu, character => entities[character]);

function emailHost(source, explicit) {
  const ipv6 = mailIpv6.exec(source);
  if (ipv6) {
    try {
      new URL(`http://[${ipv6[1]}]`);
      return ipv6[0];
    } catch {
      return;
    }
  }
  return (explicit ? explicitMailDomain : bareMailDomain).exec(source)?.[0];
}

function emailLink(raw, scheme, addressStart, host, suffix = '') {
  const hostIsPath = /[/?#]/u.test(addressStart);
  let hrefHost = hostIsPath ? encodeAddress(host) : host;
  let displayHost = host;
  if (!hostIsPath && (!scheme || scheme === 'mailto:')) {
    // The reference URL formatter moves a backtick and the remaining text out of the hostname.
    const boundary = host.indexOf('`');
    const hostname = boundary < 0 ? host : host.slice(0, boundary);
    const tail = boundary < 0 ? '' : host.slice(boundary);
    hrefHost = hostname.split('.').map(asciiLabel).join('.') + encodeAddress(tail);
    displayHost = hostname.split('.').map(unicodeLabel).join('.') + tail;
  } else if (!hostIsPath && !host.startsWith('[')) {
    hrefHost = encodeAddress(host);
  }
  return {type: 'bareWebLink', autolink: true, raw,
    text: displayPath(scheme + addressStart + displayHost + suffix),
    href: (scheme || 'mailto:') + encodeAddress(addressStart) + hrefHost + encodeAddress(suffix)};
}

function* findEmails(text, skipLeading) {
  let position = 0;
  for (const match of text.matchAll(mailAddress)) {
    const start = match.index;
    if (start < position || (skipLeading && start === 0) || trailingEntity.test(text.slice(Math.max(0, start - 34), start))) continue;
    const scheme = match[1] || '';
    const addressStart = match[0].slice(scheme.length);
    const tail = text.slice(start + match[0].length);
    const host = emailHost(tail, scheme);
    if (!host || !hostEnd.test(tail.slice(host.length))) continue;
    position = start + match[0].length + host.length;
    yield {start, end: position, scheme, addressStart, host};
  }
}

export function hasPublishedEmails(source) {
  return source.includes('@') && (/\/\//u.test(source) || !findEmails(source).next().done);
}

function* findEmailLinks(text, skipLeading) {
  for (const {start, end, scheme, addressStart, host} of findEmails(text, skipLeading)) {
    yield {start, end, token: emailLink(text.slice(start, end), scheme, addressStart, host)};
  }
}

function linkTokens(text, links) {
  const tokens = [];
  let position = 0;
  for (const {start, end, token} of links) {
    if (start < position) continue;
    const before = text.slice(position, start);
    if (before) tokens.push({type: 'text', raw: before, text: before});
    tokens.push(token);
    position = end;
  }
  if (!tokens.length) return;
  const remaining = text.slice(position);
  if (remaining) tokens.push({type: 'text', raw: remaining, text: remaining});
  return tokens;
}

export function splitPublishedEmails(text, skipLeading) {
  return linkTokens(text, findEmailLinks(text, skipLeading));
}

function coreWebLink(raw, scheme, authority, path) {
  const [rawAuthority, host] = authority;
  const literalIp = host.startsWith('[');
  if (literalIp) {
    try {
      new URL(`http://${host}`);
    } catch {
      return;
    }
  }
  const boundary = literalIp ? -1 : host.search(/[^+a-zA-Z0-9_.\-\u0080-\u{10ffff}]/u);
  const hostname = boundary < 0 ? host : host.slice(0, boundary);
  const tail = rawAuthority.slice(hostname.length) + path;
  const recode = scheme === 'http://' || scheme === 'https://' || scheme === '//';
  let hrefHost = hostname;
  let labelHost = hostname;
  if (!literalIp) {
    hrefHost = recode ? hostname.split('.').map(asciiLabel).join('.') : encodeAddress(hostname);
    if (recode) labelHost = hostname.split('.').map(unicodeLabel).join('.');
  }
  return {type: 'bareWebLink', raw, autolink: true,
    href: scheme + hrefHost + encodeAddress(tail), text: scheme + labelHost + displayPath(tail)};
}

function* findCoreWebLinks(source) {
  let position = 0;
  for (const match of source.matchAll(coreWebStart)) {
    const {index} = match;
    const scheme = match[0];
    if (index < position || (scheme === '//' && index > 0 && ':/'.includes(source[index - 1]))) continue;
    const token = parseBareWebLink(source.slice(index), scheme, undefined, coreWebLink);
    if (!token) continue;
    position = index + token.raw.length;
    yield {start: index, end: position, token};
  }
}

export function hasPublishedScriptLink(source) {
  return !findCoreWebLinks(source).next().done || !findEmails(source).next().done;
}

export function splitPublishedScriptLinks(text) {
  const links = [...findCoreWebLinks(text), ...findEmailLinks(text)];
  links.sort((a, b) => a.start - b.start || b.end - a.end);
  return linkTokens(text, links);
}

function codeContinuesPastLabel(source, start, end) {
  const runs = Array.from(source.slice(start).matchAll(/`+/gu), run => ({position: start + run.index, size: run[0].length}));
  const nextRun = new Map();
  for (let index = runs.length - 1; index >= 0; index--) {
    const run = runs[index];
    let escapes = 0;
    for (let offset = run.position - 1; offset >= start && source[offset] === '\\'; offset--) escapes++;
    run.closer = nextRun.get(run.size - escapes % 2);
    nextRun.set(run.size, run.position);
  }
  let closedThrough = -1;
  for (const {position, closer} of runs) {
    if (position >= end) break;
    if (position <= closedThrough || closer === undefined) continue;
    if (closer >= end) return true;
    closedThrough = closer;
  }
  return false;
}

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
      const boundary = scheme !== '//' && emphasis.get(this.lexer)?.endsWith(source) ? '*' : undefined;
      return parseBareWebLink(source, scheme, boundary);
    },
    renderer({href, text}) {
      return `<a href="${escape(href)}">${escape(text)}</a>`;
    },
  }],
  tokenizer: {
    link(source) {
      if (!/^!?\[/u.test(source) || !source.includes('`')) return false;
      const rule = this.rules.inline.link;
      const standard = rule.exec(source);
      // Keep Marked's destination and title rules. Permit a literal backtick in the label.
      const relaxed = standard ? undefined : new RegExp(rule.source.replace('[^\\[\\]\\\\`]', '[^\\[\\]\\\\]'), rule.flags);
      const candidate = standard || relaxed.exec(source);
      if (!candidate?.[1].includes('`')) return false;
      const labelStart = source[0] === '!' ? 2 : 1;
      if (codeContinuesPastLabel(source, labelStart, labelStart + candidate[1].length)) return;
      if (!relaxed) return false;
      const tokenizer = Object.create(this);
      tokenizer.rules = {...this.rules, inline: {...this.rules.inline, link: relaxed}};
      return Object.getPrototypeOf(this).link.call(tokenizer, source);
    },
    tag(source) {
      const token = Object.getPrototypeOf(this).tag.call(this, source);
      if (token || !/^<![a-z]/iu.test(source) || angleEmail.test(source)) return token;
      const end = source.indexOf('>', 3);
      if (end < 0) return;
      const raw = source.slice(0, end + 1);
      return {type: 'html', raw, text: raw, inRawBlock: this.lexer.state.inRawBlock};
    },
    autolink(source) {
      const email = angleEmail.exec(source);
      if (email) return {...emailLink(email[0], '', email[1], email[2]), text: displayPath(email[1] + email[2])};
      const token = Object.getPrototypeOf(this).autolink.call(this, source);
      const mailto = token && angleMailto.exec(token.raw.slice(1, -1));
      if (mailto && emailHost(mailto[3], true) === mailto[3]) return emailLink(token.raw, ...mailto.slice(1));
      const scheme = token && /^https?:\/\//iu.exec(token.href)?.[0];
      if (!scheme) return token;
      const rest = token.href.slice(scheme.length);
      const authority = authorityPattern.exec(rest);
      if (!authority) return token;
      const path = rest.slice(authority[0].length);
      if (path && !/^[/#?]/u.test(path)) return token;
      return webLink(token.raw, scheme, authority, path) || token;
    },
    emStrong(source, maskedSource, previous) {
      if (source[0] !== '*') return false;
      const lexer = this.lexer;
      const tokenizer = Object.create(this);
      tokenizer.lexer = Object.create(lexer);
      tokenizer.lexer.inlineTokens = (text, tokens) => {
        const outer = emphasis.get(lexer);
        emphasis.set(lexer, text);
        try {
          return lexer.inlineTokens(text, tokens);
        } finally {
          if (outer === undefined) emphasis.delete(lexer);
          else emphasis.set(lexer, outer);
        }
      };
      return Object.getPrototypeOf(this).emStrong.call(tokenizer, source, maskedSource, previous);
    },
    url(source) {
      // Explicit web links are handled above. Emails are found in the parsed text tokens.
      if (/^ftp:\/\//iu.test(source)) return false;
    },
  },
};
