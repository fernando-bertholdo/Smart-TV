jest.mock('./jellyfinApi', () => ({
	getApiKey: () => 'token',
	getServerType: () => 'jellyfin',
	getServerUrl: () => 'http://192.0.2.1:8096'
}));
jest.mock('./requestProgress', () => ({COMPANION_PORT: 8097}));

import {resetVersionsLookups, watchVersions} from './versionsLookup';

const answers = (searchingTimes) => {
	let calls = 0;
	global.fetch = jest.fn(async () => {
		calls++;
		const body = calls <= searchingTimes ? {estado: 'buscando'} : {estado: 'pronto', perfis: []};
		return {ok: true, json: async () => body};
	});
	return () => calls;
};

describe('versionsLookup', () => {
	beforeEach(() => {
		jest.useFakeTimers();
		resetVersionsLookups();
	});
	afterEach(() => jest.useRealTimers());

	test('a second watcher joins the running lookup instead of starting another', async () => {
		const calls = answers(1);
		const a = [];
		const b = [];
		const stopA = watchVersions({tmdbId: 1, profile: 'samsung-q7'}, (x) => a.push(x.estado));
		await jest.advanceTimersByTimeAsync(10);
		const stopB = watchVersions({tmdbId: 1, profile: 'samsung-q7'}, (x) => b.push(x.estado));
		expect(b).toEqual(['buscando']);
		await jest.advanceTimersByTimeAsync(2100);
		expect(a).toEqual(['buscando', 'pronto']);
		expect(b).toEqual(['buscando', 'pronto']);
		expect(calls()).toBe(2);
		stopA();
		stopB();
		const c = [];
		watchVersions({tmdbId: 1, profile: 'samsung-q7'}, (x) => c.push(x.estado));
		// A finished answer is handed over at once, without asking again.
		expect(c).toEqual(['pronto']);
		expect(calls()).toBe(2);
	});

	test('nobody watching stops the asking', async () => {
		const calls = answers(100);
		const stop = watchVersions({tmdbId: 2, profile: 'samsung-q7'}, () => {});
		await jest.advanceTimersByTimeAsync(10);
		stop();
		const before = calls();
		await jest.advanceTimersByTimeAsync(10000);
		expect(calls()).toBe(before);
	});
});
