import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { parseSquareProducts } from "./square-menu";

test("Square descriptions expose only display text and render escaped entities", () => {
  const products = parseSquareProducts([{ data: [{
    id: "example",
    name: "Egg sandwich",
    short_description: "<p>Egg &amp; cheese</p><script>hidden</script><template>also hidden</template>" +
      "<p>Served warm<br>&lt;example&gt;</p>",
  }] }]);
  const description = products.get("blc-snacks")?.[0].ingredients;
  assert.equal(description, "Egg & cheese Served warm <example>");
  assert.equal(renderToStaticMarkup(createElement("p", null, description)),
    "<p>Egg &amp; cheese Served warm &lt;example&gt;</p>");
});
