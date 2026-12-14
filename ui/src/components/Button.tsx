import clsx from "clsx";

const VARIANTS = {
  default: "bg-primary text-primary-foreground hover:bg-primary/90",
  outline: "border bg-background hover:bg-accent",
  ghost: "hover:bg-accent",
  // A variant of its own, not default + a className: two bg-* classes on one element, the stylesheet's order picks, and
  // the default's light fill won (a 删除 button light grey with white text, the person, 2026-12-14)
  danger: "bg-bad text-white hover:bg-bad/90",
};
const SIZES = { sm: "h-8 gap-1.5 px-3 text-[13px]", icon: "size-8" };

export function Button({
  variant = "default",
  size = "sm",
  className,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: keyof typeof VARIANTS; size?: keyof typeof SIZES }) {
  return (
    <button
      className={clsx("inline-flex shrink-0 items-center justify-center rounded-md font-medium disabled:opacity-50", VARIANTS[variant], SIZES[size], className)}
      {...props}
    />
  );
}
