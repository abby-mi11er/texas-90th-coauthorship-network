import { z } from "zod";

// Shape of public/data/network.json, written by scripts/06_export_dashboard_data.py.
// Every number on the dashboard comes from this file.

const num = z.number().nullable();

export const MemberSchema = z.object({
  code: z.string(),
  name: z.string(),
  chamber: z.enum(["House", "Senate"]),
  district: z.number().int(),
  party: z.enum(["Democrat", "Republican"]),
  new: z.boolean(),
  hometown: z.string(),
  voteShare: num,
  margin: num,
  seatSafety: z.string(),
  billsLead: z.number().int(),
  billsAny: z.number().int(),
  promiseBillsLead: z.number().int(),
  promiseBillsAny: z.number().int(),
  url: z.string().url(),
});

export const TieType = z.enum([
  "Joint authors",
  "Coauthors",
  "Duplicate bills",
  "Companion bills: Identical",
  "Companion bills: Very Similar",
  "Companion bills: Similar",
]);

export const TieSchema = z.object({
  a: z.string(),
  b: z.string(),
  type: TieType,
  scope: z.enum(["House", "Senate", "Both chambers"]),
  bill1: z.string(),
  bill2: z.string().nullable(),
  peopleOnBill: z.number().int().nullable(),
});

export const ViewSchema = z.object({
  id: z.string(),
  chamber: z.enum(["House", "Senate", "Both"]),
  promiseOnly: z.boolean(),
  sameBill: z.boolean(),
  bigBills: z.boolean(),
  duplicate: z.boolean(),
  companions: z.enum(["none", "identical", "identical_very_similar", "all"]),
});

export const MeasureSchema = z.object({
  code: z.string(),
  degree: z.number().int(),
  strength: num,
  betweenness: num,
  eigenvector: num,
  coreness: z.number().int(),
  group: z.number().int(),
  groupSize: z.number().int(),
  inLargestGroup: z.boolean(),
  community: z.number().int(),
  crossPartyPartners: z.number().int(),
});

export const SummarySchema = z.object({
  members: z.number().int(),
  membersWithTies: z.number().int(),
  pairsTied: z.number().int(),
  sharedFilings: num,
  density: num,
  transitivity: num,
  groups2Plus: z.number().int(),
  largestGroup: z.number().int(),
  partyAssortativity: num,
  shareCrossParty: num,
  expectedCrossIfRandom: num,
  louvainCommunities: z.number().int(),
  louvainModularity: num,
  partyModularity: num,
  nmiLouvainParty: num,
  cugP: num,
  qapR: num,
  qapP: num,
});

export const NetworkDataSchema = z.object({
  meta: z.object({
    title: z.string(),
    session: z.string(),
    asOf: z.string(),
    billsFiled: z.object({ House: z.number().int(), Senate: z.number().int() }),
    reportDate: z.string(),
    sources: z.array(z.object({ name: z.string(), url: z.string() })),
    doubleCheck: z.array(z.string()),
    excluded: z.array(z.object({ seat: z.string(), name: z.string(), why: z.string() })),
    bigBillThreshold: z.number().int(),
    permutationDraws: z.number().int(),
    promiseSource: z.string(),
    promiseCounts: z.object({ scored: z.number().int(), notScored: z.number().int(), matching: z.number().int(), movingAgainst: z.number().int() }),
  }),
  members: z.array(MemberSchema),
  ties: z.array(TieSchema),
  bills: z.record(
    z.string(),
    z.object({
      caption: z.string(),
      authors: z.string(),
      url: z.string().url(),
      authorCodes: z.array(z.string()),
      scored: z.boolean(),
      matchesPromise: z.boolean(),
      bestArea: z.string().nullable(),
      bestPct: z.number().nullable(),
      areas: z.record(z.string(), z.number()),
      promisesFor: z.array(z.string()),
      promisesAgainst: z.array(z.string()),
      movesAgainst: z.string().nullable(),
      trackerTag: z.string().nullable(),
      earlierVersions: z.string().nullable(),
    }),
  ),
  views: z.array(ViewSchema),
  measures: z.record(z.string(), z.array(MeasureSchema)),
  summaries: z.record(z.string(), SummarySchema),
  // one layout per view id: member code -> [x, y]
  layouts: z.record(z.string(), z.record(z.string(), z.tuple([z.number(), z.number()]))),
});

export type Member = z.infer<typeof MemberSchema>;
export type Tie = z.infer<typeof TieSchema>;
export type View = z.infer<typeof ViewSchema>;
export type Measure = z.infer<typeof MeasureSchema>;
export type Summary = z.infer<typeof SummarySchema>;
export type NetworkData = z.infer<typeof NetworkDataSchema>;
export type Bill = NetworkData["bills"][string];
