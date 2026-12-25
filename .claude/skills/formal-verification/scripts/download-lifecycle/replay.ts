import assert from "node:assert/strict";
import { ReadableStream } from "node:stream/web";
import type { ReadableStreamDefaultController } from "node:stream/web";
import { mock } from "node:test";

import { downloadReleaseAssets } from "../../../../../plugins/observability-assets/tests/promtool/run.ts";
import { observe } from "../replay.ts";
import type { Step } from "../replay.ts";

const asset = (name: string) => {
  const request = Promise.withResolvers<Response>();
  const failure = new Error(name);
  let body: ReadableStreamDefaultController<Uint8Array> | undefined;
  return {
    failure,
    response: request.promise,
    deliver(action: string) {
      if (action === "RequestOk") {
        request.resolve(
          new Response(
            new ReadableStream<Uint8Array>({
              start(controller) {
                body = controller;
              }
            })
          )
        );
      } else if (action === "BodyOk") {
        assert.ok(body);
        body.enqueue(new TextEncoder().encode(name));
        body.close();
      } else if (body) {
        body.error(failure);
      } else {
        request.reject(failure);
      }
    }
  };
};

export const replayDownload = async (path: readonly Step[]) => {
  const assets = new Map(
    ["archive", "checksums"].map((name) => [name, asset(name)])
  );
  const signals = new Map<string, AbortSignal>();
  const fetch = mock.method(
    globalThis,
    "fetch",
    async (url: string, init: RequestInit) => {
      const download = assets.get(url);
      assert.ok(download && init.signal && !signals.has(url));
      signals.set(url, init.signal);
      return await download.response;
    }
  );
  try {
    const observeResult = observe(
      downloadReleaseAssets("archive", "checksums")
    );
    const events: string[] = [];
    await Array.fromAsync(path, async ({ action, values }) => {
      events.push(action);
      const trace = events.join(" -> ");
      if (action !== "Init") {
        const event =
          /^(?<kind>RequestOk|BodyOk|Reject)\((?<asset>archive|checksums)\)$/u.exec(
            action
          )?.groups;
        assert.ok(event, action);
        const download = assets.get(event.asset);
        assert.ok(download, action);
        download.deliver(event.kind);
      }
      const settled = await observeResult();
      assert.equal(signals.size, assets.size, trace);
      for (const signal of signals.values()) {
        assert.equal(signal.aborted, values.abortRequested === "TRUE", trace);
      }
      const { outcome } = values;
      if (outcome === "none") {
        assert.equal(settled, undefined, trace);
      } else if (outcome === "success") {
        assert.deepEqual(
          settled,
          {
            status: "fulfilled",
            value: [new TextEncoder().encode("archive"), "checksums"]
          },
          trace
        );
      } else {
        assert.equal(settled?.status, "rejected", trace);
        const failed = assets.get(outcome);
        assert.ok(failed, trace);
        assert.equal(settled.reason, failed.failure, trace);
      }
    });
  } finally {
    fetch.mock.restore();
  }
};
