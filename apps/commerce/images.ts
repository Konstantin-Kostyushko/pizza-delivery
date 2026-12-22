import sharp from "sharp";
import express from "express";
import { copyFile, unlink, readFile, access } from "node:fs/promises";
import { tx, media, id, event, local, env } from "../db";
import { Failure, check } from "../../packages/contracts";
const file = (key: string) => media + "/" + key;
const exists = (key: string) =>
  access(file(key)).then(
    () => true,
    () => false,
  );
export async function read(pid: string) {
  return tx("commerce", async (q) => {
    const [p] = await q(
      "select imageKey from pizzas where id=? and state='ACTIVE' FOR UPDATE",
      pid,
    );
    check(p, 404);
    return readFile(file(p.imageKey));
  });
}
export async function upload(pid: string, bytes: Buffer) {
  const key = id() + ".webp";
  const image = sharp(bytes, { limitInputPixels: 16000000 });
  const info = await image.metadata().catch(() => null);
  check(
    info && ["jpeg", "png", "webp"].includes(info.format),
    415,
    "Нужен JPEG, PNG или WebP",
  );
  await image
    .webp()
    .toFile(file(key))
    .catch(() => {
      throw new Failure(415, "Повреждённое изображение");
    });
  return change(pid, key);
}
async function recover(pid: string) {
  await tx("commerce", async (q) => {
    await q("select id from pizzas where id=? FOR UPDATE", pid);
    const [job] = await q(
      "select * from file_jobs where pizzaId=? FOR UPDATE",
      pid,
    );
    if (!job) return;
    if (
      job.originalKey &&
      job.phase === "PREPARED" &&
      !(await exists(job.originalKey))
    )
      await copyFile(file(job.stagedKey), file(job.originalKey));
    if (await exists(job.stagedKey)) await unlink(file(job.stagedKey));
    await q("delete from file_jobs where pizzaId=?", pid);
  });
}
export async function change(
  pid: string,
  key: string | null = null,
  remove = unlink,
) {
  const stagedKey = id() + ".bak",
    job = id();
  const p = await tx("commerce", async (q) => {
    const [p] = await q(
      "select * from pizzas where id=? and state!='DELETED' FOR UPDATE",
      pid,
    );
    check(p, 404);
    await q(
      "insert into file_jobs(id,pizzaId,originalKey,stagedKey,phase) values(?,?,?,?,'PREPARED')",
      job,
      pid,
      p.imageKey,
      stagedKey,
    );
    return p;
  });
  try {
    await tx("commerce", async (q) => {
      const [current] = await q(
        "select version from pizzas where id=? FOR UPDATE",
        pid,
      );
      check(
        current.version === p.version &&
          (await q("select id from file_jobs where id=? FOR UPDATE", job))
            .length,
        409,
      );
      if (p.imageKey) {
        await copyFile(file(p.imageKey), file(stagedKey));
        check(
          (await readFile(file(p.imageKey))).equals(
            await readFile(file(stagedKey)),
          ),
          409,
        );
        await remove(file(p.imageKey));
      }
      await q(
        "update pizzas set imageKey=?,state=?,version=version+1 where id=?",
        key,
        key ? p.state : "DELETED",
        pid,
      );
      await q("update file_jobs set phase='COMMITTED' where id=?", job);
      await event(q, "catalog.changed.v1", { id: pid }, id());
    });
  } catch {
    await recover(pid);
    const [after] = await tx("commerce", (q) =>
      q("select * from pizzas where id=?", pid),
    );
    if (key ? after.imageKey !== key : after.state !== "DELETED")
      throw new Failure(
        409,
        "Не удалось удалить изображение",
        "IMAGE_DELETE_FAILED",
      );
  }
  await recover(pid).catch(() => {});
  return { imageKey: key };
}
export async function initMedia() {
  const run = async () => {
    for (const j of await tx("commerce", (q) =>
      q("select pizzaId from file_jobs"),
    ))
      await recover(j.pizzaId);
  };
  await run();
  setInterval(
    () => run().catch(() => console.error("media recovery failed")),
    60000,
  ).unref();
  if (!local)
    express()
      .use(express.raw({ type: () => true, limit: "5mb" }))
      .all("/:id", async (req, res) => {
        try {
          check(
            env.MEDIA_SECRET && req.get("authorization") === env.MEDIA_SECRET,
            403,
          );
          if (req.method === "PUT")
            res.json(await upload(req.params.id, req.body));
          else res.type("webp").send(await read(req.params.id));
        } catch (e: any) {
          res.status(e.status || 500).json({
            code: e.code,
            message: e instanceof Failure ? e.message : "Ошибка файла",
            traceId: id(),
          });
        }
      })
      .listen(3001);
}
