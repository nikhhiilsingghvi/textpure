import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import type { ButtonHTMLAttributes } from "react";
import { cn } from "@/lib/utils";

const styles = cva(
  "inline-flex cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-md font-medium transition duration-200 active:scale-[0.97] disabled:pointer-events-none disabled:opacity-45",
  {
    variants: {
      variant: {
        primary: "bg-violet text-white shadow-[0_8px_30px_-10px_rgb(116_66_245/0.8)] hover:bg-[#6432e8] hover:-translate-y-px",
        light: "bg-paper text-ink hover:bg-white",
        outline: "border border-current/25 hover:border-current/60",
        ghost: "hover:bg-current/8",
        danger: "border border-red-400/50 text-red-600 hover:bg-red-500/10",
      },
      size: { sm: "h-9 px-3.5 text-sm", md: "h-11 px-5 text-sm", lg: "h-13 px-7 text-base" },
    },
    defaultVariants: { variant: "primary", size: "md" },
  },
);

type Props = ButtonHTMLAttributes<HTMLButtonElement> & VariantProps<typeof styles> & { asChild?: boolean };

export function Button({ className, variant, size, asChild, type, ...props }: Props) {
  const Component = asChild ? Slot : "button";
  return <Component className={cn(styles({ variant, size }), className)} type={asChild ? undefined : (type ?? "button")} {...props} />;
}
