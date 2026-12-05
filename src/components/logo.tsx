import { cn } from "@/lib/cn";

export function Logo({ className, withText = true }: { className?: string; withText?: boolean }) {
  return (
    <span className={cn("inline-flex items-center gap-2", className)}>
      <svg viewBox="0 0 32 32" className="size-8" aria-hidden>
        <rect width="32" height="32" rx="9" fill="#05966d" />
        <path d="M21.5 11.2c-1.1-1.3-3-2-5.2-2-3 0-5.1 1.5-5.1 3.7 0 4.9 10.3 2.6 10.3 6.8 0 1.6-1.8 2.9-4.7 2.9-2.4 0-4.4-.9-5.5-2.4" fill="none" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" />
        <circle cx="23.2" cy="8.6" r="2" fill="#6ee7bb" />
      </svg>
      {withText && (
        <span className="text-lg font-extrabold tracking-tight text-ink">
          Saveon<span className="ml-1 text-sm font-semibold text-muted">세이브온</span>
        </span>
      )}
    </span>
  );
}
