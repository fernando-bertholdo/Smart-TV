import {arrivalsSince, isArrival, markArrivalOpened, resetArrivalsForTests, withArrivals} from './homeArrivals';

const DAY = 24 * 60 * 60 * 1000;
const T0 = Date.parse('2026-12-10T12:00:00Z');

describe('homeArrivals', () => {
	beforeEach(() => {
		window.localStorage.clear();
		resetArrivalsForTests();
	});

	test('the first visit has no date, the next one gets the previous visit', () => {
		expect(arrivalsSince('u1', T0)).toBe(null);
		// Same app session: the answer stays put.
		expect(arrivalsSince('u1', T0 + DAY)).toBe(null);
		resetArrivalsForTests();
		expect(arrivalsSince('u1', T0 + DAY)).toBe(T0);
		resetArrivalsForTests();
		expect(arrivalsSince('u1', T0 + 2 * DAY)).toBe(T0 + DAY);
		expect(arrivalsSince('u2', T0)).toBe(null);
	});

	test('only titles that reached the library after the last visit count', () => {
		const since = T0;
		const item = (status, added) => ({Id: 'x', mediaInfo: {status, mediaAddedAt: added}});
		expect(isArrival(item(5, '2026-12-11T00:00:00Z'), since)).toBe(true);
		expect(isArrival(item(4, '2026-12-11T00:00:00Z'), since)).toBe(true);
		expect(isArrival(item(5, '2026-12-01T00:00:00Z'), since)).toBe(false);
		expect(isArrival(item(2, '2026-12-11T00:00:00Z'), since)).toBe(false);
		expect(isArrival(item(5, undefined), since)).toBe(false);
		expect(isArrival(item(5, '2026-12-11T00:00:00Z'), null)).toBe(false);
	});

	test('opening a title clears its badge', () => {
		const item = {Id: 'seerr-movie-1', mediaInfo: {status: 5, mediaAddedAt: '2026-12-11T00:00:00Z'}};
		expect(isArrival(item, T0)).toBe(true);
		markArrivalOpened(item.Id);
		expect(isArrival(item, T0)).toBe(false);
	});

	test('only the watchlist row is touched, and only when something is new', () => {
		const fresh = {Id: 'a', mediaInfo: {status: 5, mediaAddedAt: '2026-12-11T00:00:00Z'}};
		const old = {Id: 'b', mediaInfo: {status: 5, mediaAddedAt: '2026-12-01T00:00:00Z'}};
		const rows = [{id: 'resume', items: [fresh]}, {id: 'seerr_watchlist', items: [fresh, old]}];
		const out = withArrivals(rows, T0);
		expect(out[0]).toBe(rows[0]);
		expect(out[1].items.map((i) => !!i._arrived)).toEqual([true, false]);
		const quiet = [{id: 'seerr_watchlist', items: [old]}];
		expect(withArrivals(quiet, T0)).toBe(quiet);
		expect(withArrivals(rows, null)).toBe(rows);
	});
});
