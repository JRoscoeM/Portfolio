// Quick actions (shortlist, votes, status) save without leaving the page, so you stay where you were.
// The server answers with the updated page; its content replaces this one's at the same scroll
// position. Without this script, or if anything goes wrong, the form is posted the ordinary way.
(() => {
    let busy = false;

    document.addEventListener("submit", async (event) => {
        const form = event.target;
        if (!(form instanceof HTMLFormElement) || !form.hasAttribute("data-quick")) return;
        event.preventDefault();
        if (busy) return;
        busy = true;

        const body = new FormData(form);
        const submitter = event.submitter;
        if (submitter?.name) body.append(submitter.name, submitter.value);
        // Where focus was, to put it back on the same control in the new content.
        // A form without an action posts to its own page; .action gives that resolved address.
        const action = form.action;
        const same = [...document.querySelectorAll("form[data-quick]")].filter((f) => f.action === action);
        const index = same.indexOf(form);
        const control = submitter ? [...form.querySelectorAll("button")].indexOf(submitter) : -1;
        const y = window.scrollY;

        try {
            const response = await fetch(action, { method: "POST", body, headers: { "X-Quick": "1" } });
            if (!response.ok) throw new Error(`${response.status}`);
            const page = new DOMParser().parseFromString(await response.text(), "text/html");
            const fresh = page.querySelector("main");
            if (!fresh) throw new Error("no page");
            document.querySelector("main").replaceWith(fresh);
            window.scrollTo(0, y);

            const again = [...document.querySelectorAll("form[data-quick]")].filter((f) => f.action === action)[index];
            const target = again && (again.querySelectorAll("button")[control] ?? again.querySelector("button, select"));
            target?.focus({ preventScroll: true });
            // Pages with their own scripts (compare.js) set themselves up again.
            document.dispatchEvent(new Event("rentals:updated"));
        } catch {
            // Post it the ordinary way, keeping which button was pressed.
            if (submitter?.name) {
                const hidden = Object.assign(document.createElement("input"), { type: "hidden", name: submitter.name, value: submitter.value });
                form.append(hidden);
            }
            form.submit();
        } finally {
            busy = false;
        }
    });
})();
