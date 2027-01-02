// The compare page's sliders. Scores follow the slider as it moves, worked out the way the server
// does (Scoreboard.Score): the weighted average of each listing's parts, unknowns counted as 0.5, and
// criteria nobody knows anything about left out. Letting go saves the weights and fetches the summary.
(() => {
  // Run again when a quick action (quick.js) replaces the page's content.
  document.addEventListener("rentals:updated", setup);
  setup();

  function setup() {
    const form = document.getElementById("weights");
    if (!form) return;
    const cells = [...document.querySelectorAll(".score-row td[data-parts]")];
    const parts = cells.map((cell) => JSON.parse(cell.dataset.parts));
    const sliders = [...form.querySelectorAll("input[type=range]")];

    function rescore() {
        const weights = Object.fromEntries(sliders.map((s) => [s.dataset.criterion, Number(s.value)]));
        const counted = Object.keys(weights).filter((c) => weights[c] > 0 && parts.some((p) => p[c] !== null));
        const total = counted.reduce((sum, c) => sum + weights[c], 0);
        const scores = parts.map((p) => total === 0 ? 0
            : 100 * counted.reduce((sum, c) => sum + weights[c] * (p[c] ?? 0.5), 0) / total);
        const best = Math.max(...scores);
        const columns = document.querySelectorAll(".compare tr");
        cells.forEach((cell, i) => {
            cell.querySelector(".score-cell").textContent = Math.round(scores[i]);
            cell.querySelector(".meter span").style.width = `${Math.round(scores[i])}%`;
            // The leading column is marked in the header and the score row.
            const leading = cells.length > 1 && scores[i] === best;
            columns.forEach((row) => row.children[i + 1]?.classList.toggle("leading", leading));
        });
    }

    async function save() {
        const body = new FormData(form);
        const response = await fetch(form.action, { method: "POST", body, headers: { "X-Weights": "1" } });
        if (!response.ok) return;
        // The summary is written on the server; fetch the page again for it.
        const page = new DOMParser().parseFromString(await (await fetch(location.href)).text(), "text/html");
        const fresh = page.getElementById("summary");
        const current = document.getElementById("summary");
        if (fresh && current) current.replaceWith(fresh);
    }

    sliders.forEach((slider) => {
        slider.addEventListener("input", () => {
            slider.nextElementSibling.textContent = slider.value;
            rescore();
        });
        slider.addEventListener("change", save);
    });
  }
})();
