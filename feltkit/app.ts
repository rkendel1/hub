/**
 * Boundry Hub's server: it serves the Hub page and tells it where the products are. Nothing else.
 *
 * Hub has no accounts, no sessions and no product data. A person signs in to each product through that product's own
 * sign-in, and Hub's page calls each product's declared capabilities with that product's own session (the product
 * names Hub's origin in its trusted origins). The products decide who may do what, on every call.
 */
import { feltkit, s } from "@feltdb/feltkit";

export const app = feltkit({
  name: "boundry-hub",
  description: "One place to do your work across the Boundry products, as yourself, with each product keeping its own data and permissions.",
  // No roles and no auth.accounts: Hub has no accounts and no way to sign in to Hub itself. Identity and permission
  // stay with the products.
  roles: {},
});

/**
 * FeltKit needs one declared collection to form an application. Hub writes nothing to it: Hub keeps no state, and
 * every record it shows is read from the product that owns it, as the person, at the time it is shown.
 */
export const unused = app.collection("unused", { at: s.number() });
