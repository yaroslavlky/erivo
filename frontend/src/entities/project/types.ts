import type { components } from "@/shared/api/schema";

export type Project = components["schemas"]["ProjectOut"];
export type ProjectWithKeys = components["schemas"]["ProjectWithKeysOut"];
export type ProjectKey = components["schemas"]["KeyOut"];
export type KeyInput = components["schemas"]["KeyInput"];
export type ProjectUpdate = components["schemas"]["ProjectUpdate"];
export type ProjectCreate = components["schemas"]["ProjectCreate"];
export type Ownership = components["schemas"]["OwnershipOut"];
export type OwnershipInput = components["schemas"]["OwnershipIn"];
export type DebugFile = components["schemas"]["DebugFileOut"];

export const ownershipMatchers = ["transaction", "path", "culprit", "title", "tag"] as const;
export type OwnershipMatcher = (typeof ownershipMatchers)[number];
