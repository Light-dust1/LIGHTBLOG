import assert from "node:assert/strict";
import test from "node:test";
import { validateServerInfo } from "../frontend/src/serverInfo.js";

test("status accepts Go and Java telemetry as well as a sparse offline snapshot", () => {
  const snapshots = [
    {status: "online", cpuPercent: 0, goroutines: 2, goVersion: "go1.24"},
    {status: "online", cpuPercent: 100, threads: 18, runtime: "Java 21", memory: {usedMB: 1, totalMB: 2, usedRatio: 0.5}},
    {status: "offline", serverTime: "2026-12-02T00:00:00Z"},
  ];
  for (const snapshot of snapshots) assert.equal(validateServerInfo(snapshot), snapshot);
});

test("corrupt or contradictory readings cannot replace a valid snapshot", () => {
  for (const fields of [
    {status: " "}, {cpuPercent: "12.1"}, {cpuPercent: 101},
    {threads: {}}, {uptimeSecs: -1}, {memory: []}, {memory: {source: 1}},
    {memory: {usedRatio: 2}}, {memory: {usedMB: 3, totalMB: 2}},
  ]) {
    assert.throws(() => validateServerInfo({status: "online", ...fields}), /数据格式无效/);
  }
});
