"use client"

// A link drawn as a HeroUI button: the outlined pill used by the nav and the calls to action.

import { buttonVariants } from "@heroui/react"
import Link from "next/link"
import type { ReactNode } from "react"

export function PillLink({
  href,
  variant = "outline",
  size = "md",
  dot = false,
  icon,
  className = "",
  children,
  ...rest
}: {
  readonly href: string
  readonly variant?: "primary" | "outline" | "ghost"
  readonly size?: "sm" | "md" | "lg"
  readonly dot?: boolean
  /** Drawn before the label. */
  readonly icon?: ReactNode
  readonly className?: string
  readonly children: ReactNode
  readonly "aria-label"?: string
}) {
  const external = href.startsWith("https:")
  return (
    <Link
      href={href}
      target={external ? "_blank" : undefined}
      rel={external ? "noreferrer" : undefined}
      data-rounded=""
      data-variant={variant}
      className={`${buttonVariants({ variant, size })} landing-pill ${className}`}
      {...rest}
    >
      {dot ? <span className="landing-pill-dot" aria-hidden="true" /> : null}
      {icon}
      <span className="landing-pill-label">{children}</span>
      {dot ? (
        <span className="landing-pill-plus" aria-hidden="true">
          +
        </span>
      ) : null}
    </Link>
  )
}
