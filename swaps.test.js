// Run with: node --test
const test = require("node:test");
const assert = require("node:assert");
const { parseRota, readShift } = require("./rota.js");
const { findSwaps, newProblem } = require("./swaps.js");

const table = (...rows) => rows.map((row) => row.split(" ").join("\t")).join("\n");
const search = (rota, extra) => findSwaps(rota, {
  me: 0, day: 0, blockedDays: new Set(), sameDayOk: false, minRest: 11, maxDays: 6, ...extra,
});

test("reads shift times written in different ways", () => {
  const range = (text) => { const s = readShift(text); return [s.start / 60, s.end / 60]; };
  assert.deepStrictEqual(range("09:00-17:30"), [9, 17.5]);
  assert.deepStrictEqual(range("9-5"), [9, 17]);
  assert.deepStrictEqual(range("2pm-10pm"), [14, 22]);
  assert.deepStrictEqual(range("22:00–06:00"), [22, 30]);
  assert.deepStrictEqual(range("7h-15h"), [7, 15]);
  assert.strictEqual(readShift("AL").kind, "leave");
  assert.strictEqual(readShift("").kind, "off");
});

test("reads two header rows, a role column and a total column", () => {
  const rota = parseRota("Name\tRole\tMon\tTue\tTotal\n\t\t5\t6\t\nAna\tNurse\tE\t\t8\nBen\tNurse\t\tL\t8");
  assert.deepStrictEqual(rota.days, ["Mon 5", "Tue 6"]);
  assert.deepStrictEqual(rota.people[1], { name: "Ben", role: "Nurse", cells: ["", "L"] });
});

test("finds a two-person swap", () => {
  const { direct } = search(parseRota(table("- Mon Tue Wed", "Me E - -", "Ana - - E")));
  assert.strictEqual(direct.length, 1);
  assert.deepStrictEqual(direct[0][1], { from: 1, to: 0, day: 2, code: "E" });
});

test("refuses a swap that leaves too little rest", () => {
  const rota = parseRota(table("- Mon Tue Wed Thu", "Me L - - -", "Ana - E - E"));
  const result = search(rota);
  assert.match(result.refused[0].reason, /only 9 h rest/);
  assert.deepStrictEqual(result.direct.map((moves) => moves[1].day), [1]); // giving Tue away removes the clash
});

test("respects leave, blocked days and roles", () => {
  const onLeave = search(parseRota(table("- Mon Tue Wed", "Me E - -", "Ana AL - E")));
  assert.strictEqual(onLeave.direct.length + onLeave.cover.length, 0);
  const rota = parseRota(table("- Mon Tue Wed", "Me E - -", "Ana - - E"));
  assert.strictEqual(search(rota, { blockedDays: new Set([2]) }).direct.length, 0);
  const roles = parseRota(table("Name Role Mon Tue", "Me Cook E -", "Ana Waiter - E"));
  assert.strictEqual(search(roles).direct.length, 0);
});

test("finds a three-way swap when no two-person swap works", () => {
  // I can't work Tue, and Cem is busy on Mon, so Ana and Cem are both needed.
  const rota = parseRota(table("- Mon Tue Wed", "Me E - -", "Ana - E -", "Cem E - E"));
  const result = search(rota, { blockedDays: new Set([1]) });
  assert.strictEqual(result.direct.length, 0);
  assert.strictEqual(result.threeWay.length, 1);
  assert.deepStrictEqual(result.threeWay[0].map((move) => [move.from, move.to, move.day]), [[0, 1, 0], [1, 2, 1], [2, 0, 2]]);
});

test("every swap found in random rotas keeps all shifts covered and everyone rested", () => {
  let seed = 7;
  const random = (n) => (seed = (seed * 48271) % 2147483647) % n;
  const codes = ["E", "L", "N", "LD", "-", "-", "AL"];
  let checked = 0;
  for (let round = 0; round < 150; round++) {
    const rows = Array.from({ length: 7 }, (_, p) => [`P${p}`, ...Array.from({ length: 10 }, () => codes[random(7)])].join(" "));
    const rota = parseRota(table(["-", ..."abcdefghij"].join(" "), ...rows));
    const day = rota.people[0].cells.findIndex((code) => rota.codes[code].kind === "work");
    if (day < 0) continue;
    const { direct, threeWay } = search(rota, { day });
    for (const moves of [...direct, ...threeWay]) {
      const after = rota.people.map((person) => [...person.cells]);
      moves.forEach((move) => { after[move.from][move.day] = ""; });
      moves.forEach((move) => {
        assert.notStrictEqual(rota.codes[after[move.to][move.day]].kind, "work");
        after[move.to][move.day] = move.code;
      });
      after.forEach((cells, p) => {
        assert.strictEqual(newProblem(rota, rota.people[p].cells, cells, { minRest: 11, maxDays: 6 }), null);
      });
      assert.strictEqual(rota.codes[after[0][day]].kind, "off");
      checked++;
    }
  }
  assert.ok(checked > 100, `only ${checked} swaps checked`);
});
