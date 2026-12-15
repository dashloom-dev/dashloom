'use client';

import { useSyncExternalStore } from 'react';

// D1 CURRENT_TIMESTAMP stores UTC without a zone. Parsing it as local time
// shifts the instant even if the caller subsequently formats it as UTC.
export function storedDate(value: string) {
  const unzoned = /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}(?:\.\d+)?$/.test(value);
  return new Date(unzoned ? value.replace(' ', 'T') + 'Z' : value);
}

function initialDate(value: string, includeTime: boolean) {
  const date = storedDate(value);
  if (!Number.isFinite(date.getTime())) return '—';
  const iso = date.toISOString();
  return includeTime ? iso.slice(0, 19).replace('T', ' ') + ' UTC' : iso.slice(0, 10);
}

const subscribe = () => () => {};
const browserDates = {
  dateTime: (value: string, locale?: string) => storedDate(value).toLocaleString(locale),
  dateOnly: (value: string, locale?: string) => storedDate(value).toLocaleDateString(locale),
};
const initialDates: typeof browserDates = {
  dateTime: (value) => initialDate(value, true),
  dateOnly: (value) => initialDate(value, false),
};

// React reuses the server snapshot even for a late-hydrating Suspense boundary.
// Only after that commit can the browser apply its own time zone and locale.
export function useLocalDates() {
  return useSyncExternalStore(
    subscribe,
    () => browserDates,
    () => initialDates,
  );
}
