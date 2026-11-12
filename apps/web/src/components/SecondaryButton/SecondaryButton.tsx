import type { ButtonHTMLAttributes } from "react";
import styles from "./SecondaryButton.module.css";

export function SecondaryButton({
  className,
  type = "button",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type={type}
      className={className ? `${styles.button} ${className}` : styles.button}
      {...props}
    />
  );
}
