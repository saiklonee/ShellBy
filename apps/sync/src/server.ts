import { Server } from "@hocuspocus/server";
import { db } from "@shellby/db/client";
import { pino } from "pino";
import { admit, roomIdOf } from "./auth.ts";
import { loadDocument, saveDocument } from "./persistence.ts";

const log = pino();

export async function startSync(options: { port: number; secret: string; redisUrl: string }) {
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
    onLoadDocument: ({ documentName }) => loadDocument(roomIdOf(documentName)),
    onStoreDocument: ({ documentName, document }) => saveDocument(roomIdOf(documentName), document),
  });
  await server.listen();
  log.info({ port: server.address.port }, "Sync ready");

  return {
    url: `ws://localhost:${server.address.port}`,
    /** Saves every open document, then stops. */
    async close() {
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
