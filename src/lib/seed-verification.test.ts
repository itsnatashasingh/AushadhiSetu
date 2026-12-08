import { describe, expect, it } from "vitest";
import {
  normalizeTimestampToUtc,
  seedValuesEqual,
} from "./seed-verification";

describe("synthetic seed value verification", () => {
  it("normalizes equivalent timestamptz representations to the same UTC instant", () => {
    expect(
      normalizeTimestampToUtc("2026-11-15T09:00:00.000Z"),
    ).toBe("2026-11-15T09:00:00.000000Z");
    expect(
      seedValuesEqual(
        "received_at",
        "2026-11-15T09:00:00+00:00",
        "2026-11-15T09:00:00.000Z",
      ),
    ).toBe(true);
    expect(
      seedValuesEqual(
        "received_at",
        "2026-11-15T14:30:00+05:30",
        "2026-11-15T09:00:00.000Z",
      ),
    ).toBe(true);
  });

  it("keeps microsecond and second timestamp differences as conflicts", () => {
    expect(
      seedValuesEqual(
        "received_at",
        "2026-11-15T09:00:00.000001Z",
        "2026-11-15T09:00:00.000000Z",
      ),
    ).toBe(false);
    expect(
      seedValuesEqual(
        "received_at",
        "2026-11-15T09:00:01Z",
        "2026-11-15T09:00:00.000Z",
      ),
    ).toBe(false);
  });

  it("rejects malformed received_at values and retains strict checks elsewhere", () => {
    expect(
      seedValuesEqual(
        "received_at",
        "not-a-timestamp",
        "2026-11-15T09:00:00.000Z",
      ),
    ).toBe(false);
    expect(seedValuesEqual("quantity_on_hand", 5, "5")).toBe(false);
    expect(seedValuesEqual("batch_number", "BATCH-1", "BATCH-1")).toBe(true);
  });
});
