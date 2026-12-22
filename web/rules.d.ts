// Types for rules.js, which the page loads as plain JS.
export const BIG: number;
export const MUTE: number;
export function needsConfirm(n: number, mutedUntil: number, now?: number): boolean;
export function needsWord(n: number): boolean;
export function canRemove(n: number, typed: string): boolean;
export function verb(sections: string[], n: number): string;
export function stepAt(cues: number[], t: number): number;
export function timeline(cues: number[], steps: number, t: number, total: number): { width: number; full: number }[];
export function timeLeft(t: number, total: number): string;
