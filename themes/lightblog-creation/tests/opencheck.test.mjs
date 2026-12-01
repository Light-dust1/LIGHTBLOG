import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import test from "node:test";

test("the bundled OpenCheck artwork matches the credited upstream Git objects", async () => {
  const dir = new URL("../templates/assets/showcase/", import.meta.url);
  const manifest = JSON.parse(await readFile(new URL("opencheck-source.json", dir), "utf8"));
  assert.equal(manifest.repository, "https://github.com/Bistu-OSSDT-2026/OpenCheck");
  assert.equal(manifest.license, "GPL-3.0");
  assert.match(await readFile(new URL(manifest.licenseFile, dir), "utf8"), /GNU GENERAL PUBLIC LICENSE/);
  assert.deepEqual(manifest.assets.map(asset => asset.file).sort(), [
    "opencheck-home.png", "opencheck-logo.svg", "opencheck-mobile-home.png", "opencheck-report.png",
    "opencheck-result.png",
  ]);
  for (const asset of manifest.assets) {
    const bytes = await readFile(new URL(asset.file, dir));
    const hash = createHash("sha1").update("blob " + bytes.length + "\0").update(bytes).digest("hex");
    assert.equal(hash, asset.blob, asset.file);
  }
});
