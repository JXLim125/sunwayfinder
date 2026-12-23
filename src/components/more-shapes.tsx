"use client";

import { useEffect } from "react";
import { setShape } from "./going";

/** Loads the shapes of all pages. Only the staff frame has it, so no other browser gets that file or its address. */
export function MoreShapes() {
  useEffect(() => void import("./shapes").then(({ Shape }) => setShape(Shape), () => {}), []);
  return null;
}
