/**
 * 世界時鐘。時間只在「會花時間的行動」中推進（advanceTime），開選單、看背包、存檔都不會。
 */
import type { CalendarDef, Season } from '../content/schema';
import { inHourRange } from '../core/util';

export const MIN_PER_HOUR = 60;
export const MIN_PER_DAY = 1440;

export interface DateInfo {
  year: number;
  month: number;
  monthName: string;
  day: number;
  weekday: number;
  weekdayName: string;
  hour: number;
  minute: number;
  season: Season;
  dayIndex: number;
  moonPhase: string;
  festival: string | null;
}

export function dayIndex(time: number): number {
  return Math.floor(time / MIN_PER_DAY);
}

export function hourOf(time: number): number {
  return Math.floor((time % MIN_PER_DAY) / MIN_PER_HOUR);
}

/** 含小數的時刻，例如 18.5 = 18:30。 */
export function hourFloat(time: number): number {
  return (time % MIN_PER_DAY) / MIN_PER_HOUR;
}

export function dateOf(time: number, cal: CalendarDef): DateInfo {
  const di = dayIndex(time);
  const daysPerYear = cal.daysPerMonth * 12;
  const year = cal.startYear + Math.floor(di / daysPerYear);
  const dayOfYear = di % daysPerYear;
  const monthIdx = Math.floor(dayOfYear / cal.daysPerMonth);
  const day = (dayOfYear % cal.daysPerMonth) + 1;
  const month = cal.months[monthIdx]!;
  const weekday = di % 7;
  const phaseIdx = Math.floor(((di % cal.moonCycleDays) / cal.moonCycleDays) * cal.moonPhases.length);
  const fest = cal.festivals.find((f) => f.month === monthIdx + 1 && f.day === day);
  return {
    year, month: monthIdx + 1, monthName: month.name, day, weekday, weekdayName: cal.weekdays[weekday]!,
    hour: hourOf(time), minute: time % MIN_PER_HOUR, season: month.season, dayIndex: di,
    moonPhase: cal.moonPhases[phaseIdx]!, festival: fest ? fest.name : null,
  };
}

export function seasonOf(time: number, cal: CalendarDef): Season {
  return dateOf(time, cal).season;
}

export function isDaylight(time: number, cal: CalendarDef): boolean {
  const s = seasonOf(time, cal);
  return inHourRange(hourFloat(time), cal.sunrise[s]!, cal.sunset[s]!);
}

export function partOfDay(hour: number): string {
  if (hour < 5) return '深夜';
  if (hour < 8) return '清晨';
  if (hour < 11) return '上午';
  if (hour < 13) return '中午';
  if (hour < 17) return '下午';
  if (hour < 19) return '傍晚';
  if (hour < 22) return '晚上';
  return '深夜';
}

export const pad2 = (n: number) => String(n).padStart(2, '0');

export function clockText(time: number): string {
  return `${pad2(hourOf(time))}:${pad2(time % MIN_PER_HOUR)}`;
}

export function dateText(time: number, cal: CalendarDef): string {
  const d = dateOf(time, cal);
  return `${cal.era}${d.year}年 ${d.monthName}${d.day}日（${d.weekdayName}）`;
}

export function durationText(minutes: number): string {
  if (minutes < 60) return `${minutes} 分鐘`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m ? `${h} 小時 ${m} 分` : `${h} 小時`;
}

/** 到下一個指定整點的分鐘數（若已過則算到隔天）。 */
export function minutesUntilHour(time: number, hour: number): number {
  const now = time % MIN_PER_DAY;
  let target = hour * MIN_PER_HOUR;
  if (target <= now) target += MIN_PER_DAY;
  return target - now;
}
