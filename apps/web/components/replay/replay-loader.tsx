"use client";

import dynamic from "next/dynamic";
import { Loading } from "../loading.tsx";

export const ReplayLoader = dynamic(() => import("./replay.tsx").then((module) => module.Replay), {
  ssr: false,
  loading: () => <Loading text="Opening the replay" />,
});
