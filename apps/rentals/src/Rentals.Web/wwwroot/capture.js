// The listing arrives after the "#". Keep it until it has been saved, so signing in doesn't lose it.
(() => {
    if (location.hash.length > 1) {
        sessionStorage.setItem("capture", decodeURIComponent(location.hash.slice(1)));
        history.replaceState(null, "", location.pathname);
    }
    const payload = sessionStorage.getItem("capture");
    if (!payload) return;
    let listing;
    try { listing = JSON.parse(payload); } catch { return; }
    const form = document.getElementById("capture");
    document.getElementById("capture-title").textContent = listing.title || "Listing";
    document.getElementById("capture-url").textContent = listing.url || "";
    // Only web links, and the listing site isn't told which page asked for it.
    if (/^https?:\/\//i.test(listing.image || "")) {
        const photo = document.getElementById("capture-photo");
        const img = document.createElement("img");
        img.src = listing.image; img.alt = ""; img.referrerPolicy = "no-referrer";
        img.onerror = () => { photo.hidden = true; };
        photo.append(img);
        photo.hidden = false;
    }
    document.getElementById("payload").value = payload;
    form.hidden = false;
    document.getElementById("nothing").hidden = true;
    form.addEventListener("submit", () => sessionStorage.removeItem("capture"));
})();
