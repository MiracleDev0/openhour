import { describe, expect, it, vi } from "vitest";

// `server-only` throws outside a React Server environment; this test only
// inspects the pool's configuration and never connects.
vi.mock("server-only", () => ({}));

describe("database pool", () => {
  it("survives idle connections being closed by the server", async () => {
    const { db } = await import("./index");
    const pool = db.$client;

    // Without a listener, Node turns pg's 'error' event into a process crash.
    expect(pool.listenerCount("error")).toBeGreaterThan(0);
    expect(() =>
      pool.emit(
        "error",
        new Error("terminating connection due to administrator command"),
      ),
    ).not.toThrow();

    await pool.end();
  });
});
