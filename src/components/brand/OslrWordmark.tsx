import raw from "@/assets/oslr-wordmark.svg?raw";
import { cn } from "@/lib/utils";

// The letters follow the surrounding text color so the wordmark reads on white and on black.
const svg = raw.replace(/fill="white"/g, 'fill="currentColor"').replace(/<svg /, '<svg aria-hidden="true" style="height:100%;width:auto;display:block" ');

/** The Oslr wordmark (the brand lettering, never the round app icon). */
export function OslrWordmark({ className }: { className?: string }) {
  return <span role="img" aria-label="Oslr" className={cn("inline-block h-7 text-foreground", className)} dangerouslySetInnerHTML={{ __html: svg }} />;
}
