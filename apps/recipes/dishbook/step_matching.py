"""Work out which step of an imported recipe uses each ingredient.

Recipe pages list ingredients for the whole recipe, so the only clue is the wording of the steps.
Each ingredient goes to the first step that names it, preferring a step that uses more of its name
("sesame oil" over plain "oil"). This is a best guess for the importer to check, not a fact.
"""

import re

# Words that describe an amount or preparation and don't identify the ingredient.
IGNORED = set("""
a an and or of the to for from with without into in on at as if plus minus more less extra about
optional divided taste serving serve garnish note see such other your you
tsp teaspoon tbsp tablespoon cup pint quart gallon oz ounce lb pound g gram kg ml l liter litre
pinch dash can tin pack package packet stick slice bunch sprig rib head clove leaf stalk piece
inch cm x size
small medium large big fresh freshly dried frozen chopped finely roughly coarsely thinly minced
diced sliced grated shredded peeled trimmed crushed ground melted softened cooled beaten whisked
packed cooked uncooked raw drained rinsed picked deseeded seeded halved cut boneless skinless
room temperature whole light dark unsalted salted all purpose white black brown red green
old day cooking
""".split())
# Last words shared by unrelated ingredients, so on their own they are weak evidence.
GENERIC = {"powder", "sauce", "oil", "soda", "paste", "stock", "seed", "juice", "water"}
VEGETABLES = {"carrot", "corn", "pea", "onion", "celery", "pepper", "zucchini", "broccoli",
              "mushroom", "bean", "cabbage", "spinach", "capsicum"}


def _singular(word):
    if word == "leaves":
        return "leaf"
    if word.endswith("ies") and len(word) > 4:
        return word[:-3] + "y"
    if word.endswith(("oes", "ches", "shes")):
        return word[:-2]
    if word.endswith("s") and not word.endswith(("ss", "us")):
        return word[:-1]
    return word


def _words(text):
    words = re.findall(r"[^\W\d_]+", text.lower())
    return [_singular(word) for word in words if word.isalpha()]  # Not "¾".


def _key_words(ingredient):
    text = ingredient
    while "(" in text:
        shorter = re.sub(r"\([^()]*\)", " ", text)
        if shorter == text:
            break
        text = shorter
    # What follows a comma is usually preparation, but "boneless, skinless chicken" is not.
    for part in text.split(","):
        words = [word for word in _words(part) if word not in IGNORED]
        if words:
            return words
    return _words(text)  # "ground cloves" is nothing but ignored words.


def _contains(step, phrase):
    size = len(phrase)
    return any(step[i:i + size] == phrase for i in range(len(step) - size + 1))


def _score(key, step):
    for size in range(len(key), 1, -1):
        if any(_contains(step, key[i:i + size]) for i in range(len(key) - size + 1)):
            return 10 * size
    if key and key[-1] in step:
        return 2 if key[-1] in GENERIC else 3
    return 1 if any(word in step for word in key[:-1] if word not in GENERIC) else 0


def _group_name(purpose):
    name = re.sub(r"^\s*(for )?(the )?", "", (purpose or "").lower())
    return name.strip(" :.")


def _whole_group_step(name, steps):
    """The first step that uses a named group all at once ("Mix sauce", "the sauce ingredients")."""
    if not name:
        return None
    name = re.escape(name)
    pattern = re.compile(
        rf"\b(mix|combine|whisk)( together)?( all)?( the)? {name}\b"
        rf"|\b{name} ingredients\b|\bingredients (for|of)( the)? {name}\b",
        re.IGNORECASE,
    )
    return next((i for i, step in enumerate(steps) if pattern.search(step)), None)


def _quoted(line, key, step):
    """Whether the step repeats the line's amount and name ("dissolve 3 Tbsp miso")."""
    end = line.lower().find(key[0]) if key else -1
    if end < 0 or not (line[0].isdigit() or line[0] in "½⅓⅔¼¾⅛"):
        return False
    return re.search(rf"(?<![\w/]){re.escape(line[:end + len(key[0])])}", step, re.IGNORECASE) is not None


def _body_words(step):
    # Drop a short heading such as "Fried Rice:", which names the dish rather than an ingredient.
    body = re.sub(r"^((?:[^\s.:!?]+\s+){0,5}[^\s.:!?]+:\s+)+", "", step)
    body = re.sub(r"[\w-]+ mixture\b", " ", body)  # "the butter mixture" was made earlier.
    return [word for word in _words(body) if word not in IGNORED]


def assign_ingredients(groups, steps):
    """Share ingredients out among steps.

    ``groups`` is [(group name or None, [ingredient lines])] and ``steps`` is the step texts.
    Returns (one list of lines per step, lines that no step named and were placed by guesswork).
    """
    assigned = [[] for _ in steps]
    guessed = []
    step_words = [_body_words(step) for step in steps]
    used = {}  # Key words to the last step given them, for an ingredient listed twice.

    for number, (purpose, lines) in enumerate(groups):
        name = _group_name(purpose)
        together = _whole_group_step(name, steps)
        previous = together
        # A later part of the recipe ("Frosting") starts where the steps first mention it.
        start = next((i for i, step in enumerate(steps)
                      if number and name and _contains(_words(step), _words(name))), 0)
        for line in lines:
            key = _key_words(line)
            scores = [
                100 if _quoted(line, key, step) else _score(key, words)
                for step, words in zip(steps, step_words)
            ]
            if any(scores[start:]):
                scores[:start] = [0] * start
            after = used.get(tuple(key), -1)
            if any(scores[after + 1:]):
                scores[:after + 1] = [0] * (after + 1)
            best = max(scores, default=0)
            if together is not None and best < 20:
                index = together
            elif best:
                index = scores.index(best)
            else:
                group_words = _words(name)
                index = next((i for i, words in enumerate(step_words)
                              if group_words and _contains(words, group_words)), None)
                if index is None and key and key[-1] in VEGETABLES:
                    index = next((i for i, words in enumerate(step_words)
                                  if "vegetable" in words or "veg" in words), None)
                if index is None:
                    index = previous or 0
                    guessed.append(line)
            assigned[index].append(line)
            used[tuple(key)] = index
            previous = index
    return assigned, guessed
