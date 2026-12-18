import React, { useEffect, useRef, useState } from "react";
import type { Person } from "./types";

type Point = { x: number; y: number };
const directions = [
  { x: 1, y: 0 },
  { x: -1, y: 0 },
  { x: 0, y: 1 },
  { x: 0, y: -1 },
];
const cell = ({ x, y }: Point) => `${x},${y}`;

export function findPath(
  start: Point,
  end: Point,
  open: (x: number, y: number) => boolean,
): Point[] {
  const queue = [start];
  const visited = new Map<string, Point | null>([[cell(start), null]]);
  for (let index = 0; index < queue.length; index++) {
    const point = queue[index];
    if (cell(point) === cell(end)) {
      const result: Point[] = [];
      for (
        let previous: Point | null = point;
        previous && cell(previous) !== cell(start);
        previous = visited.get(cell(previous)) ?? null
      )
        result.push(previous);
      return result.reverse();
    }
    for (const d of directions) {
      const next = { x: point.x + d.x, y: point.y + d.y };
      if (visited.has(cell(next)) || !open(next.x, next.y)) continue;
      visited.set(cell(next), point);
      queue.push(next);
    }
  }
  return [];
}

export function department(role: string) {
  const value = role.toLowerCase();
  if (/orchestrat|project manage|main/.test(value)) return "orchestrator";
  if (/database|\bsql\b/.test(value)) return "database";
  if (/security|audit/.test(value)) return "security";
  if (/test|quality|\bqa\b/.test(value)) return "testing";
  if (/devops|docker|deploy|performance/.test(value)) return "devops";
  if (/ui.design|ux|designer|visual/.test(value) && !/api/.test(value))
    return "design";
  if (/frontend|react|javascript|typescript/.test(value)) return "frontend";
  if (/backend|laravel|php|node|python|api|fullstack/.test(value))
    return "backend";
  return "research";
}

export function motionFor(status: string) {
  if (status === "coffee") return "coffee";
  if (/approval|blocked/.test(status)) return "hand";
  if (status === "completed") return "celebrate";
  if (/error|fail|interrupted|offline/.test(status)) return "stopped";
  if (/meeting|talk/.test(status)) return "talk";
  if (/reading|research|review/.test(status)) return "read";
  if (/coding|command|test|tool/.test(status)) return "type";
  if (/think|plan|assign|working|progress|running|start|waiting/.test(status))
    return "think";
  return "idle";
}

const WIDTH = 480,
  HEIGHT = 304,
  GRID = 8;
type Paint = CanvasRenderingContext2D;
export type Room = {
  id: string;
  label: string;
  x: number;
  y: number;
  theme: number;
  desks: Point[];
};
export const rooms: Room[] = [
  {
    id: "orchestrator",
    label: "ORCHESTRATOR",
    x: 8,
    y: 29,
    theme: 0,
    desks: [
      { x: 5, y: 10 },
      { x: 9, y: 10 },
    ],
  },
  {
    id: "frontend",
    label: "FRONTEND",
    x: 102,
    y: 29,
    theme: 1,
    desks: [
      { x: 16, y: 10 },
      { x: 20, y: 10 },
    ],
  },
  {
    id: "backend",
    label: "BACKEND",
    x: 196,
    y: 29,
    theme: 2,
    desks: [
      { x: 28, y: 10 },
      { x: 32, y: 10 },
    ],
  },
  {
    id: "database",
    label: "DATABASE",
    x: 290,
    y: 29,
    theme: 3,
    desks: [
      { x: 40, y: 10 },
      { x: 44, y: 10 },
    ],
  },
  {
    id: "design",
    label: "DESIGN STUDIO",
    x: 384,
    y: 29,
    theme: 4,
    desks: [
      { x: 52, y: 10 },
      { x: 56, y: 10 },
    ],
  },
  {
    id: "research",
    label: "RESEARCH",
    x: 8,
    y: 164,
    theme: 4,
    desks: [
      { x: 5, y: 27 },
      { x: 9, y: 27 },
    ],
  },
  {
    id: "testing",
    label: "TESTING & QA",
    x: 102,
    y: 164,
    theme: 0,
    desks: [
      { x: 16, y: 27 },
      { x: 20, y: 27 },
    ],
  },
  {
    id: "security",
    label: "SECURITY",
    x: 196,
    y: 164,
    theme: 2,
    desks: [
      { x: 28, y: 27 },
      { x: 32, y: 27 },
    ],
  },
  {
    id: "devops",
    label: "DEVOPS / SERVER",
    x: 290,
    y: 164,
    theme: 3,
    desks: [
      { x: 40, y: 27 },
      { x: 44, y: 27 },
    ],
  },
  { id: "meeting", label: "MEETING ROOM", x: 384, y: 164, theme: 1, desks: [] },
];
const palettes = [
  ["#47465a", "#64617a", "#735e57", "#795f4c", "#e9b36c"],
  ["#3b5151", "#597471", "#445d59", "#7d6248", "#8ac8b1"],
  ["#3d4659", "#566381", "#46586a", "#6f5d51", "#92b9e8"],
  ["#494057", "#655779", "#575263", "#62637b", "#b99bde"],
  ["#514153", "#735769", "#674b58", "#82614f", "#e5a1af"],
];
const showColor = (status: string) => {
  if (/approval|blocked/.test(status)) return "#f5ba74";
  if (/error|fail|interrupted/.test(status)) return "#ef8c85";
  if (status === "completed") return "#b8e58b";
  if (motionFor(status) === "idle") return "#a1b5bd";
  return "#8be3ca";
};
const fill = (
  c: Paint,
  color: string,
  x: number,
  y: number,
  w: number,
  h: number,
) => {
  c.fillStyle = color;
  c.fillRect(Math.round(x), Math.round(y), w, h);
};
function lettering(
  c: Paint,
  text: string,
  x: number,
  y: number,
  color: string,
  size = 6,
) {
  c.fillStyle = color;
  c.font = `bold ${size}px monospace`;
  c.fillText(text, x, y);
}
function plant(c: Paint, x: number, y: number, large = false) {
  fill(c, "#171d2a", x - 3, y + 9, 14, 3);
  fill(c, "#a26053", x, y + 4, 8, 6);
  fill(c, "#d38065", x - 1, y + 3, 10, 2);
  fill(c, "#285c4e", x + 2, y - 5, 4, 9);
  fill(c, "#499b75", x - 2, y - 3, 5, 4);
  fill(c, "#75ba80", x + 5, y - 6, 5, 4);
  fill(c, "#408365", x + 1, y - (large ? 10 : 7), 4, 5);
  if (large) fill(c, "#8cc789", x - 3, y - 8, 5, 3);
}
function windowPanel(c: Paint, x: number, y: number, w: number) {
  fill(c, "#171c2a", x - 1, y - 1, w + 2, 15);
  fill(c, "#293e53", x, y, w, 12);
  fill(c, "#425e72", x, y, w, 4);
  for (let i = 3; i < w - 2; i += 7) {
    fill(c, "#1e3145", x + i, y + 6 - ((i * 7) % 4), 4, 6);
    fill(c, "#d9a474", x + i + 1, y + 7, 1, 1);
  }
  fill(c, "#697b82", x, y + 11, w, 2);
}
function cabinet(c: Paint, x: number, y: number, color: string) {
  fill(c, "#1c2130", x + 1, y + 3, 19, 16);
  fill(c, color, x, y, 18, 16);
  fill(c, "#b39476", x, y, 18, 2);
  for (let row = 0; row < 3; row++) {
    fill(c, "#25283a", x + 1, y + 3 + row * 4, 16, 1);
    fill(c, "#d4b499", x + 7, y + 4 + row * 4, 4, 1);
  }
}
function desk(c: Paint, x: number, y: number, theme: number, index: number) {
  const [, , , wood, accent] = palettes[theme];
  fill(c, "#292530", x - 15, y + 1, 32, 8);
  fill(c, "#3e333d", x - 14, y + 5, 3, 5);
  fill(c, "#3e333d", x + 13, y + 5, 3, 5);
  fill(c, wood, x - 15, y - 7, 32, 10);
  fill(c, "#b08060", x - 15, y - 7, 32, 1);
  fill(c, "#523e40", x - 15, y + 2, 32, 2);
  fill(c, "#222734", x - 7, y - 16, 15, 11);
  if (index % 3 === 1) fill(c, "#222734", x + 8, y - 14, 7, 9);
  fill(c, "#405366", x - 6, y - 15, 13, 8);
  fill(c, accent, x - 5, y - 13, 5, 1);
  fill(c, "#56657a", x - 5, y - 11, 9, 1);
  fill(c, "#29303d", x - 2, y - 6, 5, 3);
  fill(c, "#87919c", x - 5, y - 1, 10, 2);
  fill(c, index % 2 === 0 ? "#e7ba91" : "#83bba5", x + 10, y - 2, 3, 3);
  fill(c, "#222431", x - 5, y + 9, 10, 9);
  fill(c, "#5c687a", x - 4, y + 9, 8, 5);
  fill(c, "#3b4959", x - 4, y + 14, 8, 2);
}
function rug(
  c: Paint,
  x: number,
  y: number,
  w: number,
  h: number,
  color: string,
) {
  fill(c, "#252531", x, y + 1, w, h);
  fill(c, color, x, y, w, h - 1);
  fill(c, "#898080", x + 2, y + 2, w - 4, 1);
  fill(c, "#898080", x + 2, y + h - 4, w - 4, 1);
  for (let i = 5; i < w - 2; i += 5) fill(c, "#937d76", x + i, y + h - 2, 1, 2);
}
function sofa(c: Paint, x: number, y: number, color: string) {
  fill(c, "#222431", x + 1, y + 5, 29, 14);
  fill(c, color, x, y, 28, 15);
  fill(c, "#ac7772", x + 1, y, 26, 3);
  fill(c, "#383546", x + 3, y + 10, 22, 2);
  fill(c, "#d1a58a", x + 5, y + 4, 5, 5);
  fill(c, "#a4b7ad", x + 18, y + 4, 5, 5);
}
function mapArtwork(c: Paint, rooms: Room[], level: number) {
  fill(c, "#101924", 0, 0, WIDTH, HEIGHT);
  for (let y = 1; y < HEIGHT; y += 8)
    for (let x = 1; x < WIDTH; x += 8) fill(c, "#223040", x, y, 1, 1);
  fill(c, "#141b26", 4, 22, 472, 259);
  fill(c, "#111620", 5, 122, 470, 45);
  fill(c, "#4d4950", 7, 127, 466, 34);
  for (let y = 129; y < 161; y += 6)
    for (let x = 8 + (y % 3) * 9; x < 466; x += 21) {
      fill(c, "#584f55", x, y, 20, 5);
      fill(c, "#454651", x, y + 5, 21, 1);
    }
  fill(c, "#797078", 8, 128, 464, 1);
  fill(c, "#2f3440", 8, 159, 464, 2);
  fill(c, "#514852", 24, 143, 432, 2);
  for (let x = 25; x < 455; x += 16) fill(c, "#66616a", x, 143, 6, 1);
  for (let r = 0; r < rooms.length; r++) {
    const room = rooms[r],
      { x, y, theme } = room;
    const [wall, trim, floor, wood, accent] = palettes[theme];
    fill(c, "#151723", x - 2, y - 2, 94, 98);
    fill(c, wall, x, y, 88, 26);
    fill(c, trim, x, y, 88, 2);
    fill(c, "#252937", x, y + 23, 88, 3);
    fill(c, floor, x, y + 26, 88, 65);
    for (let fy = y + 27; fy < y + 89; fy += 5) {
      fill(c, "#00000013", x + 1, fy, 86, 1);
      for (let fx = x + 3 + (fy % 4) * 4; fx < x + 85; fx += 21)
        fill(c, "#00000014", fx, fy, 1, 4);
    }
    fill(c, "#00000032", x, y + 26, 3, 65);
    fill(c, "#00000032", x + 85, y + 26, 3, 65);
    fill(c, "#191c29", x, y + 91, 34, 3);
    fill(c, "#191c29", x + 54, y + 91, 34, 3);
    fill(c, trim, x, y + 90, 34, 1);
    fill(c, trim, x + 54, y + 90, 34, 1);
    fill(c, accent, x + 35, y + 91, 18, 1);
    windowPanel(c, x + 4, y + 5, 24);
    if (room.id === "design") {
      fill(c, "#e0c7b6", x + 56, y + 4, 23, 14);
      for (let i = 0; i < 6; i++)
        fill(
          c,
          palettes[i % 5][4],
          x + 59 + (i % 3) * 6,
          y + 7 + Math.floor(i / 3) * 5,
          5,
          4,
        );
    } else if (room.id === "orchestrator") {
      fill(c, "#171c2a", x + 57, y + 4, 21, 13);
      fill(c, "#838075", x + 59, y + 6, 17, 9);
      fill(c, "#dba87c", x + 62, y + 9, 12, 1);
      fill(c, "#b6a19d", x + 62, y + 12, 8, 1);
    } else {
      windowPanel(c, x + 57, y + 5, 24);
    }

    fill(c, "#272837", x + 29, y + 17, 32, 8);
    fill(c, "#b38662", x + 29, y + 18, 32, 1);
    fill(c, accent, x + 37, y + 14, 16, 4);
    fill(c, "#fff0bc", x + 39, y + 15, 12, 1);
    fill(c, "#f5bf7115", x + 34, y + 19, 24, 9);
    fill(c, "#f5bf710c", x + 29, y + 25, 34, 14);
    if (r >= 5) {
      fill(c, "#222838", x + 34, y, 20, 25);
      fill(c, floor, x + 36, y, 16, 26);
      fill(c, "#1b2130", x + 35, y, 18, 2);
      fill(c, trim, x + 34, y + 3, 2, 23);
      fill(c, trim, x + 52, y + 3, 2, 23);
      fill(c, "#f5bf7117", x + 36, y + 14, 16, 11);
    }
    fill(c, "#212633", x + 4, y + 73, 80, 11);
    fill(c, accent, x + 5, y + 74, 2, 9);
    lettering(c, room.label, x + 11, y + 81, "#e8e4df");
    if (room.id === "meeting") {
      rug(c, x + 16, y + 30, 56, 37, "#65565e");
      fill(c, "#3b3440", x + 23, y + 40, 43, 17);
      fill(c, wood, x + 22, y + 37, 43, 16);
      fill(c, "#b48b6a", x + 22, y + 37, 43, 2);
      for (let i = 0; i < 3; i++) {
        fill(c, "#38495a", x + 28 + i * 12, y + 32, 7, 5);
        fill(c, "#45596b", x + 28 + i * 12, y + 54, 7, 5);
        fill(c, "#e1c5a2", x + 28 + i * 12, y + 42, 5, 4);
      }
      plant(c, x + 74, y + 62, true);
    } else {
      const offset = r >= 5 ? 2 : 4;
      for (const [index, point] of room.desks.entries())
        desk(c, point.x * GRID + 4, point.y * GRID - offset, theme, r + index);
      plant(c, x + 3, y + 57, true);
      if (room.id === "orchestrator") {
        fill(c, "#594b50", x + 38, y + 58, 13, 7);
        fill(c, "#bd926c", x + 38, y + 57, 13, 2);
        fill(c, "#d7be99", x + 40, y + 60, 4, 2);
      }
      if (room.id === "design") {
        fill(c, "#43364c", x + 39, y + 55, 12, 12);
        fill(c, "#937685", x + 39, y + 54, 12, 2);
        fill(c, "#d6a9a9", x + 41, y + 59, 8, 1);
        fill(c, "#9dbaaa", x + 41, y + 63, 8, 1);
      }
      if (room.id === "devops" || room.id === "database") {
        fill(c, "#252d3f", x + 72, y + 50, 11, 17);
        for (let i = 0; i < 4; i++) {
          fill(c, "#5c667c", x + 73, y + 52 + i * 4, 9, 2);
          fill(c, accent, x + 79, y + 52 + i * 4, 1, 1);
        }
      } else if (room.id === "research") {
        cabinet(c, x + 65, y + 50, wood);
      } else plant(c, x + 75, y + 55);
    }
  }

  // The lobby connects the two banks of departments through the central corridor.
  fill(c, "#161c26", 8, 259, 464, 32);
  fill(c, "#51555a", 9, 260, 462, 22);
  for (let x = 10; x < 470; x += 15) fill(c, "#626469", x, 262, 14, 18);
  for (let x = 17; x < 465; x += 30) fill(c, "#777178", x, 280, 14, 1);
  sofa(c, 23, 264, "#775e67");
  sofa(c, 397, 264, "#675b6b");
  plant(c, 16, 269, true);
  plant(c, 453, 269, true);
  rug(c, 189, 263, 104, 16, "#554660");
  fill(c, "#765950", 218, 264, 44, 11);
  fill(c, "#a98365", 218, 263, 44, 3);
  fill(c, "#ddc19e", 243, 265, 5, 3);
  lettering(c, "RECEPTION", 220, 281, "#d3b8a4", 5);
  lettering(c, "BREAK AREA", 58, 275, "#d3b8a4", 5);
  lettering(c, "COFFEE", 372, 275, "#d3b8a4", 5);
  fill(c, "#483b4c", 357, 264, 11, 13);
  fill(c, "#b2988c", 358, 265, 9, 3);
  fill(c, "#d6b9ac", 360, 270, 4, 3);

  fill(c, "#222c39", 9, 10, 5, 5);
  fill(c, "#8bcbb3", 10, 11, 3, 3);
  lettering(
    c,
    "FLOOR " + String(level + 1).padStart(2, "0"),
    18,
    15,
    "#a9b7bf",
    7,
  );
  lettering(c, "DEVELOPMENT OFFICE", 386, 15, "#a9b7bf", 6);
}

const skins = ["#e4af86", "#b87455", "#efc2a2", "#9d5c43", "#d68f6a"];
const coats = [
  "#7bb6a7",
  "#849fc9",
  "#c58ea6",
  "#bda0d5",
  "#dba774",
  "#91b3b9",
];
const hairstyles = ["#463240", "#272939", "#603747", "#765040", "#382a3c"];
function score(id: string) {
  return Array.from(id).reduce(
    (hash, character) => (Math.imul(hash, 31) + character.charCodeAt(0)) >>> 0,
    7,
  );
}
type Direction = "down" | "up" | "left" | "right";
function character(
  c: Paint,
  x: number,
  y: number,
  person: Person,
  time: number,
  moving: boolean,
  direction: Direction,
  reduced: boolean,
) {
  const hash = score(person.kind === "main" ? "orchestrator" : person.id);
  const skin = skins[hash % skins.length],
    hair = hairstyles[(hash >>> 6) % hairstyles.length];
  const coat =
    person.kind === "main" ? "#e1af73" : coats[(hash >>> 3) % coats.length];
  const pose = motionFor(person.status);
  const stride = Math.floor(time / 130) % 4,
    frame = Math.floor(time / 240) % 2;
  const shift = reduced
    ? 0
    : moving
      ? stride % 2
      : pose === "celebrate"
        ? frame * 2
        : pose === "idle"
          ? Math.floor(time / 1000) % 2
          : 0;
  const seated = !moving && ["type", "read", "think"].includes(pose);
  const up = direction === "up";
  fill(c, "#181b2988", x - 7, y - 1, 14, 3);
  y -= shift;
  fill(c, "#252638", x - 5, y - 6, 10, 7);
  const forward = moving && !reduced && stride % 2 === 0 ? 1 : 0;
  fill(c, "#394456", x - 4, y - 4 + forward, 3, 4);
  fill(c, "#394456", x + 1, y - 3 - forward, 3, 4);
  fill(c, "#1b2231", x - 4, y + forward, 3, 1);
  fill(c, "#1b2231", x + 1, y + 1 - forward, 3, 1);
  const slump = seated ? 2 : 0;
  fill(c, "#282631", x - 6, y - 13 + slump, 12, 8);
  fill(c, coat, x - 5, y - 12 + slump, 10, 6);
  fill(c, "#ffffff33", x - 5, y - 12 + slump, 10, 1);
  fill(
    c,
    skin,
    x - 6,
    y - 8 + slump - (pose === "hand" || pose === "celebrate" ? 4 : 0),
    2,
    2,
  );
  fill(c, skin, x + 4, y - 8 + slump - (pose === "celebrate" ? 4 : 0), 2, 2);
  fill(c, "#292434", x - 5, y - 20 + slump, 10, 8);
  fill(c, hair, x - 4, y - 20 + slump, 8, 7);
  fill(c, skin, x - 3, y - 17 + slump, 6, 5);
  fill(c, hair, x - 4, y - 18 + slump, 2, 4);
  if (up) fill(c, hair, x - 4, y - 18 + slump, 8, 6);
  else if (!reduced && pose === "idle" && Math.floor(time / 180) % 25 === 23)
    fill(c, "#6f5150", x - 2, y - 15 + slump, 4, 1);
  else {
    if (direction !== "right") fill(c, "#3b3040", x - 2, y - 15 + slump, 1, 1);
    if (direction !== "left") fill(c, "#3b3040", x + 1, y - 15 + slump, 1, 1);
  }
  if (pose === "read" && !moving) {
    fill(c, "#e6cead", x - 4, y - 7, 8, 3);
    fill(c, "#ae8879", x, y - 7, 1, 3);
  }
  if (pose === "type" && !moving)
    fill(c, "#d4b38b", x + (frame ? -4 : 2), y - 6, 2, 1);
  if (pose === "coffee" && !moving) {
    const lift = reduced ? 0 : (Math.floor(time / 1000) % 2) * 3;
    fill(c, "#f4dbb4", x + 2, y - 8 - lift, 4, 4);
    fill(c, "#8b5233", x + 2, y - 8 - lift, 4, 1);
    fill(c, "#f5eddb", x + 6, y - 7 - lift, 1, 2);
  }
  if (pose === "talk" && !moving)
    fill(c, "#5a3942", x - 1, y - 13, 2 + frame, 1);
  if (pose === "hand" && !moving) fill(c, coat, x - 6, y - 11, 2, 4);
  if (pose === "celebrate" && !moving && !reduced) {
    fill(c, "#e2c18c", x - 8, y - 14 - frame, 1, 2);
    fill(c, "#c3df92", x + 8, y - 16 + frame, 2, 1);
  }
}

export function Portrait({ person }: { person: Person }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current?.getContext("2d");
    if (!c) return;
    fill(c, "#222b3a", 0, 0, 28, 28);
    fill(c, "#2b3948", 2, 2, 24, 24);
    character(c, 14, 24, person, 0, false, "down", true);
  }, [person]);
  return (
    <canvas
      ref={ref}
      width={28}
      height={28}
      role="img"
      aria-label={`${person.name} portrait`}
      style={{
        width: 56,
        height: 56,
        imageRendering: "pixelated",
        borderRadius: 6,
      }}
    />
  );
}

const center = (p: Point) => ({ x: p.x * GRID + 4, y: p.y * GRID + 4 });
const lobby: Point = { x: 29, y: 18 };
const waitingSpots = Array.from({ length: 42 }, (_, index) => ({
  x: 9 + (index % 42),
  y: 16,
}));
export function walkable(x: number, y: number) {
  if (x < 1 || x > 58) return false;
  if (y >= 16 && y <= 19) return true;
  if (y === 34) return x >= 35 && x <= 48;
  if (y >= 30 && y < 34) return x === 41 || x === 42;
  const p = center({ x, y });
  const room = rooms.find(
    (candidate) =>
      p.x >= candidate.x + 4 &&
      p.x <= candidate.x + 84 &&
      p.y >= candidate.y &&
      p.y <= candidate.y + 97,
  );
  if (
    !room ||
    (p.y < room.y + 26 && y !== 20 && y !== 21 && y !== 22 && y !== 23)
  )
    return false;
  const doorway = p.x > room.x + 32 && p.x < room.x + 56;
  if (y === 15 || (y >= 20 && y <= 23)) return doorway;
  return !room.desks.some(
    (desk) => desk.y - 1 === y && Math.abs(desk.x - x) <= 1,
  );
}
type Visitor = {
  person: Person;
  at: Point;
  x: number;
  y: number;
  target: Point;
  next?: Point;
  direction: Direction;
  steppedAt: number;
  changedAt: number;
};
type Settings = {
  people: Person[];
  selected: string;
  onSelect: (id: string) => void;
  zoom: number;
};
type Floor = {
  rooms: Room[];
  people: Person[];
  targets: Map<string, Point>;
};
const chairs = [26, 28].flatMap((y) => [51, 53, 55].map((x) => ({ x, y })));
const coffeeSpots = [44, 46, 43, 47].map((x) => ({ x, y: 34 }));

export function planOffice(people: Person[]) {
  const floor = (layout: Room[]): Floor => ({
    rooms: layout,
    people: [],
    targets: new Map(),
  });
  const floors = [floor(rooms)];
  const floorById = new Map<string, number>();
  const available = new Map(
    rooms
      .filter((r) => r.desks.length)
      .map((room) => [room.id, { room, level: 0, used: 0, number: 1 }]),
  );
  const slots = rooms.filter((r) => r.desks.length);
  let extra = 0,
    meeting = 0;
  const breaks = new Map<number, number>();
  // Reserve desks in roster order so a status change cannot evict a colleague.
  for (const person of people) {
    const id =
      person.kind === "main" ? "orchestrator" : department(person.role);
    const team = available.get(id)!;
    if (team.used === team.room.desks.length) {
      const slot = extra % slots.length;
      team.level = 1 + Math.floor(extra / slots.length);
      extra++;
      if (!floors[team.level]) {
        floors.push(
          floor(
            rooms.map((r) =>
              r.desks.length
                ? { ...r, id: "open", label: "OPEN DESKS", theme: 0 }
                : r,
            ),
          ),
        );
      }
      const template = rooms.find((r) => r.id === id)!;
      team.room = {
        ...slots[slot],
        id,
        theme: template.theme,
        label: template.label + " " + ++team.number,
      };
      floors[team.level].rooms[slot] = team.room;
      team.used = 0;
    }
    let level = team.level;
    let target = team.room.desks[team.used++];
    if (person.meeting || motionFor(person.status) === "talk") {
      if (meeting < chairs.length) {
        level = 0;
        target = chairs[meeting++];
      }
    } else if (person.coffee) {
      const index = breaks.get(level) ?? 0;
      target = coffeeSpots[index] ?? target;
      breaks.set(level, index + 1);
    }
    floors[level].people.push(person);
    floors[level].targets.set(person.id, target);
    floorById.set(person.id, level);
  }
  return { floors, floorById };
}
function agentTag(c: Paint, v: Visitor, selected: boolean, crowded: boolean) {
  const waiting = /approval|blocked|error/.test(v.person.status);
  const label =
    v.person.kind === "main"
      ? "Codex"
      : crowded && v.person.name.length > 7
        ? v.person.name.slice(0, 6) + "…"
        : v.person.name.slice(0, 18);
  const labelWidth = label.length * 3.6 + 6;
  const color = showColor(v.person.status);
  fill(c, "#1a202d", v.x - labelWidth / 2, v.y + 4, labelWidth, 9);
  if (selected) fill(c, color, v.x - labelWidth / 2, v.y + 4, 2, 9);
  lettering(c, label, v.x - labelWidth / 2 + 4, v.y + 11, "#f1eee8", 6);
  if (waiting) {
    fill(
      c,
      v.person.status === "error" ? "#ff785a" : "#e9b271",
      v.x - 4,
      v.y - 31,
      8,
      9,
    );
    fill(c, "#423444", v.x, v.y - 29, 1, 3);
    fill(c, "#423444", v.x, v.y - 25, 1, 1);
  }
}
function dynamicDraw(
  c: Paint,
  visitors: Iterable<Visitor>,
  selected: string,
  time: number,
  reduced: boolean,
) {
  const sorted = [...visitors].sort((a, b) => a.y - b.y);
  for (const v of sorted) {
    const deployed = !v.next && cell(v.at) === cell(v.target);
    const room = rooms.find((r) =>
      r.desks.some((desk) => cell(desk) === cell(v.target)),
    );
    if (
      room &&
      deployed &&
      !["idle", "stopped", "celebrate"].includes(motionFor(v.person.status))
    ) {
      const y = v.y - (room.y >= 164 ? 20 : 22);
      fill(c, "#5f9b91", v.x - 6, y, 13, 7);
      fill(c, "#c1e3b0", v.x - 5, y + 1, 7, 1);
      fill(c, "#335d69", v.x - 5, y + 3, 9, 1);
      const pulse = reduced ? 0 : Math.floor(time / 210) % 5;
      fill(c, "#91c9b1", v.x - 5, y + 5, 2 + pulse, 1);
    }
  }
  for (const v of sorted) {
    if (v.person.id === selected) {
      fill(c, "#183c3b", v.x - 9, v.y, 18, 3);
      fill(c, "#84dac2", v.x - 8, v.y + 2, 16, 1);
    }
    const finished =
      v.person.status === "completed" && time - v.changedAt > 1400;
    const display =
      v.person.coffee && v.at.y === 34
        ? { ...v.person, status: "coffee" }
        : finished
          ? { ...v.person, status: "available" }
          : v.person.meeting && !/approval|error|blocked/.test(v.person.status)
            ? { ...v.person, status: "meeting" }
            : v.person;
    character(c, v.x, v.y, display, time, !!v.next, v.direction, reduced);
    agentTag(
      c,
      v,
      v.person.id === selected,
      sorted.some(
        (other) =>
          other !== v &&
          Math.abs(other.y - v.y) < 10 &&
          Math.abs(other.x - v.x) < 72,
      ),
    );
  }
}
function makeCanvas(w: number, h: number) {
  const canvas = document.createElement("canvas");
  canvas.width = w * 3;
  canvas.height = h * 3;
  canvas.getContext("2d")?.scale(3, 3);
  return canvas;
}

export default function Office(props: Settings) {
  const { floors, floorById } = React.useMemo(
    () => planOffice(props.people),
    [props.people],
  );
  const selectedFloor = floorById.get(props.selected) ?? 0;
  const [browse, setBrowse] = useState<number | null>(null);
  useEffect(() => setBrowse(null), [props.selected, selectedFloor]);
  const level = Math.min(browse ?? selectedFloor, floors.length - 1);
  const floor = floors[level];
  const focus = (id: string) => {
    setBrowse(null);
    props.onSelect(id);
  };
  return (
    <>
      <FloorView
        key={level + ":" + floor.rooms.map((r) => r.label).join("|")}
        {...props}
        people={floor.people}
        onSelect={focus}
        floor={floor}
        level={level}
      />
      {floors.length > 1 && (
        <select
          className="floor-picker"
          aria-label="Office floor"
          value={level}
          onChange={(e) => setBrowse(Number(e.target.value))}
        >
          {floors.map((f, i) => (
            <option key={i} value={i}>
              Floor {i + 1} · {f.people.length}{" "}
              {f.people.length === 1 ? "agent" : "agents"}
            </option>
          ))}
        </select>
      )}
      <select
        className="agent-picker"
        aria-label="Focus office agent"
        value={level === selectedFloor ? props.selected : ""}
        onChange={(event) => focus(event.target.value)}
      >
        <option value="" disabled>
          Focus agent
        </option>
        {props.people.map((person) => (
          <option key={person.id} value={person.id}>
            {person.name} · {person.status}
            {floors.length > 1
              ? " · Floor " + (floorById.get(person.id)! + 1)
              : ""}
          </option>
        ))}
      </select>
    </>
  );
}

function FloorView(props: Settings & { floor: Floor; level: number }) {
  const live = useRef(props);
  live.current = props;
  const world = useRef<HTMLDivElement>(null);
  const view = useRef<HTMLDivElement>(null);
  const hits = useRef(new Map<string, HTMLButtonElement>());
  const visitors = useRef(new Map<string, Visitor>());
  const [pan, setPan] = useState<Point>({ x: 0, y: 0 });
  const [bounds, setBounds] = useState({ width: WIDTH, height: HEIGHT });
  const drag = useRef<{
    x: number;
    y: number;
    pan: Point;
    moved: boolean;
  } | null>(null);
  const scale =
    Math.min(bounds.width / WIDTH, bounds.height / HEIGHT) * props.zoom;
  useEffect(() => {
    const node = view.current;
    if (!node) return;
    const observer = new ResizeObserver(([entry]) =>
      setBounds({
        width: entry.contentRect.width,
        height: entry.contentRect.height,
      }),
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    const node = world.current;
    if (!node) return;
    const map = makeCanvas(WIDTH, HEIGHT);
    const layer = makeCanvas(WIDTH, HEIGHT);
    const background = map.getContext("2d");
    const foreground = layer.getContext("2d");
    if (!background || !foreground) return;
    mapArtwork(background, props.floor.rooms, props.level);
    node.append(map, layer);
    let redraw = () => {};
    let destroy = () => {};
    let frameId = 0,
      previous = 0;
    let disposed = false;
    let lastPeople: Person[] | null = null;
    let targets = new Map<string, Point>();
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    void import("pixi.js")
      .then(async ({ Application, CanvasSource, Sprite, Texture }) => {
        if (disposed) return;
        const app = new Application();
        try {
          await app.init({
            width: WIDTH,
            height: HEIGHT,
            antialias: false,
            resolution: 3,
            autoStart: false,
            preference: "webgl",
            background: "#101924",
            hello: false,
          });
        } catch {
          return;
        }
        if (disposed) {
          app.destroy(true, { children: true });
          return;
        }
        const mapTexture = new Texture({
          source: new CanvasSource({ resource: map, scaleMode: "nearest" }),
        });
        const layerTexture = new Texture({
          source: new CanvasSource({ resource: layer, scaleMode: "nearest" }),
        });
        const mapSprite = new Sprite(mapTexture);
        const layerSprite = new Sprite(layerTexture);
        mapSprite.width = layerSprite.width = WIDTH;
        mapSprite.height = layerSprite.height = HEIGHT;
        app.stage.addChild(mapSprite, layerSprite);
        node.append(app.canvas);
        map.remove();
        layer.remove();
        redraw = () => {
          layerTexture.source.update();
          app.render();
        };
        destroy = () =>
          app.destroy(true, {
            children: true,
            texture: true,
            textureSource: true,
          });
      })
      .catch(() => {
        // Stacked nearest-neighbor canvases remain available when WebGL is disabled.
      });
    const frame = (time: number) => {
      if (disposed) return;
      frameId = requestAnimationFrame(frame);
      if (!view.current?.clientWidth) return;
      const moving = [...visitors.current.values()].some(
        (v) =>
          v.next ||
          cell(v.at) !== cell(v.target) ||
          time - v.changedAt < 1500 ||
          ![
            "available",
            "offline",
            "idle",
            "completed",
            "error",
            "interrupted",
          ].includes(v.person.status),
      );
      if (time - previous < (moving ? 32 : 160)) return;
      const elapsed = Math.min(90, time - previous);
      previous = time;
      const { people, selected } = live.current;
      if (lastPeople !== people) {
        targets = live.current.floor.targets;
        for (const id of visitors.current.keys())
          if (!targets.has(id)) visitors.current.delete(id);
        for (const person of people) {
          const target = targets.get(person.id);
          if (!target) continue;
          const visitor = visitors.current.get(person.id);
          if (visitor) {
            if (person.status !== visitor.person.status)
              visitor.changedAt = time;
            visitor.person = person;
            visitor.target = target;
            continue;
          }
          const at =
            person.kind === "main" || !lastPeople
              ? target
              : (waitingSpots.find(
                  (p) =>
                    ![...visitors.current.values()].some(
                      (v) => cell(v.at) === cell(p),
                    ),
                ) ?? lobby);
          visitors.current.set(person.id, {
            person,
            at,
            ...center(at),
            target,
            direction: "down",
            steppedAt: 0,
            changedAt: time,
          });
        }
        lastPeople = people;
      }
      const occupied = new Set(
        [...visitors.current.values()].flatMap((v) =>
          v.next ? [cell(v.at), cell(v.next)] : [cell(v.at)],
        ),
      );
      for (const visitor of visitors.current.values()) {
        let next = visitor.next;
        if (
          !next &&
          cell(visitor.at) !== cell(visitor.target) &&
          time - visitor.steppedAt > 60
        ) {
          visitor.steppedAt = time;
          next = findPath(
            visitor.at,
            visitor.target,
            (x, y) => walkable(x, y) && !occupied.has(cell({ x, y })),
          )[0];
          if (next) {
            visitor.next = next;
            occupied.add(cell(next));
            visitor.direction =
              next.x > visitor.at.x
                ? "right"
                : next.x < visitor.at.x
                  ? "left"
                  : next.y < visitor.at.y
                    ? "up"
                    : "down";
          }
        }
        if (next) {
          const point = center(next),
            amount = reduced.matches ? 8 : elapsed * 0.055;
          visitor.x +=
            Math.sign(point.x - visitor.x) *
            Math.min(Math.abs(point.x - visitor.x), amount);
          visitor.y +=
            Math.sign(point.y - visitor.y) *
            Math.min(Math.abs(point.y - visitor.y), amount);
          if (visitor.x === point.x && visitor.y === point.y) {
            occupied.delete(cell(visitor.at));
            visitor.at = next;
            visitor.next = undefined;
            if (cell(next) === cell(visitor.target)) visitor.direction = "down";
          }
        }
      }
      for (const [id, button] of hits.current) {
        const actor = visitors.current.get(id);
        if (!actor) {
          button.hidden = true;
          continue;
        }
        button.hidden = false;
        const pos =
          "translate(" +
          Math.round(actor.x - 8) +
          "px," +
          Math.round(actor.y - 21) +
          "px)";
        if (button.style.transform !== pos) button.style.transform = pos;
        const pose = actor.next
          ? "walking"
          : actor.person.coffee && actor.at.y === 34
            ? "coffee"
            : actor.person.meeting
              ? "talk"
              : motionFor(actor.person.status);
        if (button.dataset.pose !== pose) button.dataset.pose = pose;
      }
      foreground.clearRect(0, 0, WIDTH, HEIGHT);
      dynamicDraw(
        foreground,
        visitors.current.values(),
        selected,
        time,
        reduced.matches,
      );
      redraw();
    };
    frameId = requestAnimationFrame(frame);
    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      destroy();
      map.remove();
      layer.remove();
    };
  }, []);

  return (
    <div
      ref={view}
      aria-label="Development office"
      style={{
        position: "absolute",
        inset: 0,
        overflow: "hidden",
        background: "#0f1823",
        touchAction: "none",
      }}
    >
      <div
        style={{
          position: "absolute",
          left: "50%",
          top: "50%",
          width: WIDTH,
          height: HEIGHT,
          transform: `translate(-50%,-50%) translate(${pan.x}px,${pan.y}px) scale(${scale})`,
          transformOrigin: "center",
        }}
      >
        <div
          className="agentopia-floor"
          ref={world}
          style={{ position: "absolute", inset: 0 }}
        />
        {props.people.map((person) => (
          <button
            key={person.id}
            ref={(el) => {
              if (el) hits.current.set(person.id, el);
              else hits.current.delete(person.id);
            }}
            aria-label={"Select " + person.name}
            title={
              person.name +
              " · " +
              person.status +
              " · " +
              person.task.slice(0, 140)
            }
            className="agent-hit"
            data-kind={person.kind}
            onClick={() => props.onSelect(person.id)}
          />
        ))}
        <style>
          {
            ".agentopia-floor canvas{position:absolute;inset:0;width:100%;height:100%;image-rendering:pixelated}"
          }
        </style>
        <div
          className="agentopia-floor"
          style={{
            position: "absolute",
            inset: 0,
            zIndex: 1,
            cursor: drag.current ? "grabbing" : "grab",
          }}
          onDoubleClick={() => setPan({ x: 0, y: 0 })}
          onPointerCancel={() => {
            drag.current = null;
          }}
          onPointerDown={(event) => {
            if (event.button !== 0) return;
            event.currentTarget.setPointerCapture(event.pointerId);
            drag.current = {
              x: event.clientX,
              y: event.clientY,
              pan,
              moved: false,
            };
          }}
          onPointerMove={(event) => {
            if (!drag.current) return;
            const dx = event.clientX - drag.current.x,
              dy = event.clientY - drag.current.y;
            if (Math.hypot(dx, dy) > 4) drag.current.moved = true;
            if (drag.current.moved)
              setPan({
                x: drag.current.pan.x + dx,
                y: drag.current.pan.y + dy,
              });
          }}
          onPointerUp={(event) => {
            const moved = drag.current?.moved;
            drag.current = null;
            if (moved) return;
            const rect = event.currentTarget.getBoundingClientRect();
            const x = (event.clientX - rect.x) / scale,
              y = (event.clientY - rect.y) / scale;
            const person = [...visitors.current.values()]
              .reverse()
              .find((v) => {
                const desk = center(v.target);
                return (
                  (Math.abs(v.x - x) < 14 && y >= v.y - 28 && y <= v.y + 14) ||
                  (Math.abs(desk.x - x) < 14 &&
                    y >= desk.y - 23 &&
                    y <= desk.y + 14)
                );
              });
            if (person) props.onSelect(person.person.id);
          }}
        />
      </div>
      {props.zoom !== 1 && (
        <button
          type="button"
          onClick={() => setPan({ x: 0, y: 0 })}
          style={{ position: "absolute", right: 10, bottom: 48, zIndex: 2 }}
        >
          Center map
        </button>
      )}
    </div>
  );
}
