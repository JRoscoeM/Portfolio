// Small enhancements for the recipe and list forms. Every form works without this script:
// the recipe form always offers blank steps, and clearing a step removes it on save.
(function () {
    "use strict";

    // Ask before destructive submits, e.g. <button data-confirm="Delete this list?">.
    document.addEventListener("click", function (event) {
        var button = event.target.closest("[data-confirm]");
        if (button && !window.confirm(button.getAttribute("data-confirm"))) {
            event.preventDefault();
        }
    });

    var list = document.getElementById("step-forms");
    var template = document.getElementById("step-form-template");
    var addButton = document.getElementById("add-step");
    var totalForms = document.getElementById("id_steps-TOTAL_FORMS");
    if (!list || !template || !addButton || !totalForms) {
        return;
    }

    function enableRemove(stepForm) {
        var removeButton = stepForm.querySelector("[data-remove-step]");
        removeButton.hidden = false;
        removeButton.addEventListener("click", function () {
            // Blank steps are dropped when the recipe is saved, so clearing and hiding is enough;
            // renumbering the remaining forms is unnecessary.
            stepForm.querySelectorAll("textarea").forEach(function (field) {
                field.value = "";
            });
            stepForm.hidden = true;
        });
    }

    list.querySelectorAll(".step-form").forEach(enableRemove);

    addButton.hidden = false;
    addButton.addEventListener("click", function () {
        var index = Number(totalForms.value);
        var html = template.innerHTML.replace(/__prefix__/g, String(index));
        list.insertAdjacentHTML("beforeend", html);
        totalForms.value = String(index + 1);
        var stepForm = list.lastElementChild;
        enableRemove(stepForm);
        stepForm.querySelector("textarea").focus();
    });
})();
