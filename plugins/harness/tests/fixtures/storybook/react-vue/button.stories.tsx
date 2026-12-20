/* @jsxImportSource react */
import type { Meta, StoryObj } from "@storybook/react-vite";

interface ButtonProps {
  label: string;
  disabled?: boolean;
  variant?: "primary" | "secondary";
}

const Button = ({ label, disabled, variant }: ButtonProps) => (
  <button disabled={disabled} data-variant={variant}>
    {label}
  </button>
);

const meta = { component: Button, title: "Fixture/Button" } satisfies Meta<
  typeof Button
>;
export default meta;
export const Primary = { args: { label: "Continue" } } satisfies StoryObj<
  typeof meta
>;
