// Runs on the listing page, in the user's browser, when they press the save button. It reads only
// what is already on screen: nothing is requested from the listing site.
(() => {
    const meta = (name) => document.querySelector(`meta[property="${name}"]`)?.content;
    const selected = String(getSelection());
    return {
        url: location.href,
        title: meta("og:title") || document.title,
        image: meta("og:image"),
        // Selecting part of the page first narrows what is read to that part.
        text: (selected || [meta("og:description"), document.body.innerText].join("\n")).slice(0, 8000),
        data: selected ? [] : [...document.querySelectorAll('script[type="application/ld+json"]')]
            .map((script) => script.textContent).filter((json) => json.length < 20000).slice(0, 5),
    };
})()
