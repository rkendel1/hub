/**
 * Where the products are, from the deployment's configuration (HUB_ORIGIN_<PRODUCT>). Public: it names addresses the
 * page needs to call, and nothing about anyone.
 */
import { s } from "@feltdb/feltkit";
import { app } from "./app.js";
import { configuredProducts } from "../shared/products.js";

const Product = s.object({
  id: s.string(),
  name: s.string(),
  owns: s.string(),
  access: s.string(),
  origin: s.nullable(s.string()),
  problem: s.nullable(s.string()),
});

export const get = app.query({
  access: "public",
  args: {},
  returns: s.object({ products: s.array(Product), production: s.boolean() }),
  handler: async (ctx) => {
    const production = ctx.environment.production;
    return { products: configuredProducts(process.env, production), production };
  },
});
