import { useLocale } from "../i18n/index.ts";
import type { ButtonHTMLAttributes, HTMLAttributes } from "react";
export function Card({
  className = "",
  ...props
}: HTMLAttributes<HTMLElement>) {
  useLocale();
  return <section className={`card ${className}`} {...props} />;
}
export function Button({
  variant = "primary",
  className = "",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "dark" | "outline";
}) {
  useLocale();
  const tones = {
    primary: "bg-mango-deep text-primary-foreground hover:bg-indicator-amber-700",
    dark: "bg-inverse text-inverse-accent",
    outline: "border-2 border-control-border bg-control text-ink",
  };
  return (
    <button
      className={`button min-h-12 px-6 py-3 font-heading text-lg font-bold disabled:opacity-50 ${tones[variant]} ${className}`}
      {...props}
    />
  );
}
export function Chip({
  selected,
  className = "",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { selected?: boolean }) {
  useLocale();
  return (
    <button
      aria-pressed={selected}
      className={`min-h-11 rounded-full border-2 px-4 font-semibold ${selected ? "border-inverse bg-inverse text-cream" : "border-control-border bg-control text-ink"} ${className}`}
      {...props}
    />
  );
}
export function ProgressBar({
  value,
  max,
  color = "var(--color-mango)",
  label,
}: {
  value: number;
  max: number;
  color?: string;
  label: string;
}) {
  useLocale();
  const percent = max > 0 ? Math.max(0, Math.min(100, (value / max) * 100)) : 0;
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={Math.min(max, value)}
      className="h-2 overflow-hidden rounded-full bg-ledge"
    >
      <div
        className="h-full rounded-full transition-all"
        style={{ width: `${percent}%`, background: color }}
      />
    </div>
  );
}
