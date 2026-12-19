import { describe, expect, it } from "vitest";
import { ZodError } from "zod";
import { applyCompletionRule } from "./completion-rule.ts";

const now = new Date("2026-02-01T12:00:00Z");
const earlier = new Date("2026-01-01T12:00:00Z");

describe("applyCompletionRule", () => {
  it("sets the completion date when an item becomes completed", () => {
    const result = applyCompletionRule(
      { status: "planned", rating: null, completedAt: null },
      { status: "completed" },
      now,
    );

    expect(result.completedAt).toEqual(now);
  });

  it("keeps the completion date when an item stays completed", () => {
    const result = applyCompletionRule(
      { status: "completed", rating: 4, completedAt: earlier },
      { status: "completed" },
      now,
    );

    expect(result.completedAt).toEqual(earlier);
  });

  it("keeps the rating when a completed item changes without a new rating", () => {
    const result = applyCompletionRule(
      { status: "completed", rating: 4, completedAt: earlier },
      {},
      now,
    );

    expect(result.rating).toBe(4);
  });

  it("changes the rating of a completed item", () => {
    const result = applyCompletionRule(
      { status: "completed", rating: 4, completedAt: earlier },
      { rating: 5 },
      now,
    );

    expect(result.rating).toBe(5);
  });

  it("clears the rating and the completion date when an item is no longer completed", () => {
    const result = applyCompletionRule(
      { status: "completed", rating: 4, completedAt: earlier },
      { status: "in_progress" },
      now,
    );

    expect(result).toEqual({
      status: "in_progress",
      rating: null,
      completedAt: null,
    });
  });

  it("rejects a rating for an item that is not completed", () => {
    expect(() =>
      applyCompletionRule(
        { status: "planned", rating: null, completedAt: null },
        { rating: 5 },
        now,
      ),
    ).toThrow(ZodError);
  });

  it("uses the planned status for a new item without a status", () => {
    const result = applyCompletionRule(null, {}, now);

    expect(result.status).toBe("planned");
  });
});
