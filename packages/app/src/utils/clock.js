import {uiLocale} from './uiLocale';

// Zones that dropped daylight saving time, by their fixed offset in getTimezoneOffset's
// minutes. A TV whose zone data predates the change still moves its clock an hour each
// summer: Brazil stopped in 2019, but a 2018 Tizen set still runs São Paulo an hour fast
// from November to February.
const NO_DST_ZONES = {
	'America/Sao_Paulo': 180, 'Brazil/East': 180, 'America/Araguaina': 180, 'America/Bahia': 180,
	'America/Belem': 180, 'America/Fortaleza': 180, 'America/Maceio': 180, 'America/Recife': 180,
	'America/Santarem': 180, 'America/Campo_Grande': 240, 'America/Cuiaba': 240, 'America/Manaus': 240,
	'America/Porto_Velho': 240, 'America/Boa_Vista': 240, 'America/Rio_Branco': 300, 'America/Noronha': 120,
	'America/Mexico_City': 360, 'America/Monterrey': 360, 'America/Merida': 360, 'America/Mazatlan': 420,
	'Europe/Istanbul': -180, 'Asia/Istanbul': -180
};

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
