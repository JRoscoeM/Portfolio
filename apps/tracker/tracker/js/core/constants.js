// Values more than one section needs.

// The values saved with each habit. They are drawn with the theme's colors (see displayColor).
export const COLOR_OPTIONS = ["#5fd4c4", "#ff8f7a", "#f2c76b", "#86b9ff", "#ca8ff0"];
const THEME_COLORS = ["accent", "coral", "gold", "sky", "violet"];

export function displayColor(saved) {
  const index = Math.max(COLOR_OPTIONS.indexOf(saved || COLOR_OPTIONS[0]), 0);
  return `var(--color-${THEME_COLORS[index]})`;
}

export const WEEKDAYS = [
  { value: 0, short: "S", label: "Sunday" },
  { value: 1, short: "M", label: "Monday" },
  { value: 2, short: "T", label: "Tuesday" },
  { value: 3, short: "W", label: "Wednesday" },
  { value: 4, short: "T", label: "Thursday" },
  { value: 5, short: "F", label: "Friday" },
  { value: 6, short: "S", label: "Saturday" },
];
