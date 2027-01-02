// Arrow keys for "this or that": ← the left one, → the right one, ↓ too close to call, ↑ skip.
// Listens on the document, so it keeps working after quick.js swaps in the next pair.
document.addEventListener("keydown", (event) => {
    const form = document.getElementById("pick");
    if (!form || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    if (event.target.closest?.("input, select, textarea")) return;
    const choice = { ArrowLeft: "a", ArrowRight: "b", ArrowDown: "tie", ArrowUp: "skip" }[event.key];
    const button = choice && form.querySelector(`button[name=choice][value=${choice}]`);
    if (!button) return;
    event.preventDefault();
    form.requestSubmit(button);
});
