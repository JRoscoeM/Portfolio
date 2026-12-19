// Grocery smarts: guessing aisles, reading quantities, and merging a recipe into the list. No DOM.

export const LISTS = { groceries: "Groceries", buy: "Buy it", think: "Think about it" };

// Checked in order, so the more specific words come first ("ice cream" before "cream").
const AISLE_WORDS = [
  ["Frozen", "frozen|ice cream"],
  ["Spices & baking", "flour|sugar|salt|pepper flakes|black pepper|cumin|paprika|cinnamon|oregano|baking|vanilla|yeast|spice|powder|cocoa"],
  ["Pantry", "broth|stock|sauce|paste|canned|can of|rice|pasta|noodle|bean|lentil|oil|vinegar|honey|syrup|oat|cereal|peanut butter|nut|tortilla chip"],
  ["Meat & fish", "chicken|beef|pork|turkey|bacon|sausage|steak|fish|salmon|tuna|shrimp"],
  ["Dairy & eggs", "milk|butter|cheese|yogurt|cream|egg|parmesan|mozzarella|cheddar"],
  ["Bakery", "bread|bagel|bun|roll|tortilla|pita|croissant"],
  ["Produce", "apple|banana|berr|lemon|lime|orange|avocado|tomato|potato|onion|garlic|ginger|pepper|carrot|celery|lettuce|spinach|kale|broccoli|mushroom|herb|parsley|cilantro|basil|thyme|rosemary|scallion|cucumber|zucchini|squash"],
  ["Drinks", "juice|coffee|tea|soda|sparkling|wine|beer"],
  ["Household", "paper|towel|soap|detergent|foil|bag|sponge|toothpaste|shampoo"],
];
export const AISLES = ["Produce", "Meat & fish", "Dairy & eggs", "Bakery", "Pantry", "Spices & baking", "Frozen", "Drinks", "Household", "Other"];

export function guessAisle(name) {
  const text = String(name).toLowerCase();
  const found = AISLE_WORDS.find(([, words]) => new RegExp(`\\b(${words})`).test(text));
  return found ? found[0] : "Other";
}

const UNIT = "lbs?|pounds?|oz|ounces?|g|grams?|kg|cups?|tbsp|tablespoons?|tsp|teaspoons?|gal|gallons?|qt|quarts?|pt|pints?|l|liters?|ml|cans?|bags?|boxes|box|bunch(?:es)?|cloves?|packs?|dozen|x";
const AMOUNT = "\\d+\\s+\\d+/\\d+|\\d+/\\d+|\\d*\\.?\\d+";
const UNIT_ALIASES = { pound: "lb", ounce: "oz", gram: "g", tablespoon: "tbsp", teaspoon: "tsp", gallon: "gal", quart: "qt", pint: "pt", liter: "l", boxe: "box", bunche: "bunch", x: "" };

function normalizeUnit(unit) {
  const lower = String(unit || "").trim().toLowerCase().replace(/\.$/, "");
  const single = lower.length > 2 ? lower.replace(/s$/, "") : lower.replace(/^lbs$/, "lb");
  return UNIT_ALIASES[single] ?? single;
}

function toNumber(text) {
  return text.trim().split(/\s+/).reduce((total, part) => {
    const [top, bottom] = part.split("/").map(Number);
    return total + (bottom === undefined ? top : top / bottom);
  }, 0);
}

// "1 1/2 cups" -> { amount: 1.5, unit: "cup" }. Null when it isn't a plain amount and unit.
export function parseQuantity(text) {
  const match = String(text || "").trim().match(new RegExp(`^(${AMOUNT})\\s*([a-zA-Z.]*)$`));
  if (!match) return null;
  const amount = toNumber(match[1]);
  return Number.isFinite(amount) ? { amount, unit: normalizeUnit(match[2]) } : null;
}

export function formatQuantity({ amount, unit }) {
  return `${Math.round(amount * 100) / 100}${unit ? ` ${unit}` : ""}`;
}

// What you type in the add box: "2 lb chicken" splits into a quantity and a name.
export function parseEntry(text) {
  const trimmed = String(text || "").trim();
  const match = trimmed.match(new RegExp(`^((?:${AMOUNT})(?:\\s*(?:${UNIT})\\b)?)\\s+(\\S.*)$`, "i"));
  return match ? { quantity: match[1], name: match[2] } : { quantity: "", name: trimmed };
}

const nameKey = (name) => String(name).trim().replace(/\s+/g, " ").toLowerCase();

// Two quantities combine when neither has one, or both parse with the same unit. Null means "keep separate".
function combine(a, b) {
  if (!a && !b) return "";
  const first = parseQuantity(a);
  const second = parseQuantity(b);
  return first && second && first.unit === second.unit
    ? formatQuantity({ amount: first.amount + second.amount, unit: first.unit })
    : null;
}

// Works out what an import would do: which unchecked groceries grow, and which items are new.
export function planImport(existing, incoming) {
  const open = existing
    .filter((item) => item.list === "groceries" && !item.checkedAt && !item.clearedAt)
    .map((item) => ({ ...item }));
  const changed = new Map();
  const adds = [];
  for (const item of incoming) {
    let merged = false;
    for (const target of [...open, ...adds]) {
      if (nameKey(target.name) !== nameKey(item.name)) continue;
      const quantity = combine(target.quantity, item.quantity);
      if (quantity === null) continue;
      target.quantity = quantity;
      if (target.id) changed.set(target.id, quantity);
      merged = true;
      break;
    }
    if (!merged) adds.push({ name: item.name, quantity: item.quantity || "" });
  }
  return { updates: [...changed].map(([id, quantity]) => ({ id, quantity })), adds };
}

// The recipe page hands over JSON in the URL. Treat it as hostile: cap sizes and keep only strings.
export function readImport(encoded) {
  if (!encoded || encoded.length > 20000) return null;
  try {
    const data = JSON.parse(encoded);
    const text = (value, max) => (typeof value === "string" ? value.trim().slice(0, max) : "");
    const items = (Array.isArray(data.items) ? data.items : [])
      .slice(0, 60)
      .map((item) => ({ name: text(item?.name, 120), quantity: text(item?.quantity, 40) }))
      .filter((item) => item.name);
    return items.length ? { recipe: text(data.recipe, 120) || "Recipe", items } : null;
  } catch (_error) {
    return null;
  }
}

// Things you've bought before that aren't on the list right now.
export function suggestions(items) {
  const onList = new Set(items.filter((item) => item.list === "groceries" && !item.clearedAt).map((item) => nameKey(item.name)));
  const seen = new Map();
  items.filter((item) => item.list === "groceries" && item.clearedAt).forEach((item) => {
    if (!onList.has(nameKey(item.name))) seen.set(nameKey(item.name), item.name);
  });
  return [...seen.values()].slice(-50);
}
