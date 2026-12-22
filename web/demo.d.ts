// Types for demo.js, which the page loads as plain JS.
export const SAMPLE: { id: string; section: string; text: string; date: string; url: string; likes: number; retweets: number; media: string[] }[];
export function demoServer(now?: () => number): (url: string, options?: { method?: string; body?: string }) => Promise<Response>;
