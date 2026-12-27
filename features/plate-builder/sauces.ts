// Sauces for "Build me a plate": never a dish on a built plate themselves, but
// suggested with the dishes they go with, from what's on the same menu. Never
// a sauce the menu doesn't list.
import type { MenuDish } from "@slopkins/core/menu-types";

// The sauce word ends the name ("Ranch Dressing", "Medium Salsa") or, the way
// Nutrislice lists some, starts it ("Sauce Hot Tabasco", "Mayonnaise Chipotle").
const SAUCE_END =
  /\b(sauce|dressing|gravy|salsa|salsa verde|aioli|ranch|ketchup|mustard|mayo|mayonnaise|relish|syrup|hummus|tzatziki|tahini|vinaigrette|guacamole|sour cream|crema|chutney|sriracha|chimichurri|compote|oil|oil blend|vinegar|paste|tamari|glaze|tabasco)$/i;
const SAUCE_START = /^(sauce|mayonnaise|mustard|oil|dressing)\b/i;
// A dish served with its sauce ("Penne Pasta and Marinara Sauce", "Chips and Salsa", "Loaded Hummus").
const COMBINED = /\b(and|with|loaded)\b/i;

/** A sauce, dressing, oil or other condiment rather than something to eat as a dish. */
export function isSauce(dish: Pick<MenuDish, "name">) {
  const name = dish.name.trim();
  if (COMBINED.test(name)) return false;
  return SAUCE_END.test(name) || SAUCE_START.test(name);
}

// Dishes that come in their own sauce or seasoning: nothing to add (a roast's pan sauce aside).
const SAUCED = new RegExp(
  "\\b(" +
    [
      "curry", "masala", "tikka", "korma", "dal", "makhani", "jerk", "tandoori", "mole", "cacciatore", "bbq", "barbecue",
      "soup", "gumbo", "stew", "chili", "chowder", "bisque", "congee", "broth", "teriyaki", "buffalo", "parm", "parmesan",
      "alfredo", "carbonara", "bolognese", "pesto", "piccata", "marsala", "glazed", "gravy", "lasagna", "bake", "meatballs",
      "kung pao", "general tso'?s", "orange chicken", "sweet (and|&) sour", "tinga", "paka", "pilau", "ragout",
      "cassoulet", "ratatouille", "pastalaya", "fajitas", "sloppy joes?", "dip", "mac(aroni)? (and|n|&) cheese",
      "baked penne", "(egg|tuna|chicken|deli) salad",
    ].join("|") +
    ")\\b",
  "i",
);
// Meatless dishes never get a meat sauce.
const MEATLESS = /\b(vegan|vegetarian|veggie|tofu|seitan|plant based|beyond|impossible|falafel)\b/i;
const MEAT_SAUCE = /\b(pan sauce|sausage gravy|gravy)\b/i;

/** Which sauces go with which dishes, best first. Rules are tried in order until one finds a sauce on the menu. */
const PAIRINGS: { dish: RegExp; sauces: RegExp[] }[] = [
  {
    dish: /\b(pizza|flatbread)\b/i,
    sauces: [/ranch/i, /marinara/i],
  },
  {
    dish: /\b(wings?|tenders?|nuggets?|boneless|popcorn chicken)\b/i,
    sauces: [/^buffalo sauce$/i, /ranch/i, /blue cheese/i, /^bbq sauce$/i, /honey mustard/i, /honey old bay/i, /sweet chili/i],
  },
  {
    dish: /\b(fries|tots|hash ?browns?|onion rings|potato wedges)\b/i,
    sauces: [/ketchup/i, /burger sauce/i, /chipotle mayo|mayonnaise chipotle/i, /ranch/i],
  },
  {
    dish: /\b(tacos?|burrito|nachos|quesadilla|carnitas|barbacoa|al pastor|chorizo|enchiladas?)\b/i,
    sauces: [/salsa verde/i, /salsa/i, /guacamole/i, /lime crema/i, /sour cream/i],
  },
  {
    dish: /\b(falafel|shawarma|gyro|kofta|pita|za'?atar|mujadara|mediterranean|shirazi)\b/i,
    sauces: [/tzatziki/i, /tahini/i, /hummus/i, /chermoula/i, /harissa/i, /yogurt ranch/i],
  },
  {
    dish: /\b(pancakes?|waffles?|french toast)\b/i,
    sauces: [/maple syrup/i, /syrup/i, /compote/i],
  },
  {
    dish: /\b(biscuits?)\b/i,
    sauces: [/sausage gravy/i, /gravy/i],
  },
  {
    dish: /\b(fish|salmon|cod|swai|catfish|tilapia|pollock|haddock|shrimp|crab|calamari)\b/i,
    sauces: [/tartar/i, /honey old bay/i, /cocktail/i, /chimichurri/i, /sweet chili/i],
  },
  {
    dish: /\b(dumplings?|potstickers?|gyoza|bao)\b/i,
    sauces: [/potsticker/i, /soy|tamari/i, /chili crisp/i, /sriracha/i],
  },
  {
    dish: /\b(pho)\b/i,
    sauces: [/hoisin/i, /sriracha/i],
  },
  {
    dish: /\b(stir ?fry|stir fried|fried rice|lo mein|sesame|tofu|bulgogi|kimchi|rice bowl|donburi|poke)\b/i,
    sauces: [/teriyaki/i, /korean bbq/i, /sweet chili/i, /soy|tamari/i, /sriracha/i, /sambal/i],
  },
  {
    dish: /\b(burgers?|cheeseburger|cheesesteak|sandwich|sub|hoagie|melt|wrap)\b/i,
    sauces: [/burger sauce/i, /chipotle mayo|mayonnaise chipotle/i, /pesto mayo/i, /mustard/i, /mayonnaise|\bmayo\b/i, /ketchup/i],
  },
  {
    dish: /\b(hot dog|bratwurst|kielbasa|sausage links?)\b/i,
    sauces: [/mustard/i, /ketchup/i, /relish/i],
  },
  {
    dish: /\b(ravioli|spaghetti|penne|fettucc?ine|farfalle|pasta|mozzarella sticks|garlic knots|breadsticks)\b/i,
    sauces: [/marinara/i, /alfredo/i],
  },
  {
    dish: /\b(salad)\b/i,
    sauces: [/caesar/i, /balsamic vinaigrette/i, /vinaigrette/i, /ranch/i, /dressing/i],
  },
  {
    dish: /\b(pulled pork|ribs)\b/i,
    sauces: [/^bbq sauce$/i, /korean bbq/i],
  },
  {
    dish: /\b(steak|kofta|brisket|hanger|ribeye|sirloin)\b/i,
    sauces: [/chimichurri/i],
  },
  {
    dish: /\b(mashed potatoes|meatloaf)\b/i,
    sauces: [/gravy/i],
  },
  {
    // Plain chicken; seasoned or sauced chicken is SAUCED or matched above.
    dish: /\b(grilled|char|roast(ed)?|rotisserie|baked|fried|breaded|herb)\b.*\bchicken\b|\bchicken (breast|thighs?)\b/i,
    sauces: [/chimichurri/i, /honey mustard/i, /^bbq sauce$/i, /tzatziki/i],
  },
];

const ROASTS = /\b(roast(ed)?|rotisserie|whole|meatloaf)\b/i;
const MEATS = ["chicken", "turkey", "beef", "pork"];

/**
 * Up to two sauces from this menu that go with the dish, best first. A roast
 * gets its own pan sauce first ("Herb Roasted Turkey Breast": Turkey Pan Sauce).
 * Only sauces `allowed` accepts (your dietary needs); a vegan dish only gets
 * vegan sauces.
 */
export function sauceSuggestions(
  dish: MenuDish,
  menu: readonly MenuDish[],
  allowed: (sauce: MenuDish) => boolean = () => true,
  limit = 2,
): MenuDish[] {
  const meatless = MEATLESS.test(dish.name) || dish.tags.includes("Vegan") || dish.tags.includes("Vegetarian");
  const vegan = dish.tags.includes("Vegan") || /vegan/i.test(dish.name);
  const sauces = [...new Map(menu.filter(isSauce).map((sauce) => [sauce.name.toLowerCase(), sauce])).values()]
    .filter((sauce) => allowed(sauce) && !(meatless && MEAT_SAUCE.test(sauce.name)) && (!vegan || sauce.tags.includes("Vegan")));
  if (sauces.length === 0) return [];
  const picked: MenuDish[] = [];
  const take = (sauce: MenuDish | undefined) => {
    if (sauce && !picked.includes(sauce) && picked.length < limit) picked.push(sauce);
  };

  // A roast's own pan sauce, even when the dish is otherwise seasoned (BBQ Rotisserie Chicken).
  const roast = !meatless && ROASTS.test(dish.name) && MEATS.find((word) => new RegExp(`\\b${word}\\b`, "i").test(dish.name));
  if (roast) take(sauces.find((sauce) => sauce.name.toLowerCase() === `${roast} pan sauce`));
  if (SAUCED.test(dish.name)) return picked;

  for (const pairing of PAIRINGS) {
    if (!pairing.dish.test(dish.name)) continue;
    for (const want of pairing.sauces) take(sauces.find((sauce) => want.test(sauce.name)));
    if (picked.length > 0) break;
  }
  return picked;
}
