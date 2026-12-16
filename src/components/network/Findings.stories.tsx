import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import data from "../../../public/data/network.json";
import { Findings } from "./Findings";

// Uses the real network.json (not demo data): the default dashboard view and an empty view.
const views = (data as { views: { id: string; chamber: string; promiseOnly: boolean; sameBill: boolean; bigBills: boolean; duplicate: boolean; companions: string }[] }).views;
const summaries = (data as unknown as { summaries: Record<string, Parameters<typeof Findings>[0]["s"]> }).summaries;
const both = views.find((v) => v.chamber === "Both" && !v.promiseOnly && v.sameBill && v.bigBills && v.duplicate && v.companions === "identical_very_similar")!;
const empty = views.find((v) => summaries[v.id].pairsTied === 0)!;

const meta = { title: "Network/Findings", component: Findings } satisfies Meta<typeof Findings>;
export default meta;
type Story = StoryObj<typeof meta>;

export const BothChambers: Story = { args: { s: summaries[both.id], draws: 1000, research: false } };
export const WithResearchMeasures: Story = { args: { s: summaries[both.id], draws: 1000, research: true } };
export const NoTies: Story = { args: { s: summaries[empty.id], draws: 1000, research: false } };
