"use client";
import { cn } from "@/lib/utils";
import React, { ReactNode } from "react";

interface AuroraBackgroundProps extends React.HTMLProps<HTMLDivElement> {
  children: ReactNode;
  showRadialGradient?: boolean;
}

export const AuroraBackground = ({
  className,
  children,
  showRadialGradient = true,
  ...props
}: AuroraBackgroundProps) => {
  return (
    <div
      className={cn(
        "relative flex flex-col h-full w-full bg-white",
        className
      )}
      {...props}
    >
      <div className="absolute inset-0 overflow-hidden pointer-events-none">
        <div
          className={cn(
            `
            [--aurora:repeating-linear-gradient(100deg,#3353E3_10%,#6366f1_15%,#a5b4fc_20%,#e0e7ff_25%,#3353E3_30%)]
            [background-image:var(--aurora)]
            [background-size:300%_200%]
            [background-position:50%_50%]
            blur-[80px] opacity-[0.4]
            after:content-[""] after:absolute after:inset-0
            after:[background-image:var(--aurora)]
            after:[background-size:200%_100%]
            after:animate-aurora after:opacity-60
            absolute inset-0
            animate-aurora
            `,
            showRadialGradient &&
              `[mask-image:radial-gradient(ellipse_at_50%_50%,black_60%,transparent_120%)]`
          )}
        />
      </div>
      {children}
    </div>
  );
};
