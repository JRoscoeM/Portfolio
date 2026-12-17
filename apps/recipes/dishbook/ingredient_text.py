"""Convert between an ingredient's stored parts and the one-line text people type.

The recipe form lets cooks write ingredients the way a recipe card does, one per line:

    1 1/2 cups flour
    2 large eggs
    salt, to taste

``parse_ingredient_line`` splits a line into the (amount, unit, name) the Ingredient model stores,
and ``format_ingredient`` joins them back, so editing a recipe shows the same lines that were saved.
Amounts are kept as plain text such as "1 1/2" because that is what recipe scaling parses.
"""

import re

# Units the parser recognises after an amount. Sizes like "large" are included because recipes use
# them in the unit position ("2 large eggs"), and the seed data stores them that way.
UNITS = {
    "tsp", "tsps", "teaspoon", "teaspoons",
    "tbsp", "tbsps", "tablespoon", "tablespoons",
    "cup", "cups", "pint", "pints", "qt", "quart", "quarts", "gallon", "gallons",
    "oz", "ounce", "ounces", "fl oz", "lb", "lbs", "pound", "pounds",
    "g", "gram", "grams", "kg", "ml", "l", "liter", "liters", "litre", "litres",
    "pinch", "pinches", "dash", "dashes",
    "clove", "cloves", "can", "cans", "package", "packages", "packet", "packets",
    "stick", "sticks", "slice", "slices", "bunch", "bunches", "sprig", "sprigs",
    "rib", "ribs", "head", "heads",
    "small", "medium", "large",
}

UNICODE_FRACTIONS = {"½": "1/2", "⅓": "1/3", "⅔": "2/3", "¼": "1/4", "¾": "3/4", "⅛": "1/8"}

# A whole or decimal number, a fraction, or a mixed number such as "1 1/2".
AMOUNT = r"(?:\d+\s+\d+/\d+|\d+/\d+|\d+(?:\.\d+)?)"
LEADING_AMOUNT = re.compile(rf"^(?P<amount>{AMOUNT})(?:\s+|$)")


def parse_ingredient_line(line):
    """Split "1 1/2 cups flour" into ("1 1/2", "cups", "flour").

    A line without a leading amount is all name, with a blank amount and unit ("salt, to taste").
    A unit is only recognised straight after an amount, so "large onion" stays a name.
    """
    text = " ".join(line.split())
    for symbol, fraction in UNICODE_FRACTIONS.items():
        # "1½" and "1 ½" both become "1 1/2".
        text = re.sub(rf"(\d)\s*{symbol}", rf"\1 {fraction}", text).replace(symbol, fraction)

    match = LEADING_AMOUNT.match(text)
    if not match:
        return "", "", text

    amount = " ".join(match["amount"].split())
    rest = text[match.end():]
    for unit in sorted(UNITS, key=len, reverse=True):  # Longest first, so "fl oz" wins over "oz".
        if rest.lower() == unit or rest.lower().startswith(unit + " "):
            return amount, rest[:len(unit)], rest[len(unit):].strip()
    return amount, "", rest


def format_ingredient(amount, unit, name):
    return " ".join(part for part in (amount, unit, name) if part)
