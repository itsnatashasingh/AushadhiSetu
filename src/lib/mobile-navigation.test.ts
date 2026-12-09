import { describe, expect, it } from "vitest";
import { getMobileFocusTargetIndex } from "./mobile-navigation";

describe("getMobileFocusTargetIndex", () => {
  it("wraps forward from the last focusable item", () => {
    expect(getMobileFocusTargetIndex(false, 3, 4)).toBe(0);
  });

  it("wraps backward from the first focusable item", () => {
    expect(getMobileFocusTargetIndex(true, 0, 4)).toBe(3);
  });

  it("moves focus back inside the dialog if it escapes", () => {
    expect(getMobileFocusTargetIndex(false, -1, 4)).toBe(0);
    expect(getMobileFocusTargetIndex(true, -1, 4)).toBe(3);
  });

  it("leaves focus alone between the boundaries and handles an empty dialog", () => {
    expect(getMobileFocusTargetIndex(false, 1, 4)).toBeNull();
    expect(getMobileFocusTargetIndex(true, 2, 4)).toBeNull();
    expect(getMobileFocusTargetIndex(false, -1, 0)).toBeNull();
  });
});
