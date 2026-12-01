import assert from "node:assert/strict";
import test from "node:test";
import { measureClientNetwork } from "../frontend/src/clientNetwork.js";

test("the badge measures the round trip to its own server and preserves gateway query parameters", async () => {
  const times = [1, 28.6];
  const network = await measureClientNetwork("/gateway?region=on", {
    base: "https://blog.example/",
    now: () => times.shift(),
    fetchImpl(url, options) {
      assert.equal(url.searchParams.get("region"), "on");
      assert.match(url.searchParams.get("ts"), /^\d+$/);
      assert.equal(options.cache, "no-store");
      assert.equal(options.credentials, "omit");
      return Response.json({regionLabel:"访客", ipMasked:"203.0.*.*"});
    },
  });
  assert.deepEqual(network, {regionLabel:"访客",addressLabel:"203.0.*.*",ipMasked:"203.0.*.*",latencyMs:28});
});

test("bundled probe labels loopback locally without inventing a public visitor region", async () => {
  for (const [base, label] of [["http://127.0.0.1:8090", "本地"], ["https://blog.example", "访客"]]) {
    const result = await measureClientNetwork("/network.json", {base,fetchImpl:() => Response.json({})});
    assert.equal(result.addressLabel, label);
    assert.equal(result.ipMasked, "");
  }
});

test("a foreign endpoint is rejected before sending a request", async () => {
  await assert.rejects(measureClientNetwork("https://other.example/network", {
    base:"https://blog.example/", fetchImpl:() => assert.fail("unexpected network request"),
  }), /same-origin/);
});
