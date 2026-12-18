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
import { planOffice } from "../src/Office";
it("reserves stable desks, meeting chairs and coffee spots", () => {
  const idle = {
    id: "a",
    kind: "worker" as const,
    role: "backend",
    task: "",
    name: "A",
    status: "available",
  };
  const people = [
    idle,
    { ...idle, id: "b" },
    { ...idle, id: "c", status: "thinking" },
    { ...idle, id: "d", meeting: "call" },
    { ...idle, id: "e", meeting: "call" },
    { ...idle, id: "f", coffee: true },
  ];
  const { floors, floorById } = planOffice(people);
  const places = floors[0].targets;
  expect(floorById.get("c")).toBe(1);
  expect(floors[1].targets.get("c")).toEqual(floors[1].rooms[0].desks[0]);
  const level = floorById.get("f")!;
  const coffee = floors[level].targets.get("f")!;
  expect(coffee.y).toBe(34);
  const back = planOffice(people.map((p) => ({ ...p, coffee: false })));
  const desk = back.floors[level].targets.get("f")!;
  expect(findPath(coffee, desk, walkable).at(-1)).toEqual(desk);
  expect(
    new Set(Array.from(places.values(), (v) => JSON.stringify(v))).size,
  ).toBe(floors[0].people.length);
  for (const point of places.values())
    expect(findPath({ x: 29, y: 18 }, point, walkable).at(-1)).toEqual(point);
});
it.each([24, 120, 501])(
  "seats %i people in matching rooms with no overflow into the hallway",
  (count) => {
    const people = Array.from({ length: count }, (_, i) => ({
      id: String(i),
      kind: i === 0 ? ("main" as const) : ("worker" as const),
      role: i === 0 ? "Orchestrator" : i % 5 ? "backend" : "frontend",
      name: "Agent " + i,
      task: "",
      status: "available",
    }));
    const { floors, floorById } = planOffice(people);
    expect(floorById.size).toBe(count);
    expect(floors.length).toBeGreaterThan(1);
    for (const floor of floors) {
      expect(
        new Set([...floor.targets.values()].map((p) => JSON.stringify(p))).size,
      ).toBe(floor.people.length);
      for (const person of floor.people) {
        const target = floor.targets.get(person.id)!;
        expect(floor.rooms.find((r) => r.desks.includes(target))?.id).toBe(
          department(person.role),
        );
      }
    }
    expect(planOffice(people.slice(0, 2)).floors).toHaveLength(1);
  },
);
