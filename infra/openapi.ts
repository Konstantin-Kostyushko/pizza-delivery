import { z } from "zod";
import { routes } from "../packages/contracts/routes";
import { writeFileSync } from "node:fs";
const paths: Record<string, any> = {};
const uuid = "00000000-0000-4000-8000-000000000001";
const samples: Record<string, unknown> = {
  email: "new@pizza.test",
  password: "<your-long-password>",
  currentPassword: "<current-password>",
  newPassword: "<replacement-password>",
  firstName: "Анна",
  lastName: "Тест",
  name: "Классика",
  description: "Сыр и томаты",
  priceMinor: 1990,
  ingredientIds: [uuid],
  code: "PIZZA10",
  enabled: true,
  percent: 10,
  startsAt: "2026-01-01T00:00:00Z",
  endsAt: "2027-01-01T00:00:00Z",
  active: true,
  address: "Минск, улица Примерная 1",
  quantity: 1,
  cartVersion: 1,
  expectedTotalMinor: 1990,
  fulfillment: "DELIVERY",
  paymentMethod: "CASH",
  pizzaId: uuid,
  comment: "Домофон",
  status: "CONFIRMED",
  expectedStatus: "NEW",
  state: "DRAFT",
};
for (const [key, validator] of Object.entries(routes)) {
  const [verb, raw] = key.split(" "),
    path = "/" + raw.replace(":id", "{id}"),
    method = verb.toLowerCase(),
    auth = !["auth/register", "auth/login"].includes(raw);
  const schema = z.toJSONSchema(validator, { io: "input" }) as any;
  delete schema.$schema;
  const params: any[] = [];
  const param = (
    name: string,
    where: string,
    example: unknown,
    required = true,
  ) =>
    params.push({
      name,
      in: where,
      required,
      schema: { type: typeof example === "number" ? "integer" : "string" },
      example,
    });
  if (path.includes("{id}")) param("id", "path", uuid);
  if (auth && verb !== "GET")
    param("X-CSRF-Token", "header", "<csrf from GET /me>");
  if (key === "POST orders") param("Idempotency-Key", "header", uuid);
  if (raw.endsWith("top-pizzas")) param("month", "query", "2026-12");
  if (
    verb === "GET" &&
    /(pizzas|locations|users|orders|ingredients|promotions|customer-averages)$/.test(
      raw,
    )
  ) {
    param("page", "query", 1, false);
    param("limit", "query", 20, false);
    if (["locations", "pizzas", "admin/users"].includes(raw))
      param("q", "query", "а", false);
    if (raw === "admin/orders") {
      param("status", "query", "NEW", false);
      param("activeOnly", "query", "true", false);
      param("userId", "query", uuid, false);
    }
  }
  const success =
    verb === "DELETE"
      ? 204
      : verb === "POST" && !["auth/login", "auth/logout"].includes(raw)
        ? 201
        : 200;
  const op: any = {
    summary: key,
    tags: [
      !auth
        ? "Public"
        : raw.startsWith("admin/")
          ? "ADMIN"
          : raw.startsWith("me") || raw === "auth/logout"
            ? "Account"
            : "USER",
    ],
    security: auth ? [{ cookie: [] }] : [],
    parameters: params,
    responses: {
      [success]: { description: "Success" },
      default: {
        description: "Request failed",
        content: {
          "application/json": {
            example: {
              traceId: uuid,
              message: "Проверьте данные",
              code: "HTTP_400",
            },
          },
        },
      },
    },
  };
  if (Object.keys(schema.properties).length)
    op.requestBody = {
      required: true,
      content: {
        "application/json": {
          schema,
          example: Object.fromEntries(
            Object.keys(schema.properties)
              .filter((k) => k in samples)
              .map((k) => [k, samples[k]]),
          ),
        },
      },
    };
  if (key.endsWith("/image") && verb === "PUT")
    op.requestBody = {
      required: true,
      content: {
        "multipart/form-data": {
          schema: {
            type: "object",
            required: ["image"],
            properties: { image: { type: "string", format: "binary" } },
          },
        },
      },
    };
  paths[path] ??= {};
  paths[path][method] = op;
}
writeFileSync(
  "docs/openapi.json",
  JSON.stringify(
    {
      openapi: "3.1.0",
      info: { title: "Pizza Delivery", version: "1.0.0" },
      servers: [{ url: "http://localhost:8080/api/v1" }],
      components: {
        securitySchemes: {
          cookie: { type: "apiKey", in: "cookie", name: "pizza" },
        },
      },
      paths,
    },
    null,
    2,
  ),
);
