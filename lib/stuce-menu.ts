// The food stalls in the Bloomberg Student Center ("Stuce"): Ralph's Marketplace
// on the ground floor and Mo's Place upstairs. They only sell through Transact
// Mobile Ordering, which has no public API, so these menus are copied by hand
// from its web version, https://weborder.transactcampus.com/87/<location id>
// (JHU Homewood is campus 87). Stall menus are fixed, the same every day; when a
// stall changes its menu, edit it here. Copied 2026-12-05 (Bento Sushi 2026-12-06).
//
// Left out: combo meals (an entrée with a side and a drink, already listed on
// their own), Connie's party packs, and add-on sauces.
//
// Still to copy when they're open (Transact won't show a closed stall's menu):
// Koshary, Kitsch, Any Day Now. Add a tab for each in lib/halls.ts.
import { createHash } from "node:crypto";
import type { FullDish, Nutrition } from "@/lib/menu-parse";

type Item = { name: string; price: string; about?: string };
/** One heading on a stall's menu; `main` puts its items in the stall's Mains list. */
type Section = { station: string; main: boolean; items: Item[] };

const HALAL = " We serve halal chicken.";

/** Keyed by the tab's menuTypeSlug in lib/halls.ts. */
export const STUCE_MENUS: Record<string, { transactId: number; sections: Section[] }> = {
  "bsc-connies": {
    transactId: 854,
    sections: [
      {
        station: "Entrées",
        main: true,
        items: [
          { name: "Chicken & Waffles", price: "$12.00", about: "Buttermilk waffles with two chicken breast tenders." + HALAL },
          { name: "Chicken Box", price: "$10.80", about: "Seasoned French fries with two chicken breast tenders." + HALAL },
          { name: "Nashville Hot Box", price: "$12.00", about: "Connie's tenders tossed in Nashville hot sauce, with Connie's seasoned fries." },
          { name: "Chicken Nuggets Box", price: "$10.80", about: "Bite-sized fried chicken pieces." + HALAL },
          { name: "Cauliflower Nuggets Box", price: "$10.80" },
          { name: "Chicken Party Wings", price: "$10.00", about: "5 crispy oven-fried chicken wings, your choice of sauce on the side." + HALAL },
          { name: "Cauliflower Nuggets and Waffles", price: "$12.00" },
          { name: "Specialty Waffles", price: "$8.00" },
          { name: "Loaded Fries", price: "$9.80", about: "Connie's seasoned fries topped with chopped chicken, shredded cheese, jalapeños, crispy onions and a roasted garlic aioli drizzle." },
          { name: "Connie's Crunch Salad", price: "$10.80", about: "Lettuce, tomatoes and shredded cheddar, topped with sliced Connie's chicken. Sauce on request." },
        ],
      },
      {
        station: "Sandwiches",
        main: true,
        items: [
          { name: "Chicken Sandwich (Single)", price: "$8.80" },
          { name: "Chicken Sandwich (Double)", price: "$12.00" },
        ],
      },
      {
        station: "Sides",
        main: false,
        items: [
          { name: "Connie's Seasoned Fries", price: "$4.00" },
          { name: "Cinnamazing Sweet Potato Fries", price: "$4.80" },
          { name: "Southwest Chicken Egg Rolls (2)", price: "$7.20" },
          { name: "Onion Rings", price: "$6.40" },
          { name: "Mozzarella Sticks", price: "$6.40" },
          { name: "Chicken Breast Tender", price: "$4.00" },
          { name: "Chicken Nuggets", price: "$6.40" },
          { name: "Cauliflower Nuggets", price: "$6.40" },
        ],
      },
      {
        station: "Milkshakes",
        main: false,
        items: [
          { name: "Vanilla Milkshake", price: "$6.40" },
          { name: "Chocolate Milkshake", price: "$6.40" },
          { name: "Strawberry Milkshake", price: "$6.40" },
          { name: "Oreo Milkshake", price: "$6.40" },
          { name: "Coffee Milkshake", price: "$6.40" },
          { name: "Blueberry Milkshake", price: "$6.40" },
          { name: "Brownie Milkshake", price: "$6.40" },
          { name: "Cap'n Crunchberry Milkshake", price: "$6.40" },
          { name: "Cinnamon Toast Crunch Milkshake", price: "$6.40" },
          { name: "Frosted Flakes Milkshake", price: "$6.40" },
          { name: "Fruity Pebbles Milkshake", price: "$6.40" },
          { name: "Golden Grahams Milkshake", price: "$6.40" },
          { name: "Cotton Candy Milkshake", price: "$6.40" },
        ],
      },
      {
        station: "Desserts",
        main: false,
        items: [
          { name: "Funnel Cake Fries (10 pc)", price: "$4.80", about: "Funnel cake fries with powdered sugar." },
          { name: "Funnel Cake Fries (15 pc)", price: "$6.80", about: "Funnel cake fries with powdered sugar." },
          { name: "Warm Brownie à la Mode", price: "$5.60" },
          { name: "Warm Cookie à la Mode", price: "$5.60" },
          { name: "Ice Cream Scoop", price: "$3.20" },
          { name: "Cookie", price: "$3.20" },
          { name: "Muffin", price: "$3.20" },
          { name: "Brownie", price: "$3.20" },
        ],
      },
      {
        station: "Drinks",
        main: false,
        items: [
          { name: "Lemonade", price: "$4.00" },
          { name: "Blue Raspberry Punch", price: "$4.00" },
          { name: "Strawberry Kiwi Punch", price: "$4.00" },
          { name: "Peach Tea Half & Half", price: "$4.00", about: "Peach iced tea mixed with lemonade." },
          { name: "Triple Mix", price: "$4.00", about: "Lemonade, blue raspberry and kiwi strawberry." },
          { name: "Orange Juice", price: "$2.80" },
          { name: "Bottled Water", price: "$2.80" },
          { name: "Canned or Bottled Drink", price: "$2.80", about: "Any canned or bottled drink from the front cooler." },
        ],
      },
    ],
  },

  "bsc-lucky-danger": {
    transactId: 1934,
    sections: [
      {
        station: "Entrées",
        main: true,
        items: [
          { name: "General Tso's Chicken", price: "$9.60" },
          { name: "Orange Chicken", price: "$9.60" },
          { name: "Kung Pao Chicken", price: "$10.40" },
          { name: "Pepper Beef with Broccoli", price: "$9.60" },
          { name: "Sweet & Sour Pork", price: "$10.40" },
          { name: "Salt & Pepper Tofu", price: "$10.40" },
          { name: "Spicy Szechuan Stir-Fry", price: "$8.00" },
          { name: "Lo Mein", price: "$9.60", about: "Ginger, garlic, onions, carrots and cabbage, with beef, chicken or tofu." },
          { name: "Combination Rice", price: "$11.00", about: "Shrimp, marinated pork, baby bok choy." },
          { name: "Chicken Box", price: "$9.60", about: "4 jumbo wings breaded and fried to order, with crinkle fries and mambo sauce." },
        ],
      },
      {
        station: "Appetizers",
        main: false,
        items: [
          { name: "Laoban Dumplings (6)", price: "$8.00" },
          { name: "Crab Rangoons (5)", price: "$8.00" },
          { name: "Pork Belly Bao Buns (3)", price: "$10.40" },
        ],
      },
      {
        station: "Soups",
        main: true,
        items: [
          { name: "Chicken Congee", price: "$8.80", about: "Soft-boiled egg, greens." },
          { name: "Mushroom Miso Soup", price: "$8.80", about: "Mushroom mix, nori, tofu." },
          { name: "Butternut Squash Bisque", price: "$10.00", about: "With roasted pepitas." },
        ],
      },
      {
        station: "Salads",
        main: true,
        items: [
          { name: "Papaya Salad", price: "$10.00" },
          { name: "Tiger Salad", price: "$10.00" },
        ],
      },
      {
        station: "Sides",
        main: false,
        items: [
          { name: "Fried Rice", price: "$5.60" },
          { name: "Steamed White Rice", price: "$5.60" },
          { name: "Side Veggies", price: "$5.60" },
          { name: "Crinkle Cut Fries", price: "$6.00" },
        ],
      },
      {
        station: "Something Sweet",
        main: false,
        items: [
          { name: "Chamomile Matcha Cookies (2)", price: "$4.00", about: "Buttery matcha cookie with chamomile and a hint of vanilla." },
        ],
      },
      {
        station: "Drinks",
        main: false,
        items: [
          { name: "Yuzu-Ade Green Tea", price: "$3.50" },
          { name: "Yuzu-Ade Sparkling", price: "$3.50" },
          { name: "Coke", price: "$2.50" },
          { name: "Diet Coke", price: "$2.50" },
          { name: "Sprite", price: "$2.50" },
          { name: "Acqua Panna", price: "$3.00" },
        ],
      },
    ],
  },

  "bsc-mos-place": {
    transactId: 2428,
    sections: [
      {
        station: "Main Plates",
        main: true,
        items: [
          { name: "Classic Smashburger", price: "$9.95", about: "Seared smash patties with American cheese, pickles, onions and Mo's sauce on a toasted bun. Single, double or triple." },
          { name: "Baltimore Hot Chicken Sandwich", price: "$8.95", about: "Crispy chicken, Baltimore hot sauce, slaw, hot honey." },
          { name: "Roasted Mushroom Melt", price: "$9.95", about: "Roasted mushrooms, provolone, caramelized onion, arugula and garlic aioli on a brioche bun." },
          { name: "Chicken Caesar Wrap", price: "$8.95" },
          { name: "Fish Sandwich", price: "$12.95", about: "Crispy whiting fillet with lettuce, tomato and tartar sauce on a toasted bun." },
          { name: "Fish n Chips", price: "$13.95", about: "Crispy whiting fillets with seasoned fries and tartar sauce." },
          { name: "Shrimp Basket", price: "$16.95", about: "Crispy jumbo shrimp with seasoned fries and cocktail sauce." },
          { name: "Marinated Hanger Steak", price: "$29.95" },
        ],
      },
      {
        station: "Soups, Salads & Bowls",
        main: true,
        items: [
          { name: "She Crab Chowder", price: "$9.95", about: "Crab, sherry, cream, corn, Old Bay, chives." },
          { name: "Broccoli Cheddar Soup", price: "$4.95", about: "Sharp cheddar and broccoli." },
          { name: "Garden Vegetable Soup", price: "$4.95" },
          { name: "Chesapeake Cobb Salad", price: "$7.95", about: "Greens, egg, bacon, avocado, tomato, corn and blue cheese, with Old Bay ranch. Add chicken or crispy chicken for $5.95." },
          { name: "Raspberry House Salad", price: "$6.95", about: "Arugula blend, celery, raspberries and crispy onions, with raspberry balsamic. Add chicken or crispy chicken for $5.95." },
          { name: "Mo's Caesar Salad", price: "$6.95" },
        ],
      },
      {
        station: "Appetizers",
        main: false,
        items: [
          { name: "Calamari", price: "$12.95", about: "Crispy calamari rings with Thai chili sauce or spicy mayo." },
          { name: "Charcoal Chicken Nachos", price: "$8.95", about: "Charcoal chicken, queso, black beans, pickled jalapeños, pico de gallo, lime crema, cilantro." },
          { name: "Crispy Fried Chicken Wings", price: "$9.95" },
          { name: "Fried Cauliflower", price: "$5.95", about: "Crispy cauliflower in gochujang glaze, with sesame and scallion." },
          { name: "Loaded French Fries", price: "$6.95", about: "Fries with seasoned salt, beef bacon, sharp cheddar, cheese sauce, tomatoes and green onion." },
          { name: "French Fries", price: "$5.00" },
        ],
      },
      {
        station: "Desserts",
        main: false,
        items: [
          { name: "Brownie à la Mode", price: "$7.95", about: "Warm chocolate brownie with vanilla ice cream and caramel or chocolate drizzle." },
          { name: "Apple Pie à la Mode", price: "$8.95", about: "Warm apple pie with vanilla ice cream and caramel or chocolate drizzle." },
          { name: "Cookie à la Mode", price: "$7.95", about: "Warm chocolate chip cookie with vanilla ice cream and caramel or chocolate drizzle." },
        ],
      },
      {
        station: "Drinks",
        main: false,
        items: [
          { name: "Mo's House Peach Tea", price: "$5.00", about: "Peach iced tea and house lemonade, half and half." },
          { name: "Mo's House Lemonade", price: "$5.00" },
          { name: "Canned Soda", price: "$3.50" },
          { name: "Canned Water", price: "$3.50" },
        ],
      },
    ],
  },

  // Bowls you build on Transact (pick a protein, a base, toppings); one dish each.
  "bsc-bento-sushi": {
    transactId: 1932,
    sections: [
      {
        station: "Bowls & Bento Boxes",
        main: true,
        items: [
          { name: "Bento Box", price: "$15.00", about: "California rolls, gyoza, sunomono salad and steamed rice with beef, chashu pork, chicken or inari tofu, garnished with green onions and sesame seeds." },
          { name: "Poke Bowl", price: "$16.00", about: "Salmon, tuna, spicy California or tofu on sushi rice or lettuce, with your pick of avocado, sunomono salad, edamame, seaweed salad, spicy mayo, teriyaki, crispy onions and sesame seeds." },
          { name: "Donburi Bowl", price: "$12.50", about: "Chicken, beef, chashu pork or inari tofu over steamed rice with napa cabbage, carrots and onions in a teriyaki glaze, garnished with green onions and sesame seeds." },
        ],
      },
    ],
  },
};

const NO_NUTRITION: Nutrition = {
  calories: null, fat: null, saturatedFat: null, transFat: null, cholesterol: null, sodium: null, carbs: null,
  fiber: null, sugar: null, addedSugar: null, protein: null, vitaminD: null, calcium: null, iron: null, potassium: null,
};

/**
 * A stall item's dish id. Like the BLC cafe's (lib/square-menu.ts), a stable
 * negative number, so it never collides with Nutrislice's positive food ids:
 * hashed from the stall and the item's name, so renaming an item here makes it
 * a new dish (keep names as they are once people have ranked them).
 */
export function stuceFoodId(menuTypeSlug: string, name: string): number {
  const hex = createHash("sha256").update(`stuce:${menuTypeSlug}:${name}`).digest("hex").slice(0, 12); // 48 bits
  return -(parseInt(hex, 16) + 1);
}

/** A stall's menu as dishes, in menu order; empty for a stall not copied yet. */
export function stuceDishes(menuTypeSlug: string): FullDish[] {
  return (STUCE_MENUS[menuTypeSlug]?.sections ?? []).flatMap((section) =>
    section.items.map((item) => ({
      id: stuceFoodId(menuTypeSlug, item.name),
      name: item.name,
      station: section.station,
      calories: null,
      nutrition: NO_NUTRITION,
      servingSize: null,
      servingGrams: null,
      tags: [],
      isMain: section.main,
      price: item.price,
      ingredients: item.about ?? null,
      ingredientsLabel: "About",
    })),
  );
}
