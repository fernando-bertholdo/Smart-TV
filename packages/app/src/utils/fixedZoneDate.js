// Some TVs carry timezone data from before their country dropped daylight saving time.
// Brazil stopped in 2019, yet a 2017 or 2018 Tizen set still moves São Paulo an hour
// forward from November to February, so every local time the app shows (the clock, the
// end time of a film, the hour of a recording, which day "today" is) runs an hour fast.
// The instant itself is right: only the local reading is wrong. When the set's zone is
// known to keep one offset all year and the set disagrees by exactly one hour, the local
// side of Date is answered from that fixed offset instead.

// Zones that dropped daylight saving time, by their fixed offset in getTimezoneOffset's
// minutes. A TV whose zone data predates the change still moves its clock an hour each
// summer: Brazil stopped in 2019, but a 2018 Tizen set still runs São Paulo an hour fast
// from November to February.
export const NO_DST_ZONES = {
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

// The fixed offset (getTimezoneOffset minutes) to use, or null when the set is right.
// Looks at a few instants across the year so a set that is wrong only in summer is
// caught in winter too.
export const staleZoneOffset = (NativeDate = Date, zone = deviceZone()) => {
	const fixed = NO_DST_ZONES[zone];
	if (fixed === undefined) return null;
	const year = new NativeDate().getUTCFullYear();
	const probes = [NativeDate.now(), NativeDate.UTC(year, 0, 15), NativeDate.UTC(year, 6, 15), NativeDate.UTC(year, 11, 15)];
	for (const t of probes) {
		const diff = new NativeDate(t).getTimezoneOffset() - fixed;
		if (Math.abs(diff) === 60) return fixed;
	}
	return null;
};

const pad = (n, w = 2) => String(n).padStart(w, '0');
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const utcSupported = (NativeDate) => {
	try {
		new NativeDate(0).toLocaleString('en-US', {timeZone: 'UTC'});
		return true;
	} catch (e) {
		return false;
	}
};

// Returns a Date constructor whose local readings use `fixedMinutes`. Instances are real
// native Dates (same prototype), so instanceof, JSON and the server-facing ISO strings
// are untouched. `proto` is patched in place; pass a copy in tests.
export const makeFixedZoneDate = (NativeDate, fixedMinutes) => {
	const offMs = fixedMinutes * 60000;
	const proto = NativeDate.prototype;
	const native = {};
	[
		'getFullYear', 'getMonth', 'getDate', 'getDay', 'getHours', 'getMinutes', 'getSeconds', 'getMilliseconds',
		'setFullYear', 'setMonth', 'setDate', 'setHours', 'setMinutes', 'setSeconds', 'setMilliseconds',
		'getTimezoneOffset', 'toString', 'toDateString', 'toTimeString',
		'toLocaleString', 'toLocaleDateString', 'toLocaleTimeString'
	].forEach((k) => { native[k] = proto[k]; });

	// A native Date whose UTC fields read as this zone's wall clock.
	const wall = (d) => new NativeDate(d.getTime() - offMs);

	const getters = {
		getFullYear: 'getUTCFullYear', getMonth: 'getUTCMonth', getDate: 'getUTCDate', getDay: 'getUTCDay',
		getHours: 'getUTCHours', getMinutes: 'getUTCMinutes', getSeconds: 'getUTCSeconds', getMilliseconds: 'getUTCMilliseconds'
	};
	Object.keys(getters).forEach((k) => {
		const utc = proto[getters[k]];
		proto[k] = function () {
			return utc.call(wall(this));
		};
	});

	const setters = {
		setFullYear: 'setUTCFullYear', setMonth: 'setUTCMonth', setDate: 'setUTCDate', setHours: 'setUTCHours',
		setMinutes: 'setUTCMinutes', setSeconds: 'setUTCSeconds', setMilliseconds: 'setUTCMilliseconds'
	};
	Object.keys(setters).forEach((k) => {
		const utc = proto[setters[k]];
		proto[k] = function (...args) {
			if (isNaN(this.getTime())) return native[k].apply(this, args);
			const w = wall(this);
			const r = utc.apply(w, args);
			return this.setTime(isNaN(r) ? r : r + offMs);
		};
	});

	proto.getTimezoneOffset = function () {
		return isNaN(this.getTime()) ? NaN : fixedMinutes;
	};

	const sign = fixedMinutes > 0 ? '-' : '+';
	const gmt = `GMT${sign}${pad(Math.floor(Math.abs(fixedMinutes) / 60))}${pad(Math.abs(fixedMinutes) % 60)}`;
	proto.toDateString = function () {
		if (isNaN(this.getTime())) return 'Invalid Date';
		const w = wall(this);
		return `${DAYS[w.getUTCDay()]} ${MONTHS[w.getUTCMonth()]} ${pad(w.getUTCDate())} ${w.getUTCFullYear()}`;
	};
	proto.toTimeString = function () {
		if (isNaN(this.getTime())) return 'Invalid Date';
		const w = wall(this);
		return `${pad(w.getUTCHours())}:${pad(w.getUTCMinutes())}:${pad(w.getUTCSeconds())} ${gmt}`;
	};
	proto.toString = function () {
		if (isNaN(this.getTime())) return 'Invalid Date';
		return `${this.toDateString()} ${this.toTimeString()}`;
	};

	if (utcSupported(NativeDate)) {
		['toLocaleString', 'toLocaleDateString', 'toLocaleTimeString'].forEach((k) => {
			proto[k] = function (locales, options) {
				if (isNaN(this.getTime()) || (options && options.timeZone)) return native[k].call(this, locales, options);
				return native[k].call(wall(this), locales, Object.assign({}, options, {timeZone: 'UTC'}));
			};
		});
	}

	// new Date(y, m, ...) reads its fields as local wall clock: build it from UTC and shift.
	// Every other form (now, a timestamp, a string, a Date) is handed to the native one.
	function FixedZoneDate (...args) {
		if (!(this instanceof FixedZoneDate)) return new NativeDate().toString();
		if (args.length >= 2) {
			const t = NativeDate.UTC(...args);
			return new NativeDate(isNaN(t) ? NaN : t + offMs);
		}
		return new NativeDate(...args);
	}
	FixedZoneDate.prototype = proto;
	FixedZoneDate.now = NativeDate.now;
	FixedZoneDate.UTC = NativeDate.UTC;
	FixedZoneDate.parse = NativeDate.parse;
	FixedZoneDate.fixedZoneMinutes = fixedMinutes;
	FixedZoneDate.nativeDate = NativeDate;
	return FixedZoneDate;
};

// Swaps the global Date when the set's zone data is stale. Safe to call more than once.
export const installFixedZoneDate = (root = (typeof window !== 'undefined' ? window : globalThis)) => {
	if (!root || !root.Date || root.Date.fixedZoneMinutes !== undefined) return false;
	const fixed = staleZoneOffset(root.Date);
	if (fixed === null) return false;
	root.Date = makeFixedZoneDate(root.Date, fixed);
	return true;
};
