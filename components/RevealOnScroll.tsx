"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

interface RevealOnScrollProps {
  children: ReactNode;
  className?: string;
  /** Delay (in milliseconds) before the animation starts once visible */
  delay?: number;
  /**
   * If true, the element animates the first time it appears
   * and stays visible (does not reset when scrolled out).
   */
  once?: boolean;
  /** When true, disable entry animation and show content statically */
  disableAnimation?: boolean;
}

export function RevealOnScroll({
  children,
  className = "",
  delay = 0,
  once = true,
  disableAnimation = false,
}: RevealOnScrollProps) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [isVisible, setIsVisible] = useState(false);

  useEffect(() => {
    if (disableAnimation) return;
    if (typeof window === "undefined") return;
    const element = ref.current;
    if (!element) return;

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (!entry) return;

        if (entry.isIntersecting) {
          setIsVisible(true);
          if (once) {
            observer.disconnect();
          }
        } else if (!once) {
          setIsVisible(false);
        }
      },
      {
        threshold: 0.15,
      },
    );

    observer.observe(element);
    return () => observer.disconnect();
  }, [once, disableAnimation]);

  const baseClasses = disableAnimation
    ? ""
    : "transform-gpu transition-all duration-500 ease-out will-change-transform will-change-opacity";
  const hiddenClasses = disableAnimation ? "" : "opacity-0 translate-y-4";
  const visibleClasses = disableAnimation ? "" : "opacity-100 translate-y-0";

  return (
    <div
      ref={ref}
      className={`${baseClasses} ${
        isVisible ? visibleClasses : hiddenClasses
      } ${className}`}
      style={{ transitionDelay: `${delay}ms` }}
    >
      {children}
    </div>
  );
}

