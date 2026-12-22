import { z } from "zod";
import { check, Failure, RequestData } from "./index";
const text = (max: number, min = 1) => z.string().trim().min(min).max(max);
const names = { firstName: text(80), lastName: text(80) },
  password = z.string().min(12).max(128),
  auth = { email: text(254).email().toLowerCase(), password };
const code = z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9-]{3,32}$/),
  quantity = z.number().int().min(1).max(99),
  uuid = z.uuid();
const pizza = {
  name: text(120),
  priceMinor: z.int().min(1).max(1000000),
  description: text(2000).nullable().optional(),
};
const location = {
  name: text(120),
  address: text(300),
  description: text(2000),
  active: z.boolean(),
};
const promo = {
  code,
  percent: z.int().min(1).max(100),
  startsAt: z.iso.datetime(),
  endsAt: z.iso.datetime(),
  enabled: z.boolean(),
};
const status = z.enum([
  "NEW",
  "CONFIRMED",
  "PREPARING",
  "OUT_FOR_DELIVERY",
  "READY_FOR_PICKUP",
  "COMPLETED",
  "CANCELLED",
]);
const routes: Record<string, z.ZodType> = {};
const add = (key: string, shape: z.ZodRawShape = {}) =>
  (routes[key] = z.strictObject(shape));
add("POST auth/register", { ...auth, ...names });
add("POST auth/login", auth);
add("POST auth/logout");
add("PATCH me", names);
add("PUT me/password", { currentPassword: password, newPassword: password });
add("DELETE me", { password });
for (const path of [
  "me",
  "pizzas",
  "pizzas/:id",
  "pizzas/:id/image",
  "locations",
  "orders",
  "orders/:id",
  "cart",
  "admin/users",
  "admin/users/:id/orders",
  "admin/orders",
  "admin/orders/:id",
  "admin/reports/top-pizzas",
  "admin/reports/customer-averages",
])
  add("GET " + path);
for (const [path, shape] of Object.entries({
  pizzas: pizza,
  ingredients: { name: text(120) },
  locations: location,
  promotions: promo,
})) {
  add("GET admin/" + path);
  add("POST admin/" + path, shape);
  if (path === "pizzas" || path === "ingredients")
    add("DELETE admin/" + path + "/:id");
  if (path !== "ingredients")
    routes["PATCH admin/" + path + "/:id"] = z
      .strictObject(
        path === "pizzas"
          ? { ...pizza, state: z.enum(["ACTIVE", "ARCHIVED", "DRAFT"]) }
          : shape,
      )
      .partial();
}
add("PUT admin/pizzas/:id/image");
add("PUT admin/pizzas/:id/ingredients", {
  ingredientIds: z.array(uuid).max(100),
});
add("POST cart/items", { pizzaId: uuid, quantity });
add("PATCH cart/items/:id", { quantity });
for (const p of ["cart", "cart/items/:id", "cart/promo"]) add("DELETE " + p);
add("PUT cart/promo", { code });
add("POST orders", {
  cartVersion: z.int().positive(),
  expectedTotalMinor: z.int().nonnegative(),
  fulfillment: z.enum(["DELIVERY", "PICKUP"]),
  address: text(300, 5).optional(),
  locationId: uuid.optional(),
  paymentMethod: z.enum(["CASH", "CARD_ON_RECEIPT"]),
  comment: text(500, 0).optional(),
});
add("PATCH admin/orders/:id/status", { status, expectedStatus: status });
export { routes };
export function validate(r: RequestData) {
  const key =
    r.method +
    " " +
    r.path
      .split("/")
      .map((x) => (uuid.safeParse(x).success ? ":id" : x))
      .join("/");
  const schema = routes[key];
  check(schema, 404, "Не найдено");
  const parsed = schema.safeParse(r.body);
  check(parsed.success);
  r.body = parsed.data as RequestData["body"];
  const query = z
    .strictObject({
      page: z.coerce.number().int().min(1).max(1000000),
      limit: z.coerce.number().int().min(1).max(100),
      q: text(150, 0),
      status,
      userId: uuid,
      activeOnly: z.enum(["true", "false"]),
      month: z.string().regex(/^20\d\d-(0[1-9]|1[0-2])$/),
    })
    .partial()
    .safeParse(r.query);
  check(query.success);
  if (key === "POST orders") {
    check(r.key && /^[\w-]{1,100}$/.test(r.key));
    const b = r.body;
    check(
      b.fulfillment === "DELIVERY"
        ? b.address && !b.locationId
        : b.locationId && !b.address,
    );
  }
  if (key.endsWith("top-pizzas")) check(r.query.month);
}
