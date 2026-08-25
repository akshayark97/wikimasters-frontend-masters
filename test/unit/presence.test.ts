import { describe, expect, it } from "vitest";
import { buildRoster, type Presence, parseMode } from "@/lib/presence";

/**
 * Turning an article's open connections into the list one person sees.
 *
 * The rules here are all ones the bar would get visibly wrong if they broke:
 * counting yourself, counting a second tab as a second person, or showing
 * someone as reading while they are typing into the same article.
 */

const person = (
  userId: string,
  name: string,
  mode: Presence["mode"] = "viewing",
): Presence => ({ userId, name, mode });

describe("buildRoster", () => {
  it("leaves you out of your own list", () => {
    const roster = buildRoster(
      [person("me", "Ada"), person("them", "Grace")],
      "me",
    );

    expect(roster.map((p) => p.userId)).toEqual(["them"]);
  });

  it("counts one person once however many tabs they have open", () => {
    const roster = buildRoster([
      person("them", "Grace"),
      person("them", "Grace"),
      person("them", "Grace"),
    ]);

    expect(roster).toHaveLength(1);
  });

  it("shows someone as editing if any of their tabs is", () => {
    // Reading in one tab and typing in another is worth warning about as
    // typing, whichever order the sockets happened to open in.
    const readingFirst = buildRoster([
      person("them", "Grace", "viewing"),
      person("them", "Grace", "editing"),
    ]);
    const editingFirst = buildRoster([
      person("them", "Grace", "editing"),
      person("them", "Grace", "viewing"),
    ]);

    expect(readingFirst[0].mode).toBe("editing");
    expect(editingFirst[0].mode).toBe("editing");
  });

  it("puts editors first, then sorts by name", () => {
    const roster = buildRoster([
      person("c", "Carol"),
      person("a", "Alice"),
      person("b", "Bob", "editing"),
    ]);

    expect(roster.map((p) => p.name)).toEqual(["Bob", "Alice", "Carol"]);
  });

  it("is empty when nobody else is here", () => {
    expect(buildRoster([person("me", "Ada")], "me")).toEqual([]);
    expect(buildRoster([])).toEqual([]);
  });
});

describe("parseMode", () => {
  it("reads editing, and treats everything else as viewing", () => {
    expect(parseMode("editing")).toBe("editing");
    for (const value of ["viewing", "", null, undefined, 1, "EDITING"]) {
      expect(parseMode(value)).toBe("viewing");
    }
  });
});
