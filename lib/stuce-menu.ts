// The food stalls in the Bloomberg Student Center ("Stuce"): Ralph's Marketplace
// on the ground floor and Mo's Place upstairs. They only sell through Transact
// Mobile Ordering, which has no public API, so these menus are copied by hand
// from its web version, https://weborder.transactcampus.com/87/<location id>
// (JHU Homewood is campus 87). Stall menus are fixed, the same every day; when a
// stall changes its menu, edit it here. Copied 2026-12-05 (Bento Sushi 2026-12-06;
// Koshary, Kitsch and Any Day Now 2026-12-07). Transact only shows an open
// stall's menu.
//
// Left out: combo meals (an entrée with a side and a drink, already listed on
// their own), Connie's party packs, and add-on sauces and dips.
import { createHash } from "node:crypto";
import type { FullDish, Nutrition } from "@slopkins/core/menu-types";

type Item = { name: string; price: string; about?: string };
/** One heading on a stall's menu; `main` puts its items in the stall's Mains list. */
type Section = { station: string; main: boolean; items: Item[] };

const HALAL = " We serve halal chicken.";

/** Keyed by the tab's menuTypeSlug in packages/core/src/halls.ts. */
const STUCE_MENUS: Record<string, { transactId: number; sections: Section[] }> = {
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

  "bsc-koshary": {
    transactId: 1935,
    sections: [
      {
        station: "Salads & Bowls",
        main: true,
        items: [
          { name: "Street Bowl", price: "$11.20", about: "Rice, salata baladi, your choice of dressing and one protein: street beef skillet, vegan chicken shawarma, halal musakhan chicken, falafel, fava beans or tofu." },
          { name: "Protein Salad Bowl", price: "$12.64", about: "Salad mix and salata baladi topped with your choice of protein, hummus, pickles and tahini (contains sesame). Add rice for $0.80." },
          { name: "Koshary Bowl", price: "$10.40", about: "Rice topped with lentils, gluten-free pasta, chickpeas, signature tomato sauce, vinaigrette and fried onions, with one free dressing. Add a protein for $3." },
          { name: "Moussaka Bowl", price: "$10.40", about: "Rice and roasted eggplant in tomato sauce, topped with chickpeas." },
        ],
      },
      {
        station: "Flatbreads",
        main: true,
        items: [
          { name: "Cheese Flatbread", price: "$9.60", about: "Warm flatbread brushed with signature tomato sauce, topped with mozzarella and feta. Add halal pepperoni for $2." },
          { name: "Mediterranean Flatbread", price: "$10.40", about: "Tomato, olives, onion, feta and arugula. Add halal pepperoni for $2 or mozzarella for $1." },
          { name: "Koshary Flatbread", price: "$13.00" },
          { name: "Zaatar Flatbread", price: "$9.72", about: "Warm flatbread brushed with za'atar (contains sesame), topped with salata baladi (tomato, onion, cucumber) and a drizzle of olive oil. Add mozzarella for $1." },
          { name: "Smash Falafel Flatbread", price: "$10.40", about: "Falafel, arugula, onions and tahini (contains sesame), smashed over flatbread." },
        ],
      },
      {
        station: "Small Bites & Snacks",
        main: false,
        items: [
          { name: "Bread and Dip", price: "$5.60", about: "Up to 3 dips (hummus, garlic, red pepper, tahini or spicy pepper) with a warm pita." },
          { name: "Loaded Hummus", price: "$8.44", about: "Hummus (contains sesame) topped with your choice of protein and fresh garnishes." },
          { name: "Lentil Soup", price: "$9.12", about: "For a loaded version, add rice and a protein for $3.12 each, topped with garlic aioli and fried onions." },
          { name: "Pita Chips Bag", price: "$3.08", about: "Contains sesame." },
        ],
      },
      {
        station: "Dessert",
        main: false,
        items: [
          { name: "Kunafa Flatbread", price: "$12.00", about: "Crispy kataifi pastry over warm melted cheese, baked on flatbread and topped with sweet syrup. Add walnuts or chocolate drizzle for $0.75." },
        ],
      },
      {
        station: "Smoothies",
        main: false,
        items: [
          { name: "Roseberry Smoothie", price: "$6.85", about: "Strawberry, blueberry, banana, oat milk, rose water." },
          { name: "Sunshine Smoothie", price: "$6.85", about: "Strawberry and mango." },
          { name: "Purple Cowboy Smoothie", price: "$6.85", about: "Mixed berries and strawberries." },
          { name: "Madagascar Smoothie", price: "$6.85", about: "Strawberry, mango and banana." },
        ],
      },
      {
        station: "Coffee",
        main: false,
        items: [
          { name: "Tiramisu (Iced)", price: "$6.32", about: "Oat milk and vanilla over ice, topped with tiramisu cold foam, espresso and cocoa powder. Contains dairy (whipped cream)." },
          { name: "Golden Clouds", price: "$6.32", about: "Iced or hot. Oat milk, vanilla and espresso with a caramel drizzle." },
          { name: "Frost Kiss", price: "$6.32", about: "Iced or hot. Oat milk, chocolate sauce, peppermint and espresso with a chocolate drizzle." },
          { name: "Harvest Spice", price: "$6.32", about: "Iced or hot. Oat milk, pumpkin spice, cinnamon and espresso topped with cinnamon sugar." },
          { name: "Spice Harmony", price: "$6.32", about: "Iced or hot. Oat milk, black tea, vanilla, clove, cardamom, cinnamon and honey." },
          { name: "Coffee Date (Frozen)", price: "$7.57", about: "Oat milk, fresh dates, banana and coffee." },
          { name: "Turkish Coffee", price: "$3.20", about: "Finely ground light roast with cardamom." },
        ],
      },
      {
        station: "Drinks",
        main: false,
        items: [
          { name: "Ruby Refresher", price: "$3.20" },
          { name: "Mint Lemonade", price: "$3.20", about: "Fresh mint and sparkling lemon." },
          { name: "Guava Juice", price: "$3.20" },
          { name: "Mango Juice", price: "$3.20" },
          { name: "Lemon Lime Soda", price: "$2.80" },
          { name: "Orange Soda", price: "$2.80" },
        ],
      },
    ],
  },

  "bsc-kitsch": {
    transactId: 1939,
    sections: [
      {
        station: "Breakfast",
        main: true,
        items: [
          { name: "Classic Double", price: "$12.00", about: "Bacon, sausage, scrambled egg, American cheese." },
          { name: "Breaky (Build Your Own)", price: "$9.50", about: "Comes with egg; all meats are griddled." },
          { name: "Kitschwich", price: "$8.00", about: "Where it all began: scrambled egg and American cheese." },
          { name: "Cuban Sandwich", price: "$11.00", about: "Ham, onion, pickle, fried egg, Swiss, dijonnaise." },
          { name: "Monte Cristo", price: "$11.00", about: "Deli turkey, jalapeño, fried egg, cheddar, strawberry jam, powdered sugar." },
          { name: "Bluejay Breakfast Burger", price: "$14.00", about: "4 oz smash patty, smash sauce, griddled onion and a fried egg." },
          { name: "Rise and Shine", price: "$16.00", about: "2 eggs, your choice of protein and a hash brown." },
          { name: "Short Stack", price: "$16.00", about: "3 buttermilk pancakes with your choice of protein, maple syrup and butter." },
          { name: "Avocado Toast", price: "$7.50", about: "Your choice of bread, salt and pepper, half an avocado." },
          { name: "Chesapeake Avocado Toast", price: "$8.50", about: "Tomato, cucumber, sprouts, Old Bay." },
          { name: "Everything Spice Avocado Toast", price: "$8.50", about: "Capers, onion, cream cheese, everything spice." },
          { name: "Southwest Avocado Toast", price: "$8.50", about: "Salsa verde, jalapeño, cilantro." },
          { name: "Bagel and Schmear", price: "$5.50", about: "Plain or everything bagel with cream cheese." },
        ],
      },
      {
        station: "Lunch",
        main: true,
        items: [
          { name: "Lunchy (Build Your Own)", price: "$7.50", about: "Egg, bacon, sausage and burger are griddled." },
          { name: "Seoul Man", price: "$15.00", about: "Grilled chicken breast, kimchi, cucumber, avocado, gochujang mayo." },
          { name: "Honey Mustard Chicken Wrap", price: "$15.00", about: "Grilled chicken breast, Swiss, honey mustard and spinach in a spinach wrap." },
          { name: "The Club", price: "$14.00", about: "Ham, turkey, bacon, cheddar, lettuce, tomato, gochujang mayo, mustard." },
          { name: "BLT", price: "$12.00", about: "Double bacon, double lettuce, double tomato, dijonnaise." },
          { name: "Berkeley", price: "$12.00", about: "Hummus, lots of veggies, avocado, mustard." },
          { name: "Chicken Deli Salad", price: "$11.00" },
          { name: "Grilled Cheese", price: "$8.50", about: "Cheddar and American." },
        ],
      },
      {
        station: "Salads",
        main: true,
        items: [
          { name: "Garden Salad", price: "$9.00", about: "Spring mix with cucumber, tomato and carrot, with apple cider vinaigrette." },
          { name: "Kale Caesar", price: "$9.00", about: "Kale in house Caesar dressing with garlic brioche croutons and parmesan." },
          { name: "Quinoa Salad", price: "$11.00", about: "Red quinoa, baby spinach, roasted peppers, zucchini, yellow squash and red onion in honey mustard vinaigrette. Gluten-free, dairy-free." },
        ],
      },
      {
        station: "Sides",
        main: false,
        items: [
          { name: "French Fries", price: "$5.00", about: "Tossed in Old Bay, rosemary oil, or plain salt and pepper." },
          { name: "Tater Tots", price: "$5.00", about: "Tossed in Old Bay, rosemary oil, or plain salt and pepper." },
          { name: "Mac and Cheese", price: "$6.00", about: "Cavatappi in cheddar sauce. Ask for Nashville hot or Old Bay." },
          { name: "Hash Brown Patty", price: "$2.00", about: "Griddled in butter, with your choice of sauce." },
          { name: "Chicken Deli Salad Scoop", price: "$6.00" },
          { name: "Side Bacon", price: "$3.00" },
          { name: "Side Egg", price: "$3.00" },
          { name: "Granola Parfait", price: "$5.00", about: "Yogurt, honey, strawberry jam, honey oat granola." },
          { name: "Griddled Croissant", price: "$5.00", about: "With 2 of: Nutella, honey, chocolate sauce, tahini, strawberry jam, caramel." },
          { name: "Split and Griddy Muffin", price: "$4.00", about: "A muffin griddled in butter." },
          { name: "Cap'n Crunch Crispy", price: "$4.00" },
          { name: "Cookie", price: "$4.00", about: "Chocolate chip or oatmeal raisin, baked in house." },
          { name: "BBQ Chips", price: "$2.00" },
          { name: "Plain Chips", price: "$2.00" },
        ],
      },
      {
        station: "Drinks",
        main: false,
        items: [
          { name: "Coffee", price: "$4.50" },
          { name: "Chai Latte", price: "$5.00" },
          { name: "London Bridge", price: "$5.00" },
          { name: "Hot Tea", price: "$4.50" },
          { name: "Small Frappe", price: "$6.50", about: "Chocolate, vanilla, caramel or dirty chai." },
          { name: "Large Frappe", price: "$8.00", about: "Chocolate, vanilla, caramel or dirty chai." },
          { name: "Seasonal Frappe", price: "$7.50", about: "House chocolate sauce, mint syrup and cold brew, blended and topped with whipped cream." },
          { name: "Seasonal Cider", price: "$7.00" },
          { name: "Lemonade and Tea", price: "$4.50", about: "Lemonade and iced tea." },
          { name: "Kitsch Machine", price: "$9.00", about: "Strawberry, mango, banana, kale, agave, chia seed, oat milk." },
          { name: "Berries and Cream", price: "$9.00", about: "Blueberry, strawberry, agave, oat milk, pomegranate." },
          { name: "Golden Milk and Mango", price: "$9.00", about: "Mango, ginger, turmeric, oat milk, chai syrup." },
          { name: "PB and J", price: "$9.00", about: "Strawberry, banana, agave, tahini, oat milk." },
          { name: "Umbria Cold Brew", price: "$5.00" },
          { name: "Kombucha", price: "$4.50" },
          { name: "Comeback Soda", price: "$5.50" },
          { name: "Dram Sparkling Water", price: "$5.00" },
          { name: "Nixie Seltzer", price: "$3.00" },
          { name: "Icaro", price: "$4.50" },
          { name: "Narra", price: "$5.50" },
          { name: "Update", price: "$5.50" },
          { name: "Open Water", price: "$3.50" },
        ],
      },
    ],
  },

  // A coffee bar. Like the BLC cafe, every item counts as a main, so the tab
  // lists them by station.
  "bsc-any-day-now": {
    transactId: 1933,
    sections: [
      {
        station: "Pastries",
        main: true,
        items: [
          { name: "Butter Croissant", price: "$3.20" },
          { name: "Chocolate Croissant", price: "$3.20" },
          { name: "Blueberry Muffin", price: "$3.20" },
          { name: "Cinnamon Muffin", price: "$3.20" },
        ],
      },
      {
        station: "Coffee",
        main: true,
        items: [
          { name: "Drip Coffee", price: "$2.40" },
          { name: "Espresso", price: "$3.20" },
          { name: "Americano", price: "$3.20" },
          { name: "Cortado", price: "$3.20" },
          { name: "Cappuccino", price: "$3.60" },
          { name: "Latte", price: "$4.00" },
          { name: "Flat White", price: "$4.00" },
          { name: "Macchiato", price: "$4.00" },
          { name: "Masala Chai Latte", price: "$4.40" },
          { name: "Matcha Latte", price: "$4.40" },
          { name: "Vietnamese Iced Coffee", price: "$4.40" },
          { name: "House Cold Brew", price: "$3.20" },
        ],
      },
      {
        station: "Drinks",
        main: true,
        items: [
          { name: "Hot Tea", price: "$2.40" },
          { name: "Green Tea", price: "$3.20" },
          { name: "Hot Chocolate", price: "$3.20" },
          { name: "Peach Iced Tea", price: "$2.80" },
          { name: "Lemonade", price: "$3.20" },
          { name: "Sparkling Water", price: "$2.40" },
          { name: "Still Water", price: "$1.76" },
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
function stuceFoodId(menuTypeSlug: string, name: string): number {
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
