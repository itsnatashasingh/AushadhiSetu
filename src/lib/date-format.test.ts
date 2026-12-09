import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { formatDateOnly } from "./date-format";

describe("formatDateOnly", () => {
  beforeEach(() => {
    vi.stubEnv("TZ", "America/Los_Angeles");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it.each([
    ["a normal date", "2026-12-05", "05/12/2026"],
    ["a date near a month boundary", "2026-03-01", "01/03/2026"],
    ["a date near a year boundary", "2027-01-01", "01/01/2027"],
  ])("formats %s without shifting its calendar day", (_label, date, expected) => {
    expect(formatDateOnly(date, "en-GB")).toBe(expected);
  });

  it("uses the same UTC date as the other screens", () => {
    const date = "2026-03-01";

    expect(formatDateOnly(date, "en-GB")).toBe(
      new Date(`${date}T00:00:00.000Z`).toLocaleDateString("en-GB", {
        timeZone: "UTC",
      }),
    );
  });
});
