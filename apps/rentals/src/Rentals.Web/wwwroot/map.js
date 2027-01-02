// Draws the move on a Google map: a pin per listing, colored by progress, and the user's places.
// Google calls initMap once its script has loaded.
window.initMap = () => {
    const data = JSON.parse(document.getElementById("map-data").textContent);
    const mapId = document.getElementById("map-script").dataset.mapId;
    const { Map, InfoWindow, LatLngBounds } = google.maps;
    const { AdvancedMarkerElement, PinElement } = google.maps.marker;
    // Pin colors come from the theme, like everything else.
    const css = getComputedStyle(document.documentElement);
    const color = (name) => css.getPropertyValue(name).trim();
    const statusColor = {
        New: "--color-muted", Shortlisted: "--color-accent", Contacted: "--color-sky", TourBooked: "--color-violet",
        Toured: "--color-gold", Applied: "--color-coral", Signed: "--color-success", Passed: "--color-border-strong",
    };

    const map = new Map(document.getElementById("map"), {
        mapId, colorScheme: "DARK", center: { lat: 39.5, lng: -98.35 }, zoom: 4,
        streetViewControl: false, mapTypeControl: false,
    });
    const info = new InfoWindow();
    const bounds = new LatLngBounds();
    const markers = [];

    function show(marker, html) {
        info.setContent(html);
        info.open({ map, anchor: marker });
    }

    // Text goes in with textContent, never as HTML: titles come from listing sites.
    function card(listing) {
        const box = document.createElement("div");
        box.className = "map-info";
        const link = Object.assign(document.createElement("a"), { href: listing.href, textContent: listing.title });
        const line = document.createElement("p");
        line.textContent = [listing.statusName, listing.monthly ? `$${listing.monthly.toLocaleString()} a month all in` : null]
            .filter(Boolean).join(" · ");
        box.append(link, line);
        return box;
    }

    for (const place of data.places) {
        const pin = new PinElement({ background: color("--color-text"), borderColor: color("--color-bg"), glyphColor: color("--color-bg"), glyph: "★" });
        const marker = new AdvancedMarkerElement({ map, position: place, content: pin.element, title: place.label });
        const label = Object.assign(document.createElement("strong"), { textContent: place.label });
        marker.addListener("click", () => show(marker, label));
        bounds.extend(place);
    }

    for (const listing of data.listings) {
        const fill = color(statusColor[listing.status] || "--color-muted");
        const pin = new PinElement({ background: fill, borderColor: color("--color-bg"), glyphColor: color("--color-bg") });
        const marker = new AdvancedMarkerElement({
            map: listing.status === "Passed" ? null : map,
            position: { lat: listing.lat, lng: listing.lng }, content: pin.element, title: listing.title,
        });
        marker.addListener("click", () => show(marker, card(listing)));
        markers.push({ marker, listing });
        if (listing.status !== "Passed") bounds.extend({ lat: listing.lat, lng: listing.lng });
    }

    if (!bounds.isEmpty()) {
        map.fitBounds(bounds, 48);
        // One point would zoom in to the street; stay at neighborhood level.
        google.maps.event.addListenerOnce(map, "idle", () => { if (map.getZoom() > 15) map.setZoom(15); });
    }

    document.getElementById("show-passed").addEventListener("change", (event) => {
        for (const { marker, listing } of markers)
            if (listing.status === "Passed") marker.map = event.target.checked ? map : null;
    });
};
