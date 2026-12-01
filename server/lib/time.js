import { config } from '../config/index.js';

const HOUR = 3600e3;
export const DAY = 24 * HOUR;

/** 서버 기준 시간대(기본 KST)의 YYYY-MM-DD */
export const dateKey = (ms = Date.now()) => new Date(ms + config.tzOffsetHours * HOUR).toISOString().slice(0, 10);

/** 서버 기준 시간대의 YYYY-MM-DD HH:mm */
export const dateTimeKey = (ms) => new Date(ms + config.tzOffsetHours * HOUR).toISOString().slice(0, 16).replace('T', ' ');

export const addDays = (ms, n) => ms + n * DAY;

/** 기한 날짜의 마지막 순간(해당 시간대 23:59:59.999)을 epoch ms로 반환한다. */
export function dueEndMs(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  return Date.UTC(y, m - 1, d, 23, 59, 59, 999) - config.tzOffsetHours * HOUR;
}
