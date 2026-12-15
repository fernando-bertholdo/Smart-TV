import {uiLocale} from './uiLocale';

import {NO_DST_ZONES} from './fixedZoneDate';

const deviceZone = () => {
	try {
		return Intl.DateTimeFormat().resolvedOptions().timeZone || null;
	} catch (e) {
		return null;
	}
};

// The milliseconds to take off a displayed time when the set applies a summer hour its
// zone no longer has. Only a one-hour difference counts, so a zone set by hand elsewhere
// is left alone.
export const staleDstShiftMs = (date = new Date(), zone = deviceZone()) => {
	const fixed = NO_DST_ZONES[zone];
	if (fixed === undefined) return 0;
	const diff = date.getTimezoneOffset() - fixed;
	return Math.abs(diff) === 60 ? diff * 60000 : 0;
};

// Some sets report the wrong wall clock even with their timezone set correctly, so
// every time the viewer reads goes through here and can be nudged back into line.
// Only displayed times use this. Anything the server sees keeps the real clock.
export const shiftedNow = (offsetHours) => {
	const now = Date.now();
	return new Date(now + ((offsetHours || 0) * 3600000) + staleDstShiftMs(new Date(now)));
};

// Short day label such as Mon, Jan 5, for headings that sit above a set of times.
export const formatDayLabel = (date) =>
	date.toLocaleDateString(uiLocale(), {weekday: 'short', month: 'short', day: 'numeric'});

export const formatClockTime = (date, clockDisplay) => {
	const hours = date.getHours();
	const minutes = String(date.getMinutes()).padStart(2, '0');
	if (clockDisplay === '12-hour') {
		return `${hours % 12 || 12}:${minutes} ${hours >= 12 ? 'PM' : 'AM'}`;
	}
	return `${String(hours).padStart(2, '0')}:${minutes}`;
};

// Weekday and time, such as Thu 8:00 PM, in the viewer's clock format.
export const formatShowingTime = (date, clockDisplay) =>
	`${date.toLocaleDateString(uiLocale(), {weekday: 'short'})} ${formatClockTime(date, clockDisplay)}`;
