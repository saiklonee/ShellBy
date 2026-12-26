import { ROOM_CHANNEL, type RoomEvent } from "@shellby/core/room-events";
import { Redis } from "ioredis";

let redis: Redis | undefined;

/** The database already holds the change, and `sync` rechecks it, so a lost message only causes a delay. */
export async function publishRoomEvent(event: RoomEvent) {
  if (!redis) {
    redis = new Redis(process.env.REDIS_URL!);
    redis.on("error", (error) => console.error(`Redis error: ${error.message}`));
  }
  const sent = redis
    .publish(ROOM_CHANNEL, JSON.stringify(event))
    .catch((error: Error) => console.error(`Room event was not sent: ${error.message}`));
  await Promise.race([sent, new Promise((resolve) => setTimeout(resolve, 2_000))]);
}
