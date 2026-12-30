// Turns text pasted from a spreadsheet into a rota object:
// { days: ["Mon 5", ...], people: [{ name, role, cells: ["E", ...] }], codes: { E: shift } }
// A shift is { kind: "work" | "off" | "leave", start, end, guessed }, in minutes after midnight.
(function (root) {
  const DAY = 24 * 60;
  const OFF = ["", "-", "–", "x", "r", "rd", "do", "off", "rest", "day off"];
  const LEAVE = ["al", "a/l", "hol", "holiday", "leave", "annual leave", "sick", "study", "vacation"];
  const USUAL_HOURS = {
    e: [7, 15], early: [7, 15], m: [7, 15], morning: [7, 15],
    l: [14, 22], late: [14, 22], d: [8, 17], day: [8, 17],
    ld: [8, 20.5], "long day": [8, 20.5], n: [22, 31], night: [22, 31],
  };
  const TIME = "(\\d{1,2})(?:[:.h](\\d{2})?)?\\s*(am|pm)?";
  const TIME_RANGE = new RegExp(`^${TIME}\\s*(?:-|–|—|to)\\s*${TIME}$`, "i");

  function toMinutes(hour, minute, half) {
    let h = Number(hour);
    if (/pm/i.test(half) && h < 12) h += 12;
    if (/am/i.test(half) && h === 12) h = 0;
    return h * 60 + Number(minute || 0);
  }

  function readTimeRange(text) {
    const match = text.match(TIME_RANGE);
    if (!match) return null;
    const start = toMinutes(match[1], match[2], match[3]);
    let end = toMinutes(match[4], match[5], match[6]);
    if (start >= DAY || end > DAY) return null;
    const unclear = !match[3] && !match[6] && start <= 720 && end <= 720 && !/^0/.test(text);
    if (unclear && end <= start) end += 720; // "9-5" means 09:00 to 17:00
    if (end <= start) end += DAY; // the shift ends the next morning
    return { kind: "work", start, end, guessed: unclear };
  }

  function readShift(code) {
    const text = code.trim().toLowerCase();
    if (OFF.includes(text)) return { kind: "off" };
    if (LEAVE.includes(text)) return { kind: "leave" };
    const range = readTimeRange(text);
    if (range) return range;
    const [start, end] = USUAL_HOURS[text] || [9, 17];
    return { kind: "work", start: start * 60, end: end * 60, guessed: true };
  }

  function splitRows(text) {
    const lines = text.replace(/\r/g, "").split("\n").filter((line) => line.trim());
    if (!lines.length) return [];
    const count = (mark) => lines[0].split(mark).length;
    const separator = ["\t", ";", ",", "|"].sort((a, b) => count(b) - count(a))[0];
    return lines.map((line) => line.split(separator).map((cell) => cell.trim().replace(/^"|"$/g, "")));
  }

  function readHeader(rows) {
    const header = rows.shift();
    const hasSecondLine = rows.length && !rows[0][0] && rows[0].some(Boolean);
    if (!hasSecondLine) return header;
    const second = rows.shift();
    return header.map((title, i) => [title, second[i]].filter(Boolean).join(" "));
  }

  function uniqueName(name, used) {
    let result = name;
    for (let n = 2; used.has(result); n++) result = `${name} (${n})`;
    used.add(result);
    return result;
  }

  function parseRota(text) {
    const rows = splitRows(text);
    if (rows.length < 3 || rows[0].length < 3) {
      throw new Error("I need a table with days across the top and at least two people down the side.");
    }
    const header = readHeader(rows);
    const roleColumn = header.findIndex((title, i) => i > 0 && /^(role|grade|team|skill|position|job)$/i.test(title));
    const notADay = /^(total|hours|hrs|notes?|contract|comments?)\b/i;
    const dayColumns = header.map((_, i) => i)
      .filter((i) => i > 0 && i !== roleColumn && header[i] && !notADay.test(header[i]));

    const used = new Set();
    const people = rows.filter((row) => row[0]).map((row) => ({
      name: uniqueName(row[0], used),
      role: roleColumn > 0 ? row[roleColumn] || "" : "",
      cells: dayColumns.map((i) => row[i] || ""),
    }));
    if (people.length < 2 || dayColumns.length < 2) {
      throw new Error("I need at least two people and two days to look for a swap.");
    }

    const codes = {};
    people.forEach((person) => person.cells.forEach((code) => { codes[code] ??= readShift(code); }));
    return { days: dayColumns.map((i) => header[i]), people, codes };
  }

  const api = { parseRota, readShift };
  if (typeof module !== "undefined") module.exports = api;
  else root.Rota = api;
})(this);
