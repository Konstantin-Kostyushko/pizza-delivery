import "reflect-metadata";
import { migrate, local, tx } from "./db";
import { seed } from "./seed";
import { serve, client, Handler } from "./rpc";
async function main() {
  const service = process.argv[2];
  if (service === "reindex") {
    await (await import("./commerce/search")).reindex();
    process.exit(0);
  }
  if (service === "dlq") {
    await (
      await import("./events")
    ).replay(process.argv[3], process.argv[4] === "replay");
    process.exit(0);
  }
  if (local || service === "migrate") await migrate();
  if (local || service === "seed") await seed();
  if (["seed", "migrate"].includes(service) || process.argv[3] === "init")
    return process.exit(0);
  if (service === "notifications" || service === "log-worker")
    return (await import("./events")).worker(service);
  const handlers: Record<string, Handler> = {};
  if (local || service === "identity")
    handlers.identity = (await import("./identity")).identity;
  if (local || service === "commerce") {
    const mod = await import("./commerce");
    handlers.commerce = mod.commerce;
    await mod.setup();
  }
  if (!local && handlers[service]) {
    await serve(service, handlers[service]);
    return (await import("./events")).publisher(service);
  }
  const call = local
    ? async (s: string, r: Parameters<Handler>[0]) => handlers[s](r)
    : await client();
  await (await import("./gateway")).start(call);
}
main().catch((e) => {
  console.error(e.code || e.name, local ? e : "");
  process.exit(1);
});
