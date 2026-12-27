"use client";

import { useSyncExternalStore } from "react";
import RocketGame from "./RocketGame";

const subscribe = () => () => {};

export default function RocketLoader(props: { displayFont: string; bodyFont: string }) {
  const client = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
  return client ? <RocketGame {...props} /> : null;
}
