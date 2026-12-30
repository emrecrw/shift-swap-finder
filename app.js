// Connects the page to rota.js (reading the rota) and swaps.js (finding swaps).
(function () {
  const EXAMPLE = [
    "Name	Mon 4	Tue 5	Wed 6	Thu 7	Fri 8	Sat 9	Sun 10	Mon 11	Tue 12	Wed 13	Thu 14	Fri 15",
    "Maya	E	E			L	L		N	N			E",
    "Ana		L	L	L	E			E	E		L	L",
    "Cem	L		E	E		E	E	L		L	E	",
    "Lucas	N	N			E	N	N			E	E	",
    "Ines	E	E	L		N			L	L	L		E",
    "Omar		E	E	AL	AL	AL	AL		E	E	N	N",
    "Zoe	L	L		N	N		L			N		L",
  ].join("\n");
  const SHOWN_AT_FIRST = 6;
  const $ = (id) => document.getElementById(id);
  const state = { rota: null, me: 0, day: null, blockedDays: new Set(), showAll: false };

  function el(tag, props = {}, ...children) {
    const node = Object.assign(document.createElement(tag), props);
    node.append(...children.filter((child) => child !== null));
    return node;
  }

  const clock = (minutes) => {
    const m = minutes % 1440;
    return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
  };
  const times = (code) => `${clock(state.rota.codes[code].start)}–${clock(state.rota.codes[code].end)}`;
  const nameOf = (person) => state.rota.people[person].name;
  const isWork = (code) => state.rota.codes[code].kind === "work";
  const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

  function colour(code) {
    const { kind, start } = state.rota.codes[code];
    if (kind !== "work") return kind;
    if (start >= 300 && start < 720) return "morning";
    return start >= 720 && start < 1140 ? "late" : "night";
  }

  // Shift codes that are already times ("9-17") don't need the times repeated.
  const shiftText = (code) => (/\d/.test(code) ? times(code) : `${code}, ${times(code)}`);

  function loadRota(text, isExample) {
    state.rota = Rota.parseRota(text);
    Object.assign(state, { me: 0, day: null, blockedDays: new Set(), showAll: false });
    $("example-note").hidden = !isExample;
    $("me").replaceChildren(...state.rota.people.map((p, i) => el("option", { value: i, textContent: p.name })));
    const guessed = Object.values(state.rota.codes).some((shift) => shift.guessed);
    $("settings-title").textContent = guessed && !isExample
      ? "Shift times and rest rules: I guessed some times, please check them"
      : "Shift times and rest rules";
    $("settings").open = guessed && !isExample;
    renderCodes();
    render();
  }

  function renderCodes() {
    const rows = Object.entries(state.rota.codes).filter(([code]) => code).map(([code, shift]) => {
      const select = el("select", { ariaLabel: `What ${code} means` },
        ...[["work", "Works"], ["off", "Free day"], ["leave", "Not available"]]
          .map(([value, label]) => el("option", { value, textContent: label, selected: shift.kind === value })));
      const start = el("input", { type: "time", value: clock(shift.start ?? 540), ariaLabel: `${code} starts` });
      const end = el("input", { type: "time", value: clock(shift.end ?? 1020), ariaLabel: `${code} ends` });
      const update = () => {
        const [from, to] = [start, end].map((input) => {
          const [h, m] = (input.value || "00:00").split(":").map(Number);
          return h * 60 + m;
        });
        state.rota.codes[code] = { kind: select.value, start: from, end: to <= from ? to + 1440 : to };
        start.hidden = end.hidden = select.value !== "work";
        if (state.day !== null && !isWork(state.rota.people[state.me].cells[state.day])) state.day = null;
        render();
      };
      [select, start, end].forEach((input) => input.addEventListener("change", update));
      start.hidden = end.hidden = shift.kind !== "work";
      return el("div", { className: "code" }, el("b", { textContent: code }), select, start, end);
    });
    $("codes").replaceChildren(...rows);
  }

  function toggleDay(day, code) {
    if (isWork(code)) state.day = state.day === day ? null : day;
    else if (!state.blockedDays.delete(day)) state.blockedDays.add(day);
    state.showAll = false;
    render();
    $(`day-${day}`).focus();
  }

  function myCell(code, day) {
    const dropped = state.day === day;
    const kept = state.blockedDays.has(day) && !isWork(code);
    const button = el("button", { id: `day-${day}`, type: "button", textContent: kept ? "Keep" : code || "–" });
    button.ariaPressed = String(dropped || kept);
    button.ariaLabel = `${state.rota.days[day]}: ${isWork(code) ? `${shiftText(code)}. Can’t work this shift` : "keep this day free"}`;
    button.addEventListener("click", () => toggleDay(day, code));
    return el("td", { className: dropped ? "drop" : colour(code) }, button);
  }

  function renderGrid() {
    const { days, people } = state.rota;
    const head = el("tr", {}, el("td"), ...days.map((day) => el("th", { scope: "col", textContent: day })));
    const rows = people.map((person, p) => el("tr", { className: p === state.me ? "mine" : "" },
      el("th", { scope: "row", textContent: person.name, title: person.name }),
      ...person.cells.map((code, day) => {
        if (p !== state.me) return el("td", { className: colour(code), textContent: code });
        return state.rota.codes[code].kind === "leave" ? el("td", { className: "leave", textContent: code }) : myCell(code, day);
      })));
    $("grid").replaceChildren(el("thead", {}, head), el("tbody", {}, ...rows));
  }

  function describeMove(move) {
    const who = move.to === state.me ? "You work" : `${nameOf(move.to)} works`;
    const whose = move.from === state.me ? "your" : `${nameOf(move.from)}’s`;
    return `${who} ${whose} ${state.rota.days[move.day]} shift (${shiftText(move.code)})`;
  }

  function writeMessage(moves) {
    const shift = (move) => `${state.rota.days[move.day]} shift (${shiftText(move.code)})`;
    const rest = `It leaves everyone at least ${$("min-rest").value} h of rest around the new shifts.`;
    if (moves.length === 2) {
      return `Hi ${nameOf(moves[0].to)}, could we swap shifts? You would work my ${shift(moves[0])} and I would work your ${shift(moves[1])}. ${rest} Does that work for you?`;
    }
    const [first, second] = [nameOf(moves[0].to), nameOf(moves[1].to)];
    return `Hi ${first} and ${second}, could we do a three-way swap? ${first} would work my ${shift(moves[0])}, ${second} would work ${first}’s ${shift(moves[1])}, and I would work ${second}’s ${shift(moves[2])}. ${rest} Does that work for you both?`;
  }

  function hoursNote(moves) {
    const changes = moves.map((move, i) => {
      const given = moves[(i + 1) % moves.length];
      const change = Swaps.hours(state.rota, move.code) - Swaps.hours(state.rota, given.code);
      const amount = `${Number(Math.abs(change).toFixed(1))} h ${change > 0 ? "more" : "less"}`;
      return change ? `${move.to === state.me ? "you work" : `${nameOf(move.to)} works`} ${amount}` : null;
    }).filter(Boolean);
    const text = changes.join(", ") || "Same hours for everyone";
    return text[0].toUpperCase() + text.slice(1) + ".";
  }

  async function copyMessage(button, message) {
    try {
      await navigator.clipboard.writeText(message);
      button.textContent = "Copied";
    } catch {
      const box = el("textarea", { value: message, readOnly: true, rows: 6, ariaLabel: "Message to copy" });
      button.replaceWith(box);
      box.select();
    }
  }

  function swapCard(moves) {
    const names = moves.slice(0, -1).map((move) => nameOf(move.to)).join(" and ");
    const button = el("button", { type: "button", textContent: "Copy the message to send" });
    button.addEventListener("click", () => copyMessage(button, writeMessage(moves)));
    return el("li", {}, el("h4", { textContent: `With ${names}` }),
      ...moves.map((move) => el("div", { className: "move" },
        el("span", { className: `chip ${colour(move.code)}`, textContent: state.rota.days[move.day] }),
        el("span", { textContent: describeMove(move) }))),
      el("span", { className: "small", textContent: hoursNote(moves) }), button);
  }

  function swapList(title, swaps, emptyText) {
    const shown = state.showAll ? swaps : swaps.slice(0, SHOWN_AT_FIRST);
    return [
      el("h3", { textContent: `${title} (${swaps.length})` }),
      swaps.length ? el("ul", { className: "cards" }, ...shown.map(swapCard)) : el("p", { textContent: emptyText }),
    ];
  }

  function renderResults() {
    const title = el("h2", { id: "results-title", textContent: "Swaps that work" });
    if (state.day === null) {
      $("results").replaceChildren(title, el("p", { textContent: "Tap one of your shifts in the rota to see who can swap." }));
      return;
    }
    const { direct, threeWay, cover, refused } = Swaps.findSwaps(state.rota, {
      me: state.me, day: state.day, blockedDays: state.blockedDays, sameDayOk: $("same-day").checked,
      minRest: Number($("min-rest").value), maxDays: Number($("max-days").value) || 1,
    });
    const shift = `${state.rota.days[state.day]} (${shiftText(state.rota.people[state.me].cells[state.day])})`;
    title.textContent = `To drop ${shift}, you have ${plural(direct.length + threeWay.length, "swap")}`;

    const more = el("button", { type: "button", textContent: "Show all swaps" });
    more.addEventListener("click", () => { state.showAll = true; renderResults(); });
    const hasMore = !state.showAll && Math.max(direct.length, threeWay.length) > SHOWN_AT_FIRST;

    $("results").replaceChildren(title,
      ...swapList("Swaps with one person", direct, "Nobody can trade directly with you for this shift."),
      ...swapList("Three-way swaps", threeWay, "No three-way swap adds anyone new."),
      ...(hasMore ? [more] : []),
      el("h3", { textContent: "Could take it with nothing in return" }),
      el("p", { textContent: cover.map(({ person }) => nameOf(person)).join(", ") || "Nobody is free and rested enough." }),
      refused.length ? el("details", {}, el("summary", { textContent: "Who can’t simply take it, and why" }),
        el("ul", { className: "reasons" }, ...refused.map(({ person, reason }) => el("li", { textContent: `${nameOf(person)}: ${reason}` })))) : "");
  }

  function render() {
    renderGrid();
    renderResults();
  }

  $("paste-form").addEventListener("submit", (event) => {
    event.preventDefault();
    $("paste-error").textContent = "";
    try {
      loadRota($("rota-text").value, false);
      $("rota-title").scrollIntoView();
    } catch (error) {
      $("paste-error").textContent = error.message;
    }
  });
  $("me").addEventListener("change", () => {
    Object.assign(state, { me: Number($("me").value), day: null, blockedDays: new Set(), showAll: false });
    render();
  });
  ["min-rest", "max-days", "same-day"].forEach((id) => $(id).addEventListener("change", renderResults));

  function showExample() {
    loadRota(EXAMPLE, true);
    state.day = 5;
    render();
  }
  $("example").addEventListener("click", () => { $("paste-error").textContent = ""; showExample(); });
  showExample();
})();
