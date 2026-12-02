function formatLines(source) {
  const scopes = [];
  const lines = [];
  let parents;

  function startLine() {
    const line = document.createElement("span");
    line.className = "line";
    lines.push(line);
    parents = [line];
    for (const className of scopes) openScope(className);
  }

  function openScope(className) {
    const span = document.createElement("span");
    span.className = className;
    parents.at(-1).append(span);
    parents.push(span);
  }

  function visit(node) {
    if (node.nodeType === Node.TEXT_NODE) {
      const pieces = node.data.split("\n");
      for (const [index, text] of pieces.entries()) {
        if (index) startLine();
        parents.at(-1).append(text);
      }
    } else if (node.nodeName === "SPAN") {
      const className = [...node.classList].map(value => value.replace(/^hljs-/, "")).join(" ");
      scopes.push(className);
      openScope(className);
      for (const child of node.childNodes) visit(child);
      scopes.pop();
      parents.pop();
    }
  }

  startLine();
  for (const node of source.childNodes) visit(node);
  return lines;
}

export async function formatCodeBlocks(blocks) {
  const { default: highlighter } = await import("highlight.js").catch(() => ({}));
  const originals = new WeakMap();
  for (const { code, text } of blocks) {
    if (!code.isConnected) continue;
    const languageClass = [...code.classList].find(name => /^language-[\w+-]+$/i.test(name));
    const language = languageClass?.slice(9).toLowerCase();
    const registered = highlighter && language && highlighter.getLanguage(language);
    const template = document.createElement("template");
    if (registered) template.innerHTML = highlighter.highlight(text, { language, ignoreIllegals: true }).value;
    else template.content.append(text);
    const lines = formatLines(template.content);
    const figure = document.createElement("figure");
    figure.className = "highlight " + (registered ? language : "plaintext");
    figure.translate = false;

    const table = document.createElement("table");
    const row = table.insertRow();
    const numbers = row.insertCell();
    numbers.className = "gutter";
    const content = row.insertCell();
    content.className = "code";
    const gutter = document.createElement("pre");
    const codeText = document.createElement("pre");
    for (const [index, line] of lines.entries()) {
      const number = document.createElement("span");
      number.className = "line";
      number.textContent = index + 1;
      gutter.append(number, document.createElement("br"));
      codeText.append(line, document.createElement("br"));
    }
    numbers.append(gutter);
    content.append(codeText);
    figure.append(table);
    code.parentElement.replaceWith(figure);
    originals.set(figure, text);
  }
  return originals;
}
