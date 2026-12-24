import { useEffect, useRef, useState, type ImgHTMLAttributes } from "react";
import { cn } from "@/lib/utils";
import { PesewaLoader } from "./pesewa-loader";

type LazyImageProps = ImgHTMLAttributes<HTMLImageElement> & {
  /** Classes for the wrapper that holds the placeholder. Defaults to filling the parent. */
  wrapperClassName?: string;
};

/**
 * <img loading="lazy"> with the Every Pesewa mark pulsing behind it until the
 * image has loaded, then a fade-in. Handles images that finish loading before
 * React hydrates, and failed images (placeholder is removed, no broken icon).
 */
export function LazyImage({ className, wrapperClassName, alt, onLoad, onError, ...rest }: LazyImageProps) {
  const ref = useRef<HTMLImageElement>(null);
  const [state, setState] = useState<"loading" | "loaded" | "error">("loading");

  useEffect(() => {
    const img = ref.current;
    if (img?.complete && img.naturalWidth > 0) setState("loaded");
  }, [rest.src]);

  return (
    <div className={cn("relative h-full w-full", wrapperClassName)}>
      {state === "loading" && (
        <div className="absolute inset-0 grid place-items-center" aria-hidden="true">
          <PesewaLoader variant="pulse" size={44} label="" />
        </div>
      )}
      <img
        ref={ref}
        alt={alt}
        loading="lazy"
        decoding="async"
        {...rest}
        onLoad={(e) => {
          setState("loaded");
          onLoad?.(e);
        }}
        onError={(e) => {
          setState("error");
          onError?.(e);
        }}
        className={cn(
          "transition-opacity duration-500",
          state === "loaded" ? "opacity-100" : "opacity-0",
          className,
        )}
      />
    </div>
  );
}
