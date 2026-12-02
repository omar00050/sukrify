"use client";

import { useEffect, useRef, useState } from "react";
import { animate, useReducedMotion } from "framer-motion";
import { cn } from "@/lib/utils";

export function AnimatedNumber({
  value,
  format,
  className,
  duration = 0.6,
}: {
  value: number;
  format: (value: number) => string;
  className?: string;
  duration?: number;
}) {
  const reduceMotion = useReducedMotion();
  const formatRef = useRef(format);
  formatRef.current = format;
  const currentRef = useRef(0);
  const [display, setDisplay] = useState(() => format(value));

  useEffect(() => {
    if (reduceMotion) {
      currentRef.current = value;
      setDisplay(formatRef.current(value));
      return;
    }
    const from = currentRef.current;
    if (from === value) {
      setDisplay(formatRef.current(value));
      return;
    }
    const controls = animate(from, value, {
      duration,
      ease: [0.22, 1, 0.36, 1],
      onUpdate: (latest) => {
        currentRef.current = latest;
        setDisplay(formatRef.current(latest));
      },
      onComplete: () => {
        currentRef.current = value;
        setDisplay(formatRef.current(value));
      },
    });
    return () => controls.stop();
  }, [value, duration, reduceMotion]);

  return <span className={cn("numeric", className)}>{display}</span>;
}
