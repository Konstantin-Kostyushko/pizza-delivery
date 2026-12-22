import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import express from "express";
import { rateLimit } from "express-rate-limit";
import { resolve } from "node:path";
import { id, env, hash, local } from "../db";
import { validate } from "../../packages/contracts/routes";
import { check, Failure, RequestData } from "../../packages/contracts";
@Module({})
class Gateway {}
export async function start(
  call: (name: string, r: RequestData) => Promise<any>,
) {
  const app = await NestFactory.create(Gateway, { bodyParser: false });
  const server: express.Express = app.getHttpAdapter().getInstance();
  server.disable("x-powered-by");
  server.use(
    "/api/v1/auth",
    rateLimit({
      windowMs: 60000,
      limit: 40,
      handler: (_, res) =>
        res.status(429).json({
          code: "RATE_LIMIT",
          traceId: id(),
          message: "Слишком много попыток",
        }),
    }),
  );
  server.use(
    "/api/v1",
    express.json({ limit: "32kb" }),
    express.raw({ type: "multipart/form-data", limit: "6mb" }),
    async (req, res) => {
      const traceId = id();
      res.set("Cache-Control", "no-store");
      try {
        const path = req.path.slice(1),
          method = req.method,
          token = req.headers.cookie?.match(/(?:^|; *)pizza=([\w-]+)/)?.[1];
        const publicRoute =
          method === "POST" && ["auth/register", "auth/login"].includes(path);
        const r: RequestData = {
          method,
          path,
          body: Buffer.isBuffer(req.body) ? {} : req.body || {},
          query: req.query as Record<string, string>,
          traceId,
          key: req.get("Idempotency-Key"),
        };
        if (method !== "GET")
          check(
            req.get("Origin") === (env.ORIGIN || "http://localhost:8080"),
            403,
            "Недопустимый источник",
          );
        if (!publicRoute) {
          r.user = await call("identity", {
            ...r,
            path: "session",
            body: {},
            token,
          });
          if (method !== "GET")
            check(
              req.get("x-csrf-token") === hash(token!),
              403,
              "Обновите страницу",
            );
          if (!["me", "me/password", "auth/logout"].includes(path))
            check(
              r.user!.role === (path.startsWith("admin/") ? "ADMIN" : "USER"),
              403,
              "Недостаточно прав",
            );
        }
        validate(r);
        const identity = /^(auth\/|me$|me\/password$|admin\/users$)/.test(path);
        if (path.endsWith("/image")) {
          const pizzaId = path.split("/").at(-2)!;
          let bytes: Buffer | undefined;
          if (method === "PUT") {
            check(Buffer.isBuffer(req.body), 415);
            const form = await new Request("http://localhost", {
              method,
              headers: { "content-type": req.get("content-type")! },
              body: new Uint8Array(req.body),
            }).formData();
            const image = form.get("image");
            check(image instanceof File, 415, "Выберите изображение");
            check(image.size <= 5242880, 413, "Максимум 5 МБ");
            bytes = Buffer.from(await image.arrayBuffer());
          }
          if (local) {
            const mod = await import("../commerce/images");
            if (bytes) return res.json(await mod.upload(pizzaId, bytes));
            return res.type("webp").send(await mod.read(pizzaId));
          }
          const response = await fetch("http://commerce:3001/" + pizzaId, {
            method,
            headers: { authorization: env.MEDIA_SECRET! },
            body: bytes ? new Uint8Array(bytes) : undefined,
            signal: AbortSignal.timeout(10000),
          });
          return res
            .status(response.status)
            .type(response.headers.get("content-type")!)
            .send(Buffer.from(await response.arrayBuffer()));
        }
        let result = await call(identity ? "identity" : "commerce", {
          ...r,
          token: path === "auth/logout" ? token : undefined,
        });
        if (path === "auth/login") {
          res.cookie("pizza", result.token, {
            httpOnly: true,
            sameSite: "lax",
            secure: env.NODE_ENV === "production",
            maxAge: 86400000,
          });
          result = { ...result.profile, csrf: hash(result.token) };
        }
        if (path === "me" && method === "GET") result.csrf = hash(token!);
        if (
          path === "auth/logout" ||
          path === "me/password" ||
          (path === "me" && method === "DELETE")
        ) {
          res.clearCookie("pizza");
          if (local && method === "DELETE")
            await call("commerce", { ...r, path: "anonymize" });
        }
        res
          .status(
            method === "DELETE"
              ? 204
              : method === "POST" &&
                  !["auth/login", "auth/logout"].includes(path)
                ? 201
                : 200,
          )
          .json(result ?? {});
      } catch (e: any) {
        const err =
          e instanceof Failure
            ? e
            : new Failure(503, "Сервис временно недоступен");
        console.log(
          JSON.stringify({ traceId, level: "error", status: err.status }),
        );
        res
          .status(err.status)
          .json({ code: err.code, message: err.message, traceId });
      }
    },
  );
  server.use(((err, req, res, next) =>
    res.status(err.status || 400).json({
      traceId: id(),
      code: "BODY",
      message: "Проверьте размер и формат запроса",
    })) as express.ErrorRequestHandler);
  if (local) {
    server.use(express.static("apps/web/dist"));
    server.use((_req, res) =>
      res.sendFile(resolve("apps/web/dist/index.html")),
    );
  }
  express()
    .get("/ready", async (_, res) => {
      try {
        for (const s of ["identity", "commerce"])
          await call(s, {
            method: "GET",
            path: "ready",
            body: {},
            query: {},
            traceId: id(),
          });
        res.send("ok");
      } catch {
        res.sendStatus(503);
      }
    })
    .listen(Number(env.READY_PORT || 3002), local ? "127.0.0.1" : "0.0.0.0");
  await app.listen(
    local ? Number(env.PORT || 8080) : 3000,
    local ? "127.0.0.1" : "0.0.0.0",
  );
}
