# Shift swap finder

Can't work a shift? Paste your team's rota, tap the shift you want to drop, and see every swap that works, including three-way swaps.

## How to use it

1. Open `index.html` in a browser. There is nothing to install.
2. Copy the rota from Excel or Google Sheets (days across the top, names down the side) and paste it.
3. Check the shift times if the tool had to guess them.
4. Choose your name and tap the shift you can't work. Tap free days you want to keep free.
5. Copy the ready-made message and send it to your colleague. Your manager still has to approve the swap.

The rota stays in the browser tab. Nothing is saved or uploaded.

## How it works

- `rota.js` reads the pasted table. It understands times such as `9-5` or `22:00-06:00`, common codes such as `E`, `L`, `N` and `AL`, and an optional `Role` column. People only swap within the same role.
- `swaps.js` tries each possible swap on a copy of the rota. It keeps a swap only if nobody works twice in a day, gets too little rest (11 hours by default) or works too many days in a row (6 by default).
- A three-way swap is a circle: Ana takes my shift, Cem takes Ana's, and I take Cem's. It is shown only when its shifts can't be traded directly between two people.
- `app.js` draws the page.

Run the tests with `node --test`.

## Limits

- Each column must be one day, in order, with one shift per cell.
- It does not know contracts, skills outside the `Role` column, or local working rules.

Built with AI help (Claude).
