"use client";

import { cn } from "@/lib/utils";
import { motion, useAnimate, useInView } from "framer-motion";
import { useEffect } from "react";

export const TypewriterEffect = ({
  words,
  className,
  cursorClassName,
}: {
  words: { text: string; className?: string }[];
  className?: string;
  cursorClassName?: string;
}) => {
  const [scope, animate] = useAnimate();
  const isInView = useInView(scope, { once: true });

  useEffect(() => {
    if (isInView) {
      animate(
        "span.char",
        { opacity: 1 },
        { duration: 0.12, delay: (i) => i * 0.045, ease: "easeIn" }
      );
    }
  }, [isInView]);

  const textClasses =
    "text-5xl md:text-6xl lg:text-7xl font-extrabold tracking-[-0.03em] leading-[1.1]";

  // Build the full string to measure natural line breaks
  const fullText = words.map((w) => w.text).join(" ");

  return (
    // Wrapper: contains both ghost and animated layer
    // Ghost sits in normal flow to reserve height
    // Animated layer is absolute on top — but clipped to wrapper bounds
    <div className={cn("relative my-6", className)}>

      {/* GHOST — invisible, full text in normal flow = reserves exact height */}
      <div
        className={cn(textClasses, "invisible select-none pointer-events-none")}
        aria-hidden="true"
      >
        {words.map((word, i) => (
          <span
            key={i}
            className={cn(
              "mr-[0.3em] inline-block",
              word.className ?? "text-[#17181A]"
            )}
          >
            {word.text}
          </span>
        ))}
      </div>

      {/* ANIMATED LAYER — absolute, sits exactly on top of ghost */}
      {/* overflow-hidden on wrapper ensures it never bleeds outside */}
      <div
        ref={scope}
        className={cn(textClasses, "absolute top-0 left-0 w-full")}
      >
        {words.map((word, wIdx) => (
          <span key={wIdx} className="mr-[0.3em] inline-block">
            {word.text.split("").map((char, cIdx) => (
              <motion.span
                key={cIdx}
                className={cn(
                  "char inline-block",
                  word.className ?? "text-[#17181A]"
                )}
                style={{ opacity: 0 }}
              >
                {char}
              </motion.span>
            ))}
          </span>
        ))}

        {/* Blinking cursor */}
        <motion.span
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{
            duration: 0.8,
            repeat: Infinity,
            repeatType: "reverse",
          }}
          className={cn(
            "inline-block w-[3px] h-[0.8em] bg-[#3353E3] ml-1 align-middle rounded-sm",
            cursorClassName
          )}
        />
      </div>
    </div>
  );
};
