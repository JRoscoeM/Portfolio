// The browser's journal, calendar, grocery, and Markdown rules.
const test = require("node:test");
const assert = require("node:assert/strict");

const load = (file) => () => import(`../tracker/js/${file}.js`);
const journal = load("journal/rules");
const calendar = load("journal/calendar");
const shopping = load("shopping/rules");
const markdown = load("notes/markdown");

const entry = (overrides) => ({ id: "1", kind: "task", content: "x", status: "open", logDate: null, logMonth: null, ...overrides });

test("review picks up unfinished past tasks and future-log entries that have come due", async () => {
  const { reviewQueue } = await journal();
  const tasks = [
    entry({ id: "late", logDate: "2026-12-10" }),
    entry({ id: "today", logDate: "2026-12-18" }),
    entry({ id: "done", logDate: "2026-12-10", status: "done" }),
    entry({ id: "old-event", kind: "event", logDate: "2026-12-10" }),
    entry({ id: "arrived", kind: "event", logMonth: "2026-12" }),
    entry({ id: "later", logMonth: "2027-01" }),
  ];
  assert.deepEqual(reviewQueue(tasks, "2026-12-18").map((task) => task.id), ["arrived", "late"]);
});

test("rapid logging shorthand sets the kind and priority", async () => {
  const { parseRapid } = await journal();
  assert.deepEqual(parseRapid("o dentist"), { kind: "event", content: "dentist", priority: false });
  assert.deepEqual(parseRapid("* - idea"), { kind: "note", content: "idea", priority: true });
  assert.deepEqual(parseRapid("order flowers"), { kind: "task", content: "order flowers", priority: false });
});

test("moving to today migrates; parking it later schedules", async () => {
  const { moveStatus } = await journal();
  assert.equal(moveStatus({ logDate: "2026-12-18" }, "2026-12-18"), "migrated");
  assert.equal(moveStatus({ logDate: "2026-12-19" }, "2026-12-18"), "scheduled");
  assert.equal(moveStatus({ logMonth: "2027-02" }, "2026-12-18"), "scheduled");
});

test("calendar copies warn once they're stale", async () => {
  const { calendarWarning } = await calendar();
  const added = entry({ dueDate: "2026-12-20", dueTime: "15:00", calendarAddedFor: "2026-12-20 15:00" });
  assert.equal(calendarWarning(added), "");
  assert.match(calendarWarning({ ...added, dueDate: "2026-12-21" }), /old date/);
  assert.match(calendarWarning({ ...added, status: "done" }), /can't remove/);
  assert.equal(calendarWarning(entry({ dueDate: "2026-12-20" })), "");
});

test("calendar events handle all-day and timed deadlines", async () => {
  const { googleCalendarUrl, icsFile } = await calendar();
  const allDay = entry({ content: "Taxes; receipts, forms", dueDate: "2026-12-31" });
  assert.match(decodeURIComponent(googleCalendarUrl(allDay)), /dates=20261231\/20270101/);
  const ics = icsFile(allDay, new Date("2026-12-18T00:00:00Z"));
  assert.match(ics, /DTSTART;VALUE=DATE:20261231\r\n/);
  assert.match(ics, /SUMMARY:Taxes\\; receipts\\, forms\r\n/);
  assert.match(icsFile({ ...allDay, dueTime: "23:30" }), /DTSTART:20261231T233000\r\nDTEND:20270101T003000\r\n/);
});

test("quantities are read and typed entries split", async () => {
  const { parseQuantity, parseEntry, guessAisle } = await shopping();
  assert.deepEqual(parseQuantity("1 1/2 cups"), { amount: 1.5, unit: "cup" });
  assert.deepEqual(parseQuantity("2 lbs"), { amount: 2, unit: "lb" });
  assert.equal(parseQuantity("a pinch"), null);
  assert.deepEqual(parseEntry("2 lb chicken thighs"), { quantity: "2 lb", name: "chicken thighs" });
  assert.deepEqual(parseEntry("3 lemons"), { quantity: "3", name: "lemons" });
  assert.deepEqual(parseEntry("milk"), { quantity: "", name: "milk" });
  assert.equal(guessAisle("chicken broth"), "Pantry");
  assert.equal(guessAisle("Eggs"), "Dairy & eggs");
});

test("a recipe import combines matching units and keeps the rest separate", async () => {
  const { planImport } = await shopping();
  const existing = [
    { id: "flour", list: "groceries", name: "Flour", quantity: "1 cup" },
    { id: "salt", list: "groceries", name: "salt", quantity: "1 tsp" },
    { id: "got", list: "groceries", name: "milk", quantity: "1 cup", checkedAt: "x" },
  ];
  const plan = planImport(existing, [
    { name: "flour", quantity: "1 1/2 cups" },
    { name: "salt", quantity: "a pinch" },
    { name: "milk", quantity: "1 cup" },
    { name: "Eggs", quantity: "2" },
    { name: "eggs", quantity: "1" },
  ]);
  assert.deepEqual(plan.updates, [{ id: "flour", quantity: "2.5 cup" }]);
  assert.deepEqual(plan.adds, [{ name: "salt", quantity: "a pinch" }, { name: "milk", quantity: "1 cup" }, { name: "Eggs", quantity: "3" }]);
});

test("imports from the URL are capped and cleaned", async () => {
  const { readImport } = await shopping();
  assert.equal(readImport("not json"), null);
  assert.equal(readImport("x".repeat(30000)), null);
  const many = JSON.stringify({ recipe: "R", items: Array.from({ length: 100 }, () => ({ name: "a", quantity: 5 })) });
  const parsed = readImport(many);
  assert.equal(parsed.items.length, 60);
  assert.equal(parsed.items[0].quantity, "");
});

test("markdown renders basics and never lets HTML or script links through", async () => {
  const { renderMarkdown } = await markdown();
  assert.equal(renderMarkdown("# Hi\n- **a**\n- `<b>*x*`"), "<h3>Hi</h3><ul><li><strong>a</strong></li><li><code>&lt;b&gt;*x*</code></li></ul>");
  const hostile = renderMarkdown('<img src=x onerror=alert(1)>\n[go](javascript:alert(1))\n[q](https://a.com/"onmouseover="x)');
  assert.ok(!/<img|href="javascript|" onmouseover|"onmouseover/.test(hostile), hostile);
});

test("note formatting buttons add and remove styles, and Enter continues lists", async () => {
  const { formatEdit, continueList } = await import("../tracker/js/notes/format.js");
  const apply = (value, edit) => edit && value.slice(0, edit.from) + edit.insert + value.slice(edit.to);
  const run = (value, start, end, kind) => apply(value, formatEdit(value, start, end, kind));
  assert.equal(run("a\nb", 0, 3, "number"), "1. a\n2. b");
  assert.equal(run("1. a\n2. b", 0, 9, "bullet"), "- a\n- b");
  assert.equal(run("- a\n- b", 0, 7, "bullet"), "a\nb");
  assert.equal(run("title\nrest", 2, 2, "heading"), "# title\nrest");
  assert.equal(run("", 0, 0, "bullet"), "- ");
  assert.equal(run("say hi", 4, 6, "bold"), "say **hi**");
  assert.equal(apply("2. two", continueList("2. two", 6, 6)), "2. two\n3. ");
  assert.equal(apply("- a\n- ", continueList("- a\n- ", 6, 6)), "- a\n");
  assert.equal(continueList("plain", 5, 5), null);
});
