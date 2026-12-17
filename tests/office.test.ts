import { describe, expect, it } from "vitest";
import {
  findPath,
  department,
  motionFor,
  rooms,
  walkable,
} from "../src/Office";

describe("office pathfinding", () => {
  it("routes around an occupied cell using only cardinal steps", () => {
    const path = findPath(
      { x: 0, y: 0 },
      { x: 2, y: 0 },
      (x, y) => x >= 0 && x < 3 && y >= 0 && y < 2 && !(x === 1 && y === 0),
    );
    expect(path).toEqual([
      { x: 0, y: 1 },
      { x: 1, y: 1 },
      { x: 2, y: 1 },
      { x: 2, y: 0 },
    ]);
  });
  it("returns no route when the only corridor is blocked", () => {
    expect(
      findPath(
        { x: 0, y: 0 },
        { x: 2, y: 0 },
        (x, y) => y === 0 && (x === 0 || x === 2),
      ),
    ).toEqual([]);
  });
});

describe("office presentation", () => {
  it("places a runtime role in its department", () => {
    expect(department("laravel-specialist")).toBe("backend");
    expect(department("database-optimizer")).toBe("database");
    expect(department("security-auditor")).toBe("security");
  });
  it("changes the sprite pose from observed activity", () => {
    expect(motionFor("waiting for approval")).toBe("hand");
    expect(motionFor("completed")).toBe("celebrate");
    expect(motionFor("available")).toBe("idle");
  });
});

it("connects every reserved desk to reception", () => {
  for (const { id, desks } of rooms) {
    for (const desk of desks) {
      const route = findPath({ x: 29, y: 18 }, desk, walkable);
      expect(route.at(-1), id).toEqual(desk);
    }
  }
});
