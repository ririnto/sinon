import type { Meta, StoryObj } from "@storybook/html-vite";

const meta = {
  render() {
    const element = document.createElement("button");
    element.textContent = "Continue";
    return element;
  },
  title: "Fixture/Button"
} satisfies Meta;

export default meta;

/**
 * Render a button using the HTML renderer.
 */
export const Primary = {} satisfies StoryObj;
