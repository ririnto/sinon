import type { Meta, StoryObj } from "@storybook/react-vite";
import { createElement } from "react";

const Button = () => createElement("button", null, "Continue");

const meta = {
  component: Button,
  title: "Fixture/Button"
} satisfies Meta<typeof Button>;

export default meta;

/**
 * Render a button using the React renderer.
 */
export const Primary = {} satisfies StoryObj<typeof meta>;
