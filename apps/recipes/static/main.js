(function () {
    const recipeDataScript = document.getElementById("recipe-base-data");
    if (!recipeDataScript) {
        return;
    }

    const baseRecipe = JSON.parse(recipeDataScript.textContent);
    const ingredientList = document.getElementById("ingredient-list");
    const stepList = document.getElementById("step-list");
    const servesValue = document.getElementById("recipe-serves-value");
    const scaleSummary = document.getElementById("scale-summary");
    const scaleSummaryText = document.getElementById("scale-summary-text");
    const scaleFactorChip = document.getElementById("scale-factor-chip");
    const scaleError = document.getElementById("scale-error");
    const cookViewLink = document.getElementById("cook-view-link");
    const groceryLink = document.getElementById("grocery-link");
    // The server renders the cook-view link with the site's URL prefix; keep that path and only swap the query.
    const cookViewPath = new URL(cookViewLink.getAttribute("href"), window.location.href).pathname;
    const servingsForm = document.getElementById("servings-scale-form");
    const ingredientForm = document.getElementById("ingredient-scale-form");
    const servingsInput = document.getElementById("servings");
    const ingredientSelect = document.getElementById("ingredient_id");
    const targetAmountInput = document.getElementById("target_amount");
    const popup = document.getElementById("scale-popup");
    const popupMessage = document.getElementById("scale-popup-message");

    const DISPLAY_PRECISION = 100;
    const MAX_FRACTION_DENOMINATOR = 16;

    function gcd(a, b) {
        while (b) {
            const temp = b;
            b = a % b;
            a = temp;
        }
        return a;
    }

    function parseAmountString(rawAmount) {
        if (!rawAmount) {
            return null;
        }

        const cleaned = rawAmount.trim();
        if (!cleaned) {
            return null;
        }

        const directNumber = Number(cleaned);
        if (!Number.isNaN(directNumber)) {
            return directNumber;
        }

        if (cleaned.includes(" ")) {
            const pieces = cleaned.split(" ", 2);
            const whole = parseAmountString(pieces[0]);
            const fraction = parseAmountString(pieces[1]);
            if (whole !== null && fraction !== null) {
                return whole + fraction;
            }
        }

        if (cleaned.includes("/")) {
            const parts = cleaned.split("/", 2);
            const numerator = Number(parts[0]);
            const denominator = Number(parts[1]);
            if (!Number.isNaN(numerator) && !Number.isNaN(denominator) && denominator !== 0) {
                return numerator / denominator;
            }
        }

        return null;
    }

    function formatQuantity(quantity) {
        if (quantity === null || quantity === undefined || Number.isNaN(quantity)) {
            return "";
        }

        if (Math.abs(quantity - Math.round(quantity)) < 0.001) {
            return String(Math.round(quantity));
        }

        const rounded = Math.round(quantity * DISPLAY_PRECISION) / DISPLAY_PRECISION;

        // Use the closest fraction, not the first one within tolerance, so this matches the
        // server's format_quantity (Fraction.limit_denominator) in dishbook/scaling.py.
        let numerator = Math.round(rounded);
        let denominator = 1;
        for (let candidate = 2; candidate <= MAX_FRACTION_DENOMINATOR; candidate += 1) {
            const candidateNumerator = Math.round(rounded * candidate);
            const candidateError = Math.abs(rounded - candidateNumerator / candidate);
            if (candidateError < Math.abs(rounded - numerator / denominator) - 1e-9) {
                numerator = candidateNumerator;
                denominator = candidate;
            }
        }
        if (Math.abs(rounded - numerator / denominator) <= 0.02 + 1e-9) {
            const whole = Math.floor(numerator / denominator);
            const remainder = numerator % denominator;
            if (remainder === 0) {
                return String(whole);
            }
            const commonDivisor = gcd(remainder, denominator);
            const simplifiedNumerator = remainder / commonDivisor;
            const simplifiedDenominator = denominator / commonDivisor;
            if (whole > 0) {
                return `${whole} ${simplifiedNumerator}/${simplifiedDenominator}`;
            }
            return `${simplifiedNumerator}/${simplifiedDenominator}`;
        }

        return rounded.toFixed(2).replace(/\.00$/, "").replace(/(\.\d)0$/, "$1");
    }

    function scaleQuantity(quantity, factor) {
        return Math.round(quantity * factor * DISPLAY_PRECISION) / DISPLAY_PRECISION;
    }

    function getBaseQuantity(ingredient) {
        if (ingredient.original_quantity !== null && ingredient.original_quantity !== undefined && ingredient.original_quantity !== "") {
            return Number(ingredient.original_quantity);
        }
        return parseAmountString(ingredient.original_amount_text);
    }

    function buildScaledRecipe(factor) {
        const scaledServes = scaleQuantity(Number(baseRecipe.original_serves), factor);
        return {
            factor,
            factorText: formatQuantity(factor),
            scaledServesText: formatQuantity(scaledServes),
            steps: baseRecipe.steps.map((step) => ({
                ...step,
                ingredients: step.ingredients.map((ingredient) => {
                    const baseQuantity = getBaseQuantity(ingredient);
                    let scaledQuantity = null;
                    let scaledQuantityText = ingredient.original_amount_text;

                    if (ingredient.is_scalable && baseQuantity !== null) {
                        scaledQuantity = scaleQuantity(baseQuantity, factor);
                        scaledQuantityText = formatQuantity(scaledQuantity);
                    }

                    const unit = ingredient.unit || "";
                    const displayParts = [scaledQuantityText, unit, ingredient.name].filter(Boolean);

                    return {
                        ...ingredient,
                        scaledQuantity,
                        scaledQuantityText,
                        displayText: displayParts.join(" ").trim(),
                    };
                }),
            })),
        };
    }

    // Hands the ingredients, as currently scaled, to Daily Log's grocery list. It shows them for review first.
    function updateGroceryLink(scaledRecipe) {
        if (!groceryLink) {
            return;
        }
        const items = scaledRecipe.steps.flatMap((step) => step.ingredients).map((ingredient) => ({
            name: ingredient.name,
            quantity: [ingredient.scaledQuantityText, ingredient.unit].filter(Boolean).join(" "),
        }));
        const payload = { recipe: document.querySelector("h1").textContent.trim(), items };
        groceryLink.href = `/tracker/#/shopping/import?data=${encodeURIComponent(JSON.stringify(payload))}`;
        groceryLink.classList.toggle("is-hidden", !items.length);
    }

    function renderIngredientList(scaledRecipe) {
        updateGroceryLink(scaledRecipe);
        ingredientList.innerHTML = "";

        scaledRecipe.steps.forEach((step) => {
            step.ingredients.forEach((ingredient) => {
                const listItem = document.createElement("li");
                listItem.dataset.ingredientId = ingredient.id;
                const label = document.createElement("label");
                const checkbox = document.createElement("input");
                checkbox.type = "checkbox";
                const mainText = document.createElement("span");
                mainText.textContent = ingredient.displayText;
                label.append(checkbox, " ", mainText);
                listItem.appendChild(label);

                if (ingredient.original_quantity_text !== ingredient.scaledQuantityText) {
                    const originalText = document.createElement("small");
                    originalText.textContent = `Original: ${ingredient.original_quantity_text} ${ingredient.unit || ""}`.trim();
                    listItem.appendChild(originalText);
                }

                ingredientList.appendChild(listItem);
            });
        });
        document.dispatchEvent(new Event("ingredients-rendered"));
    }

    function renderStepList(scaledRecipe) {
        stepList.innerHTML = "";

        scaledRecipe.steps.forEach((step) => {
            const listItem = document.createElement("li");
            listItem.className = "step-card";

            const textWrapper = document.createElement("div");
            const stepTitle = document.createElement("strong");
            stepTitle.textContent = `Step ${step.order}`;
            const stepDescription = document.createElement("p");
            stepDescription.textContent = step.description;
            textWrapper.appendChild(stepTitle);
            textWrapper.appendChild(stepDescription);
            listItem.appendChild(textWrapper);

            if (step.ingredients.length > 0) {
                const stepIngredients = document.createElement("div");
                stepIngredients.className = "step-ingredients";

                const label = document.createElement("span");
                label.className = "step-ingredients-label";
                label.textContent = "Use in this step";
                stepIngredients.appendChild(label);

                const ingredientItems = document.createElement("ul");
                step.ingredients.forEach((ingredient) => {
                    const ingredientItem = document.createElement("li");
                    ingredientItem.textContent = ingredient.displayText;
                    ingredientItems.appendChild(ingredientItem);
                });
                stepIngredients.appendChild(ingredientItems);
                listItem.appendChild(stepIngredients);
            }

            stepList.appendChild(listItem);
        });
    }

    function showError(message) {
        if (!message) {
            scaleError.textContent = "";
            scaleError.classList.add("is-hidden");
            return;
        }

        scaleError.textContent = message;
        scaleError.classList.remove("is-hidden");
    }

    function hideSummary() {
        scaleSummary.classList.add("is-hidden");
        scaleFactorChip.classList.add("is-hidden");
    }

    function updateCookLink(params) {
        const query = params.toString();
        cookViewLink.href = query ? `${cookViewPath}?${query}` : cookViewPath;
    }

    function renderBaseRecipe() {
        renderIngredientList(buildScaledRecipe(1));
        renderStepList(buildScaledRecipe(1));
        servesValue.textContent = String(baseRecipe.original_serves);
        hideSummary();
        showError("");
        updateCookLink(new URLSearchParams());
    }

    function renderScaledRecipe(scaledRecipe, summaryText) {
        renderIngredientList(scaledRecipe);
        renderStepList(scaledRecipe);
        servesValue.textContent = scaledRecipe.scaledServesText;
        scaleSummaryText.textContent = summaryText;
        scaleFactorChip.textContent = `factor ×${scaledRecipe.factorText}`;
        scaleSummary.classList.remove("is-hidden");
        scaleFactorChip.classList.remove("is-hidden");
        showError("");
    }

    // Mirrors too_small_message in dishbook/scaling.py.
    function tooSmallMessage(factor) {
        let problem = null;
        let smallestFactor = 0;
        baseRecipe.steps.flatMap((step) => step.ingredients).forEach((ingredient) => {
            const base = getBaseQuantity(ingredient);
            if (!ingredient.is_indivisible || !ingredient.is_scalable || !(base > 0)) {
                return;
            }
            const floor = Math.min(base, 1);
            smallestFactor = Math.max(smallestFactor, floor / base);
            const scaled = scaleQuantity(base, factor);
            if (scaled < floor && !problem) {
                problem = `${formatQuantity(scaled)} of “${ingredient.name}”`;
            }
        });
        if (!problem) {
            return null;
        }
        const servings = Math.ceil(smallestFactor * Number(baseRecipe.original_serves) - 1e-9);
        return `That would call for ${problem}, which you can't measure. Make at least ${servings} servings.`;
    }

    // Set while the current inputs ask for too small a batch. The popup waits until the edit is
    // finished, so typing "48" doesn't trip on the "4".
    let blockedMessage = null;

    function blockIfTooSmall(factor) {
        blockedMessage = tooSmallMessage(factor);
        if (blockedMessage) {
            renderBaseRecipe();
            showError(blockedMessage);
        }
        return Boolean(blockedMessage);
    }

    function showPopupIfBlocked() {
        if (blockedMessage && !popup.open) {
            popupMessage.textContent = blockedMessage;
            popup.showModal();
        }
    }

    function applyServingsScaling() {
        const targetServes = Number(servingsInput.value);
        if (!targetServes) {
            renderBaseRecipe();
            return;
        }
        if (targetServes < 1) {
            showError("Enter a valid serving count greater than zero.");
            return;
        }

        const factor = targetServes / Number(baseRecipe.original_serves);
        if (blockIfTooSmall(factor)) {
            return;
        }
        const scaledRecipe = buildScaledRecipe(factor);
        renderScaledRecipe(
            scaledRecipe,
            `scaled from ${baseRecipe.original_serves} servings to ${targetServes} servings`
        );

        const params = new URLSearchParams();
        params.set("scale_mode", "servings");
        params.set("servings", String(targetServes));
        updateCookLink(params);
    }

    function applyIngredientScaling() {
        const ingredientId = ingredientSelect.value;
        const targetQuantity = parseAmountString(targetAmountInput.value);

        if (!ingredientId && !targetAmountInput.value.trim()) {
            renderBaseRecipe();
            return;
        }

        const selectedIngredient = baseRecipe.steps
            .flatMap((step) => step.ingredients)
            .find((ingredient) => String(ingredient.id) === ingredientId);

        if (!selectedIngredient) {
            showError("Choose an ingredient from this recipe.");
            return;
        }

        if (targetQuantity === null || targetQuantity <= 0) {
            showError("Enter a numeric target amount, like 14 or 1 1/2.");
            return;
        }

        const baseQuantity = getBaseQuantity(selectedIngredient);
        if (baseQuantity === null || baseQuantity <= 0 || !selectedIngredient.is_scalable) {
            showError("That ingredient does not have a scalable base amount yet.");
            return;
        }

        const factor = targetQuantity / baseQuantity;
        if (blockIfTooSmall(factor)) {
            return;
        }
        const scaledRecipe = buildScaledRecipe(factor);
        renderScaledRecipe(
            scaledRecipe,
            `scaled to match ${formatQuantity(targetQuantity)} of ${selectedIngredient.name}`
        );

        const params = new URLSearchParams();
        params.set("scale_mode", "ingredient");
        params.set("ingredient_id", ingredientId);
        params.set("target_amount", targetAmountInput.value.trim());
        updateCookLink(params);
    }

    // preferredMode is the control the user just touched; without one (page load), infer it from the inputs.
    function syncFromInputs(preferredMode) {
        blockedMessage = null;
        const hasIngredientInput = Boolean(ingredientSelect.value || targetAmountInput.value.trim());
        if (preferredMode === "ingredient" || (!preferredMode && hasIngredientInput)) {
            applyIngredientScaling();
            return;
        }

        if (preferredMode === "servings") {
            // The two scaling modes are exclusive, so a servings edit replaces any ingredient target.
            ingredientSelect.value = "";
            targetAmountInput.value = "";
        }

        if (preferredMode === "servings" || servingsInput.value !== String(baseRecipe.original_serves)) {
            applyServingsScaling();
            return;
        }

        renderBaseRecipe();
    }

    servingsForm.addEventListener("submit", (event) => {
        event.preventDefault();
        syncFromInputs("servings");
        showPopupIfBlocked();
    });

    ingredientForm.addEventListener("submit", (event) => {
        event.preventDefault();
        syncFromInputs("ingredient");
        showPopupIfBlocked();
    });

    servingsInput.addEventListener("input", () => {
        syncFromInputs("servings");
    });

    ingredientSelect.addEventListener("change", () => {
        syncFromInputs("ingredient");
    });

    targetAmountInput.addEventListener("input", () => {
        syncFromInputs("ingredient");
    });

    [servingsInput, ingredientSelect, targetAmountInput].forEach((input) => {
        input.addEventListener("change", showPopupIfBlocked);
    });
    // Closing the popup puts the controls back to the recipe as written.
    popup.addEventListener("close", () => {
        servingsInput.value = String(baseRecipe.original_serves);
        ingredientSelect.value = "";
        targetAmountInput.value = "";
        blockedMessage = null;
        showError("");
    });

    syncFromInputs();
})();
