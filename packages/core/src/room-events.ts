import { z } from "zod";

/** `web` publishes on this Redis channel when who may do what in a room changes. `sync` listens. */
export const ROOM_CHANNEL = "shellby:rooms";

export const roomEventSchema = z.object({
  type: z.enum(["room-ended", "access-changed"]),
  roomId: z.string(),
});
export type RoomEvent = z.infer<typeof roomEventSchema>;
