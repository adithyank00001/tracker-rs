"use client";

import { useEffect } from "react";

const BODY_CLASS = "public-page";

export function PublicBodyClass() {
  useEffect(() => {
    document.body.classList.add(BODY_CLASS);
    return () => document.body.classList.remove(BODY_CLASS);
  }, []);
  return null;
}
