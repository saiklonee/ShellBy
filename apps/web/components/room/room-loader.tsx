"use client";

import dynamic from "next/dynamic";
import { Loading } from "../loading.tsx";

// The editor needs a real browser, so the server never renders it.
export const RoomLoader = dynamic(() => import("./room.tsx").then((module) => module.Room), {
  ssr: false,
  loading: () => <Loading text="Opening the room" />,
});
