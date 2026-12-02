import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vite-plus/test";
import HtmlSourceEditor from "../HtmlSourceEditor.vue";

describe("HtmlSourceEditor", () => {
  it("preserves source text and Butterfly markup while filtering rendered HTML", async () => {
    const editor = mount(HtmlSourceEditor, {
      props: { raw: "<p>原稿</p>" },
      global: { mocks: { $t: (key: string) => key } },
    });
    expect(editor.get("textarea").element.value).toBe("<p>原稿</p>");
    expect(editor.emitted("update:content")).toBeUndefined();

    const source = `<details class="folding-tag" blue onclick="void 0"><summary>章节</summary>
      <div class="carousel" id="slides"><span class="p red">正文</span></div>
      <script type="application/json">{}</script></details><p blue>正文</p>`;
    await editor.get("textarea").setValue(source);
    expect(editor.emitted("update:raw")).toEqual([[source]]);
    expect(editor.emitted("update")).toEqual([[source]]);

    const fragment = document.createElement("template");
    fragment.innerHTML = editor.emitted<string[]>("update:content")![0][0];
    expect(
      fragment.content.querySelector("details[blue] #slides .p.red")
        ?.textContent
    ).toBe("正文");
    expect(
      fragment.content.querySelector("script, [onclick], p[blue]")
    ).toBeNull();
  });
});
