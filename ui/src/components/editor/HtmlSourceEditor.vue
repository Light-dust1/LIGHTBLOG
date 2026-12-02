<script setup lang="ts">
import DOMPurify from "dompurify";

const title = defineModel<string>("title", { default: "" });
const raw = defineModel<string>("raw", { default: "" });
const content = defineModel<string>("content", { default: "" });
const emit = defineEmits<{ update: [source: string] }>();
const foldingColors = new Set([
  "black",
  "blue",
  "cyan",
  "green",
  "orange",
  "pink",
  "purple",
  "red",
  "yellow",
]);

function updateSource(event: Event) {
  const source = (event.target as HTMLTextAreaElement).value;

  raw.value = source;
  content.value = DOMPurify.sanitize(source, {
    FORBID_TAGS: ["style", "form"],
    // Butterfly uses boolean color attributes to style folding sections.
    ADD_ATTR: (attribute, tag) =>
      tag === "details" && foldingColors.has(attribute),
  });
  emit("update", source);
}
</script>

<template>
  <div class="mx-auto flex min-h-0 max-w-5xl flex-col gap-4 p-4 sm:p-6">
    <input
      v-model="title"
      type="text"
      :aria-label="$t('core.components.default_editor.title_placeholder')"
      :placeholder="$t('core.components.default_editor.title_placeholder')"
      class="rounded border px-3 py-2 text-xl font-semibold"
    />
    <label class="flex min-h-0 flex-1 flex-col gap-1 text-sm">
      HTML
      <textarea
        :value="raw"
        spellcheck="false"
        class="min-h-40 flex-1 rounded border p-3 font-mono leading-relaxed"
        @input="updateSource"
      />
    </label>
  </div>
</template>
