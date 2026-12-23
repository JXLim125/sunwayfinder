import Link from "../link";
import type { AnchorHTMLAttributes, ButtonHTMLAttributes, ReactNode } from "react";

/** quiet: tomato text without an outline, for Delete outside a dialog. plain: underlined text. */
export type ButtonVariant = "primary" | "secondary" | "danger" | "quiet" | "plain";
export type ButtonSize = "sm" | "md";

interface BaseButtonProps {
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** Disables interaction, marks busy, and prevents double-clicks. */
  pending?: boolean;
  /** Optional replacement text while pending. */
  pendingLabel?: string;
  className?: string;
  children: ReactNode;
}

export type ButtonAsButtonProps = BaseButtonProps &
  Omit<ButtonHTMLAttributes<HTMLButtonElement>, keyof BaseButtonProps> & {
    href?: undefined;
  };

export type ButtonAsLinkProps = BaseButtonProps &
  Omit<AnchorHTMLAttributes<HTMLAnchorElement>, keyof BaseButtonProps | "href"> & {
    /** When provided, renders a Next.js Link styled as a button. */
    href: string;
  };

export type ButtonProps = ButtonAsButtonProps | ButtonAsLinkProps;

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary: "main",
  secondary: "",
  danger: "danger",
  quiet: "quiet",
  plain: "plain",
};

export function Button(props: ButtonProps) {
  const {
    variant = "primary",
    size = "md",
    pending = false,
    pendingLabel,
    className = "",
    children,
  } = props;

  const baseClasses = ["btn", VARIANT_CLASSES[variant], size === "sm" ? "sm" : "", className]
    .filter(Boolean)
    .join(" ");

  const content = pending ? (
    <>
      <i className="spin" aria-hidden="true" />
      {pendingLabel ?? children}
    </>
  ) : (
    children
  );

  if (typeof props.href === "string") {
    const {
      href,
      variant: _v,
      size: _s,
      pending: _p,
      pendingLabel: _pl,
      className: _c,
      children: _ch,
      onClick,
      ...linkRest
    } = props;
    void _v;
    void _s;
    void _p;
    void _pl;
    void _c;
    void _ch;

    if (pending) {
      return (
        <span
          aria-disabled="true"
          aria-busy="true"
          className={baseClasses}
        >
          {content}
        </span>
      );
    }

    return (
      <Link href={href} className={baseClasses} onClick={onClick} {...linkRest}>
        {content}
      </Link>
    );
  }

  const {
    variant: _v,
    size: _s,
    pending: _p,
    pendingLabel: _pl,
    className: _c,
    children: _ch,
    disabled,
    type = "button",
    onClick,
    ...buttonRest
  } = props;
  void _v;
  void _s;
  void _p;
  void _pl;
  void _c;
  void _ch;

  const isDisabled = Boolean(disabled || pending);

  return (
    <button
      type={type}
      disabled={isDisabled}
      aria-busy={pending || undefined}
      className={baseClasses}
      onClick={
        onClick
          ? (event) => {
              if (pending || disabled) {
                event.preventDefault();
                return;
              }
              onClick(event);
            }
          : undefined
      }
      {...buttonRest}
    >
      {content}
    </button>
  );
}
