import assert from "node:assert/strict";
import childProcess from "node:child_process";
import { syncBuiltinESMExports } from "node:module";
import { mock } from "node:test";

import { execute } from "../../../../../plugins/observability-assets/tests/promtool/run.ts";
import { observe } from "../replay.ts";
import type { Step } from "../replay.ts";

const signals = ["SIGINT", "SIGTERM"] as const;
const codes = new Map([
  ["INT", 130],
  ["TERM", 143],
  ["code", 7]
]);

export const replayChild = async (path: readonly Step[]) => {
  const unrelated = mock.fn();
  const existing = new Set([
    unrelated,
    ...signals.flatMap((signal) => process.rawListeners(signal))
  ]);
  const listeners = (signal: (typeof signals)[number]) =>
    process
      .rawListeners(signal)
      .filter(
        (listener): listener is NodeJS.SignalsListener =>
          !existing.has(listener)
      );
  const events = [`pid=${path[0].values.pid}`];
  const error = new Error("spawn failed");
  const attempts: string[][] = [];
  const child = Object.assign(new childProcess.ChildProcess(), {
    pid: path[0].values.pid === "TRUE" ? 1 : undefined,
    kill(signal: string) {
      assert.ok(signal === "SIGINT" || signal === "SIGTERM", signal);
      attempts.push([
        events.at(-1) === "Spawn" ? "deferred" : "immediate",
        signal.slice(3)
      ]);
      return true;
    }
  });
  const spawn = mock.method(childProcess, "spawn", () => child);
  syncBuiltinESMExports();
  try {
    for (const signal of signals) {
      process.on(signal, unrelated);
    }
    const observeResult = observe(execute(process.execPath, ["--version"]));
    assert.equal(spawn.mock.callCount(), 1);
    await Array.fromAsync(path, async ({ action, values }) => {
      events.push(action);
      const trace = events.join(" -> ");
      switch (action) {
        case "Init": {
          break;
        }
        case "Spawn": {
          child.pid = 1;
          child.emit("spawn");
          break;
        }
        case "SpawnError": {
          child.emit("error", error);
          break;
        }
        case 'Close("code")': {
          child.emit("close", 7, null);
          break;
        }
        case 'Close("signal")': {
          child.emit("close", null, "SIGKILL");
          break;
        }
        case 'Signal("INT")':
        case 'Signal("TERM")': {
          const signal = action === 'Signal("INT")' ? "SIGINT" : "SIGTERM";
          const handler = listeners(signal).at(0);
          assert.ok(handler, trace);
          handler.call(process, signal);
          break;
        }
        default: {
          assert.fail(trace);
        }
      }
      const settled = await observeResult();
      assert.deepEqual(
        attempts,
        JSON.parse(values.expected.replaceAll("<<", "[").replaceAll(">>", "]")),
        trace
      );
      assert.equal(
        child.listenerCount("spawn"),
        Number(values.deferred === "TRUE"),
        trace
      );
      for (const signal of signals) {
        assert.equal(process.listenerCount(signal, unrelated), 1, trace);
        assert.equal(
          listeners(signal).length,
          Number(values.listeners.includes(`"${signal.slice(3)}"`)),
          trace
        );
      }
      if (values.result === "none") {
        assert.equal(settled, undefined, trace);
      } else {
        assert.deepEqual(child.eventNames(), [], trace);
        if (values.result === "error" || values.result === "signal") {
          assert.equal(settled?.status, "rejected", trace);
          if (values.result === "error") {
            assert.equal(settled.reason, error, trace);
          } else {
            assert.ok(settled.reason instanceof TypeError, trace);
          }
        } else {
          const code = codes.get(values.result);
          assert.notEqual(code, undefined, trace);
          assert.deepEqual(
            settled,
            { status: "fulfilled", value: code },
            trace
          );
        }
      }
    });
  } finally {
    spawn.mock.restore();
    syncBuiltinESMExports();
    for (const signal of signals) {
      process.removeListener(signal, unrelated);
      for (const listener of listeners(signal)) {
        process.removeListener(signal, listener);
      }
    }
  }
};
