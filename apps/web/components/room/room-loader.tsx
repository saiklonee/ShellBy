"use client";

import dynamic from "next/dynamic";

// The editor needs a real browser, so the server never renders it.
export const RoomLoader = dynamic(() => import("./room.tsx").then((module) => module.Room), {
  ssr: false,
  loading: () => <p className="p-6 text-muted">Opening the room</p>,
});
