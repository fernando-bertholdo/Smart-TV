import {makeFixedZoneDate, staleZoneOffset} from './fixedZoneDate';

// A throwaway Date whose prototype can be patched without touching the real one.
const freshDate = () => {
	const proto = Object.create(Date.prototype);
	Object.getOwnPropertyNames(Date.prototype).forEach((k) => {
		if (k !== 'constructor') proto[k] = Date.prototype[k];
	});
	function D (...args) {
		const d = new Date(...args);
		Object.setPrototypeOf(d, proto);
		return d;
	}
	D.prototype = proto;
	D.now = Date.now; D.UTC = Date.UTC; D.parse = Date.parse;
	return D;
};

// 2026-12-15 03:21:35 UTC = 00:21:35 in São Paulo (−03, no summer time since 2019).
const T = Date.UTC(2026, 11, 15, 3, 21, 35);

describe('fixedZoneDate', () => {
	test('local readings use the fixed offset', () => {
		const D = makeFixedZoneDate(freshDate(), 180);
		const d = new D(T);
		expect(d.getHours()).toBe(0);
		expect(d.getMinutes()).toBe(21);
		expect(d.getDate()).toBe(15);
		expect(d.getDay()).toBe(2);
		expect(d.getTimezoneOffset()).toBe(180);
		expect(d.toISOString()).toBe('2026-12-15T03:21:35.000Z');
		expect(d.toString()).toBe('Tue Dec 15 2026 00:21:35 GMT-0300');
	});

	test('a day boundary falls on local midnight', () => {
		const D = makeFixedZoneDate(freshDate(), 180);
		const d = new D(Date.UTC(2026, 11, 15, 2, 30));
		expect(d.getDate()).toBe(14);
		expect(d.getHours()).toBe(23);
	});

	test('field constructor and setters work in local wall clock', () => {
		const D = makeFixedZoneDate(freshDate(), 180);
		const d = new D(2026, 11, 15, 20, 0);
		expect(d.toISOString()).toBe('2026-12-15T23:00:00.000Z');
		d.setHours(0, 0, 0, 0);
		expect(d.toISOString()).toBe('2026-12-15T03:00:00.000Z');
		d.setDate(d.getDate() + 1);
		expect(d.getDate()).toBe(16);
		expect(d.getHours()).toBe(0);
	});

	test('toLocaleTimeString shows the fixed zone', () => {
		const D = makeFixedZoneDate(freshDate(), 180);
		expect(new D(T).toLocaleTimeString('en-GB', {hour: '2-digit', minute: '2-digit'})).toBe('00:21');
	});

	test('an explicit timeZone option is left alone', () => {
		const D = makeFixedZoneDate(freshDate(), 180);
		expect(new D(T).toLocaleTimeString('en-GB', {hour: '2-digit', minute: '2-digit', timeZone: 'UTC'})).toBe('03:21');
	});

	test('invalid dates stay invalid', () => {
		const D = makeFixedZoneDate(freshDate(), 180);
		const d = new D('nope');
		expect(isNaN(d.getHours())).toBe(true);
		expect(d.toString()).toBe('Invalid Date');
	});

	test('staleZoneOffset only fires on a one-hour disagreement in a no-DST zone', () => {
		const stale = freshDate();
		stale.prototype.getTimezoneOffset = function () { return 120; };
		expect(staleZoneOffset(stale, 'America/Sao_Paulo')).toBe(180);
		const right = freshDate();
		right.prototype.getTimezoneOffset = function () { return 180; };
		expect(staleZoneOffset(right, 'America/Sao_Paulo')).toBe(null);
		expect(staleZoneOffset(stale, 'Europe/Berlin')).toBe(null);
		const handSet = freshDate();
		handSet.prototype.getTimezoneOffset = function () { return 0; };
		expect(staleZoneOffset(handSet, 'America/Sao_Paulo')).toBe(null);
	});
});
