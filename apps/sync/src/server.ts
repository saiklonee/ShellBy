import { Server } from "@hocuspocus/server";
import { db } from "@shellby/db/client";
import { pino } from "pino";
import { admit, documentName, followAccess, roomIdOf } from "./auth.ts";
import { recordRooms } from "./events.ts";
import { loadDocument, saveDocument } from "./persistence.ts";
import { followRuns } from "./results.ts";

const log = pino();

export async function startSync(options: { port: number; secret: string; redisUrl: string; recheckMs?: number }) {
  const { redisUrl, recheckMs = 30_000 } = options;
  const recorder = recordRooms(log);
  const server = new Server({
    port: options.port,
    quiet: true,
    stopOnSignals: false,
    // Save 2 seconds after the last change, and at least every 10 seconds while people type.
    debounce: 2_000,
    maxDebounce: 10_000,
    websocketOptions: { maxPayload: 1024 * 1024 },

    async onAuthenticate({ token, documentName, connectionConfig }) {
      const { pass, readOnly } = await admit(token, documentName, options.secret);
      connectionConfig.readOnly = readOnly;
      return pass;
    },
    async onRequest({ request, response }) {
      if (!request.url?.endsWith("/health")) return;
      const ok = await db.execute("select 1").then(() => true, () => false);
      response.writeHead(ok ? 200 : 503, { "Content-Type": "application/json" });
      response.end(JSON.stringify({ ok }));
      throw null; // tells Hocuspocus that the request was answered
    },
    onLoadDocument: ({ documentName }) => loadDocument(roomIdOf(documentName)),
    afterLoadDocument: ({ documentName, document }) => recorder.start(roomIdOf(documentName), document),
    async connected({ documentName, context }) {
      recorder.add(roomIdOf(documentName), { kind: "joined", payload: { role: context.role } });
    },
    async onDisconnect({ documentName, context }) {
      recorder.add(roomIdOf(documentName), { kind: "left", payload: { role: context.role } });
    },
    async onStoreDocument({ documentName, document }) {
      // Edits first, so the replay never misses something the saved document has.
      await recorder.flush(roomIdOf(documentName));
      await saveDocument(roomIdOf(documentName), document);
    },
    afterUnloadDocument: ({ documentName }) => recorder.stop(roomIdOf(documentName)),
  });
  await server.listen();
  const access = followAccess({ server: server.hocuspocus, redisUrl, recheckMs, log });
  const results = followRuns({
    redisUrl,
    recheckMs,
    log,
    // Only the ID. Each browser then asks `web` for the parts its person may see.
    changed: (roomId, runId) =>
      server.hocuspocus.documents
        .get(documentName(roomId))
        ?.broadcastStateless(JSON.stringify({ type: "run-changed", runId })),
  });
  log.info({ port: server.address.port }, "Sync ready");

  return {
    url: `ws://localhost:${server.address.port}`,
    /** Saves every open document, then stops. */
    async close() {
      access.close();
      await results.close();
      const sockets = [...server.hocuspocus.documents.values()].flatMap((document) =>
        document.getConnections().map((connection) => connection.webSocket),
      );
      await server.destroy();
      for (const socket of sockets) socket.close(1001, "Restarting"); // so browsers reconnect
    },
  };
}

if (import.meta.main) {
  const { SYNC_SECRET: secret, REDIS_URL: redisUrl, SYNC_PORT = "4000" } = process.env;
  if (!secret || !redisUrl) throw new Error("Set SYNC_SECRET and REDIS_URL. See .env.example.");
  const sync = await startSync({ port: Number(SYNC_PORT), secret, redisUrl });
  const stop = async () => {
    await sync.close();
    await db.$client.end();
    process.exit(0);
  };
  process.once("SIGTERM", stop);
  process.once("SIGINT", stop);
}
