// Text prompts that turn dish and station names into CLIP text embeddings.
// Bump PROMPT_VERSION whenever a prompt changes, so old embeddings are ignored.

export const PROMPT_VERSION = 1;

/** Prompts for one dish; their embeddings are averaged. */
export function dishPrompts(name: string) {
  return [`a photo of ${name}, a type of food.`, `a photo of ${name} on a plate.`];
}

/**
 * Build-your-own stations become one chip each. A station's prompts describe
 * what a plate from it looks like; their embeddings are averaged.
 */
export const STATION_PROMPTS: Record<string, string[]> = {
  "Salad Bar": ["a photo of a salad."],
  "Deli Bar": ["a photo of a deli sandwich."],
  "Bagel Bar": ["a photo of a bagel.", "a photo of a sandwich."],
  // At lunch and dinner it also holds rice, tofu, kimchi and pasta.
  "Omelet Bar": ["a photo of an omelet.", "a photo of a rice bowl with vegetables.", "a photo of a bowl of pasta."],
  BYOB: ["a photo of a rice bowl with toppings."],
  "Waffle Bar": ["a photo of waffles."],
  "Nature Bar": ["a photo of a bowl of fruit.", "a photo of yogurt with granola."],
  // Breakfast only (an oatmeal and grits bar); at lunch and dinner it's a hot line.
  "Blue Jay Bar": ["a photo of a bowl of oatmeal.", "a photo of a bowl of grits."],
};
