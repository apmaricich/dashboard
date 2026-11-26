import React from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import type { SpyInstance } from "vitest";
import { render, act } from "@testing-library/react";

// The render test mounts the real widgets, whose data functions hit the outside
// world. Replace the data-access layer with deterministic in-memory fixtures:
//   mlx-status — fetches the MLX-serve API at http://localhost:11235
//   system     — shells out via `systeminformation` (ps, os, network, ...)
//   mlx-usage  — reads/writes a snapshot file in ~/.dashboard
vi.mock("../src/lib/mlx-status.js", () => ({
  getMlxStatus: vi.fn(async () => ({
    running: false,
    model: null,
    bytesResident: 0,
    bytesOnDisk: 0,
    state: "unloaded",
    contextLength: null,
    quantization: null,
    architecture: null,
    numLayers: null,
    capabilities: [],
  })),
  getMlxMetrics: vi.fn(async () => ({
    counters: {
      promptTokensTotal: 0,
      generationTokensTotal: 0,
      prefillTokensTotal: 0,
      requestsSuccessTotal: 0,
      requestsCancelledTotal: 0,
      requestsFailedTotal: 0,
    },
    histogramSums: {
      decodeTimeSeconds: 0,
      prefillTimeSeconds: 0,
      timeToFirstTokenSeconds: 0,
      e2eRequestLatencySeconds: 0,
      promptTokens: 0,
      outputTokens: 0,
    },
    processStartTimeSeconds: 0,
  })),
}));

vi.mock("../src/lib/system.js", () => ({
  getSystemMetrics: vi.fn(async () => ({
    cpu: { load: 10, cores: [10, 10, 10, 10], temperature: null },
    memory: {
      total: 16 * 1024 ** 3,
      used: 8 * 1024 ** 3,
      free: 8 * 1024 ** 3,
      available: 8 * 1024 ** 3,
      percent: 50,
    },
    gpu: { usage: 5, gpus: [] },
    filesystem: { filesystems: [] },
    os: { platform: "darwin", release: "23.5.0", hostname: "test-host", kernel: "23.5.0", arch: "arm64" },
    network: { interfaces: [] },
    power: { hasBattery: false, percent: null, isCharging: false, acConnected: true },
    processes: { total: 50, running: 5, sleeping: 45, topCpu: [], topMem: [] },
    uptime: 12345,
    loadAvg: [1.0, 1.0, 1.0],
  })),
}));

vi.mock("../src/lib/mlx-usage.js", () => ({
  computeUsageDelta: vi.fn(() => ({
    gpuComputeSeconds: 0,
    prefillSeconds: 0,
    timeToFirstTokenSeconds: 0,
    e2eLatencySeconds: 0,
    promptTokens: 0,
    generationTokens: 0,
    requests: 0,
    isFreshDay: true,
    processRestarted: false,
  })),
  formatUsageTime: vi.fn((seconds: number) => `${seconds}s`),
}));

import Layout from "../src/components/Layout.js";
import { loadConfig } from "../src/config/loader.js";
import { getAllWidgetTypes, getWidgetByType } from "../src/lib/widget-registry.js";
import { getLayoutStrategy } from "../src/lib/layout.js";
import { getTheme } from "../src/themes/index.js";
import { join } from "path";
import { randomUUID } from "crypto";
import { tmpdir } from "os";

/**
 * Tests for the unified widget registry (src/lib/widget-registry.ts).
 *
 * Before the two registries were unified, Layout kept its own local type→component
 * map that did not know about `time` — a type DEFAULT_CONFIG actually uses — so the
 * Clock widget silently never rendered. These tests pin the unification at three
 * levels so the registries can never diverge again:
 *
 *   1. Lookup — every widget type in DEFAULT_CONFIG resolves to a component.
 *   2. Completeness — the registry contains exactly the known 11 types, no more, no less.
 *   3. Integration — rendering the real Layout with the default config never logs
 *      "Unknown widget type" and lays out every widget.
 */

// DEFAULT_CONFIG is a module-internal const in src/config/loader.ts, but loadConfig()
// documentedly returns it verbatim when the given path does not exist. Pass a path
// that can never exist (a fresh random name in the OS temp dir) to test against the
// real default config instead of a local copy that could drift out of sync.
const DEFAULT_CONFIG = loadConfig(
  join(tmpdir(), `dashboard-widget-registry-test-${randomUUID()}.yaml`)
);

describe("getWidgetByType", () => {
  it("resolves every DEFAULT_CONFIG widget type to a defined component", () => {
    const defaultTypes = DEFAULT_CONFIG.widgets.map((widget) => widget.type);

    // Pin the expected types so any change to DEFAULT_CONFIG surfaces here, on purpose.
    expect(defaultTypes).toHaveLength(4);
    expect([...defaultTypes].sort()).toEqual(["liturgical", "mlx", "system", "time"]);

    for (const type of defaultTypes) {
      const entry = getWidgetByType(type);
      expect(entry, `registry entry for '${type}'`).toBeDefined();
      expect(entry!.component, `component for '${type}'`).toBeDefined();
    }
  });
});

describe("getAllWidgetTypes", () => {
  // The 11 widget types in the unified registry, in alphabetical order.
  const EXPECTED_TYPES = [
    "debug",
    "image",
    "liturgical",
    "mlx",
    "office",
    "shell",
    "system",
    "time",
    "weather",
    "workday",
    "year_progress",
  ];

  it("registers exactly 11 unique widget types", () => {
    const types = getAllWidgetTypes().map((entry) => entry.type);

    expect(types).toHaveLength(11);
    // No duplicate type ids
    expect(new Set(types)).toHaveLength(11);
    // No missing or extra types — this is the unification guard
    expect([...types].sort()).toEqual(EXPECTED_TYPES);
  });

  it("provides a defined component for every registered type", () => {
    for (const entry of getAllWidgetTypes()) {
      expect(entry.component, `component for '${entry.type}'`).toBeDefined();
    }
  });
});

describe("Layout", () => {
  let errorSpy: SpyInstance;
  let renderResult: ReturnType<typeof render> | null = null;

  beforeEach(() => {
    // Record every console.error call (and keep test output quiet) so we can
    // assert none of them is the "Unknown widget type" failure signal.
    errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    renderResult?.unmount();
    renderResult = null;
    errorSpy.mockRestore();
  });

  it("renders every DEFAULT_CONFIG widget without 'Unknown widget type' errors", async () => {
    const widgets = DEFAULT_CONFIG.widgets;
    const layouts = getLayoutStrategy("grid").compute(widgets, 120, 30, { maxCols: 3 });
    const theme = getTheme("liturgical", { date: new Date() });

    renderResult = render(
      <Layout widgets={widgets} layout={layouts} theme={theme} columns={120} rows={30} />
    );

    // Settle the widgets' initial (mocked) data fetches so no state updates
    // are left in flight when the test unmounts.
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });

    const unknownWidgetErrors = errorSpy.mock.calls.filter(
      (args) => typeof args[0] === "string" && args[0].includes("Unknown widget type")
    );
    expect(unknownWidgetErrors, "Layout logged 'Unknown widget type' for a default widget").toEqual(
      []
    );

    // Every widget must have been laid out (FoundationWidget positions it absolutely).
    const positionedWidgets = renderResult.container.querySelectorAll(
      "ink-box[style*='absolute']"
    );
    expect(positionedWidgets.length).toBe(widgets.length);

    // No widget may have crashed into the error boundary.
    expect(renderResult.container.innerHTML).not.toContain("Widget error");
  });
});
