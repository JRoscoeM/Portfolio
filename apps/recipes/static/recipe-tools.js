// Ingredient check-off, keeping the screen awake while cooking, and the "too small to scale" popup.
(function () {
    // Ticks are kept per recipe for this tab, so they carry between the recipe page and cooking view.
    const container = document.querySelector("[data-recipe-id]");
    const key = `checked-ingredients-${container.dataset.recipeId}`;
    const checked = new Set(JSON.parse(sessionStorage.getItem(key) || "[]"));

    function restoreChecks() {
        document.querySelectorAll("[data-ingredient-id]").forEach((item) => {
            item.querySelector("input").checked = checked.has(item.dataset.ingredientId);
        });
    }

    document.addEventListener("change", (event) => {
        const item = event.target.closest("[data-ingredient-id]");
        if (!item) {
            return;
        }
        checked[event.target.checked ? "add" : "delete"](item.dataset.ingredientId);
        sessionStorage.setItem(key, JSON.stringify([...checked]));
    });
    // main.js rebuilds the ingredient list when the scale changes.
    document.addEventListener("ingredients-rendered", restoreChecks);
    // Coming back with the Back button can show a cached page with old ticks.
    window.addEventListener("pageshow", () => {
        checked.clear();
        JSON.parse(sessionStorage.getItem(key) || "[]").forEach((id) => checked.add(id));
        restoreChecks();
    });
    restoreChecks();

    const popup = document.getElementById("scale-popup");
    if (popup.hasAttribute("data-open")) {
        popup.showModal();
    }

    // Cooking view only. The browser drops the lock whenever the page is hidden, so ask again on return.
    const wakeStatus = document.getElementById("wake-status");
    if (!wakeStatus || !navigator.wakeLock) {
        return;
    }
    async function keepAwake() {
        if (document.visibilityState !== "visible") {
            return;
        }
        try {
            const lock = await navigator.wakeLock.request("screen");
            wakeStatus.hidden = false;
            lock.addEventListener("release", () => {
                wakeStatus.hidden = true;
            });
        } catch (_error) {
            // Refused (low battery, for example): the screen behaves as usual.
            wakeStatus.hidden = true;
        }
    }
    document.addEventListener("visibilitychange", keepAwake);
    keepAwake();
})();
