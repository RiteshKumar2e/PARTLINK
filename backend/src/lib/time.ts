export const now = (): Date => new Date();
export const daysAgo = (d: number): Date => new Date(Date.now() - d * 86_400_000);
export const addDays = (date: Date, d: number): Date => new Date(date.getTime() + d * 86_400_000);
export const hoursBetween = (a: Date, b: Date): number => Math.abs(b.getTime() - a.getTime()) / 3_600_000;
