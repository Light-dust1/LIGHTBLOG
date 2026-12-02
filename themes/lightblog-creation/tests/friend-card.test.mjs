import assert from "node:assert/strict";
import test from "node:test";
import { formatFriendCard, yamlFriendString } from "../templates/assets/friend-card.mjs";

test("ordinary friend card values keep the reference's plain YAML form", () => {
  for (const value of ["桃之夭夭", "桃之夭夭的小屋", "https://example.org/img/avatar.png#focus", "Lightblog 友链"]) {
    assert.equal(yamlFriendString(value), value);
  }
});

test("quoted YAML keeps punctuation, line breaks, and implicitly typed values as strings", () => {
  for (const value of ["", "工作室: 日记", " 站名 ", "第一行\navatar: /example.png", "文字 #备注", "#站名",
    "yes", "2026-01-01", "+.25", ".NaN", "'站名'", "示例: \"引号\" \\路径"]) {
    assert.equal(yamlFriendString(value), JSON.stringify(value));
  }
  assert.equal(yamlFriendString("一\u0085二\u2028三"), '"一\\u0085二\\u2028三"');
});

test("a preview uses the published URL to resolve the local avatar asset", () => {
  const values = { name: "我的站点", url: "https://example.org/blog/", avatar: "/assets/avatar.webp" };
  const fields = Object.entries(values).map(([key, textContent]) => ({dataset: {friendField: key}, textContent}));
  const block = {
    querySelectorAll: () => fields,
    get textContent() {
      return fields.map(field => `${field.dataset.friendField}: ${field.textContent}`).join("\n");
    },
  };

  assert.equal(formatFriendCard(block, "http://localhost:8090/?preview-theme=creation"),
    "name: 我的站点\nurl: https://example.org/blog/\navatar: https://example.org/assets/avatar.webp");
});
