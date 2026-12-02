const implicitType = /^(?:null|true|false|yes|no|y|n|on|off|[+-]?\.(?:inf|nan))$/i;
const plainStart = /^[!&*{}\[\],#|>@`"'%:?~+\-]/u;
const lineControl = /[\u0000-\u001f\u007f-\u009f\u2028\u2029\ufffe\uffff]/u;

export function yamlFriendString(value) {
  if (value && value.trim() === value && !plainStart.test(value) &&
      !implicitType.test(value) && !/^\.?\d/u.test(value) &&
      !lineControl.test(value) && !/:(?:\s|$)|\s#/u.test(value)) return value;
  return JSON.stringify(value).replace(/[\u007f-\u009f\u2028\u2029\ufffe\uffff]/gu, character =>
    "\\u" + character.charCodeAt(0).toString(16).padStart(4, "0"));
}

export function formatFriendCard(block, pageUrl) {
  const fields = [...block.querySelectorAll("[data-friend-field]")];
  const siteUrl = fields.find(field => field.dataset.friendField === "url")?.textContent;
  for (const field of fields) {
    let value = field.textContent;
    if (["avatar", "image"].includes(field.dataset.friendField) && value) {
      try {
        const canonical = siteUrl ? new URL(siteUrl, pageUrl) : pageUrl;
        value = new URL(value, canonical).href;
      } catch { /* Keep the authored value if the address cannot be resolved. */ }
    }
    field.textContent = yamlFriendString(value);
  }
  return block.textContent;
}
