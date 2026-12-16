import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { Legend } from "./Legend";

const meta = { title: "Network/Legend", component: Legend } satisfies Meta<typeof Legend>;
export default meta;
type Story = StoryObj<typeof meta>;

export const BothChambers: Story = { args: { bothChambers: true } };
export const OneChamber: Story = { args: { bothChambers: false } };
