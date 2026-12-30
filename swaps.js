// Finds the swaps that let one person drop a shift without breaking anyone's rest.
// A move is { from, to, day, code }: person `to` works the shift of person `from`.
(function (root) {
  const DAY = 24 * 60;

  function isWork(rota, code) {
    return rota.codes[code].kind === "work";
  }

  function hours(rota, code) {
    const shift = rota.codes[code];
    return (shift.end - shift.start) / 60;
  }

  function shiftsOf(rota, person) {
    return rota.people[person].cells
      .map((code, day) => ({ person, day, code }))
      .filter((shift) => isWork(rota, shift.code));
  }

  function restGaps(rota, cells) {
    const worked = cells.map((code, day) => ({ code, day })).filter((s) => isWork(rota, s.code));
    return worked.slice(1).map((next, i) => {
      const previous = worked[i];
      const end = previous.day * DAY + rota.codes[previous.code].end;
      const start = next.day * DAY + rota.codes[next.code].start;
      return {
        id: `${previous.day}${previous.code}>${next.day}${next.code}`,
        rest: (start - end) / 60,
        label: `between ${rota.days[previous.day]} and ${rota.days[next.day]}`,
      };
    });
  }

  function longestRun(rota, cells) {
    let run = 0;
    let longest = 0;
    for (const code of cells) {
      run = isWork(rota, code) ? run + 1 : 0;
      longest = Math.max(longest, run);
    }
    return longest;
  }

  // Problems that were already in the rota are not the swap's fault, so only new ones count.
  function newProblem(rota, before, after, rules) {
    const known = new Set(restGaps(rota, before).map((gap) => gap.id));
    const short = restGaps(rota, after).find((gap) => gap.rest < rules.minRest && !known.has(gap.id));
    if (short && short.rest < 0) return `shifts would overlap ${short.label}`;
    if (short) return `only ${Number(short.rest.toFixed(1))} h rest ${short.label}`;
    const run = longestRun(rota, after);
    if (run > Math.max(rules.maxDays, longestRun(rota, before))) return `${run} working days in a row`;
    return null;
  }

  // Why this person can't give one shift away and take another. Returns null when they can.
  function reasonAgainst(rota, person, give, take, rules) {
    const before = rota.people[person].cells;
    if (!give || give.day !== take.day) {
      const kind = rota.codes[before[take.day]].kind;
      if (kind === "leave") return "not available that day";
      if (kind === "work") return "already works that day";
    }
    const after = [...before];
    if (give) after[give.day] = "";
    after[take.day] = take.code;
    return newProblem(rota, before, after, rules);
  }

  function dayDistance(moves) {
    const days = moves.map((move) => move.day);
    return Math.max(...days) - Math.min(...days);
  }

  // Lower is better: similar hours for everyone first, then shifts that are close together.
  function score(rota, moves) {
    const unfairHours = moves.reduce((sum, move, i) => {
      const givenInReturn = moves[(i + 1) % moves.length];
      return sum + Math.abs(hours(rota, move.code) - hours(rota, givenInReturn.code));
    }, 0);
    return unfairHours + dayDistance(moves) / 2;
  }

  const toMove = (shift, to) => ({ from: shift.person, to, day: shift.day, code: shift.code });
  const sameShift = (a, b) => a.day === b.day && a.code === b.code;
  const shiftKey = (shift) => `${shift.person}:${shift.day}`;

  // options: { me, day, blockedDays: Set, sameDayOk, minRest, maxDays }
  function findSwaps(rota, options) {
    const { me, day, blockedDays, sameDayOk } = options;
    rota.codes[""] ??= { kind: "off" };
    const mine = { person: me, day, code: rota.people[me].cells[day] };
    const team = rota.people.map((_, i) => i)
      .filter((i) => i !== me && rota.people[i].role === rota.people[me].role);

    const canGiveFor = (person, give, take) => !reasonAgainst(rota, person, give, take, options);
    const iCanTake = (shift) => !blockedDays.has(shift.day) && (sameDayOk || shift.day !== day)
      && !sameShift(shift, mine) && canGiveFor(me, mine, shift);

    const cover = [];
    const refused = [];
    for (const person of team) {
      const reason = reasonAgainst(rota, person, null, mine, options);
      if (reason) refused.push({ person, reason });
      else cover.push({ person });
    }

    const theirShifts = team.flatMap((person) => shiftsOf(rota, person));
    const wanted = theirShifts.filter(iCanTake);
    const freeing = theirShifts.filter((shift) => !sameShift(shift, mine) && canGiveFor(shift.person, shift, mine));

    const freeingKeys = new Set(freeing.map(shiftKey));
    const direct = wanted.filter((shift) => freeingKeys.has(shiftKey(shift)))
      .map((shift) => [toMove(mine, shift.person), toMove(shift, me)]);
    const directKeys = new Set(direct.map((moves) => `${moves[1].from}:${moves[1].day}`));

    // first takes my shift, second takes first's shift, and I take second's shift.
    // Shifts that already work as a two-person swap are left out.
    const bestByPair = new Map();
    for (const first of freeing.filter((shift) => !directKeys.has(shiftKey(shift)))) {
      for (const second of wanted.filter((shift) => !directKeys.has(shiftKey(shift)))) {
        if (first.person === second.person || sameShift(first, second)) continue;
        if (!canGiveFor(second.person, second, first)) continue;
        const moves = [toMove(mine, first.person), toMove(first, second.person), toMove(second, me)];
        const pair = `${first.person}:${second.person}`;
        const best = bestByPair.get(pair);
        if (!best || score(rota, moves) < score(rota, best)) bestByPair.set(pair, moves);
      }
    }

    const byScore = (a, b) => score(rota, a) - score(rota, b);
    return { direct: direct.sort(byScore), threeWay: [...bestByPair.values()].sort(byScore), cover, refused };
  }

  const api = { findSwaps, hours, newProblem };
  if (typeof module !== "undefined") module.exports = api;
  else root.Swaps = api;
})(this);
