jest.mock('./jellyfinApi', () => ({
	getApiKey: () => 'tok',
	getServerUrl: () => 'http://192.168.15.106:8096',
	getServerType: () => 'jellyfin',
	getUserId: () => 'u1',
	api: {getItem: jest.fn()}
}));
jest.mock('./seerrApi', () => ({
	getMovie: jest.fn(),
	getTv: jest.fn(),
	getImageUrl: (p, size) => `https://img/${size}${p}`,
	onRequestSent: (fn) => {
		global.mockSent = fn;
	}
}));

const rp = require('./requestProgress');

const answer = (pedidos) => {
	global.fetch = jest.fn(() => Promise.resolve({ok: true, status: 200, json: () => Promise.resolve({pedidos})}));
};
const req = (etapa, extra = {}) => ({pedido_id: '88', tipo: 'movie', tmdb: '687163', titulo: '', etapa, horarios: {pronto: new Date().toISOString()}, ...extra});

describe('request progress', () => {
	beforeEach(() => {
		// The test setup resets mock implementations between tests.
		require('./seerrApi').getMovie.mockImplementation(() => Promise.resolve({title: 'Devoradores de Estrelas', posterPath: '/p.jpg', mediaInfo: {jellyfinMediaId: 'abc'}}));
		require('./jellyfinApi').api.getItem.mockImplementation(() => Promise.resolve({UserData: {Played: false, PlaybackPositionTicks: 0}}));
		jest.useFakeTimers();
		rp.reset();
	});
	afterEach(() => {
		rp.reset();
		jest.useRealTimers();
	});

	test('asks the companion next to the Jellyfin server with the viewer token', async () => {
		answer([]);
		await rp.refresh();
		expect(global.fetch).toHaveBeenCalledWith('http://192.168.15.106:8097/v1/pedidos', {headers: {Authorization: 'MediaBrowser Token="tok"'}});
	});

	test('the first answer is a baseline, later step changes are events', async () => {
		const events = [];
		const off = rp.onRequestEvent((e) => events.push(e));
		answer([req('busca')]);
		await rp.refresh();
		expect(events).toHaveLength(0);
		answer([req('pronto')]);
		await rp.refresh();
		expect(events).toHaveLength(1);
		expect(events[0].previous).toBe('fila');
		off();
	});

	test('a playable film waits for its subtitle, then gives one notice', async () => {
		const film = (extra) => ({pedido_id: '95', tmdb: '969681', tipo: 'movie', etapa: 'pronto', fase: 'pronto', etapa_legenda: true, ...extra});
		const events = [];
		const off = rp.onRequestEvent((e) => events.push(e));
		answer([film({etapa: 'preparo', fase: 'preparo'})]);
		await rp.refresh();
		answer([film({legenda: 'buscando', legenda_ptbr: false, horarios: {pronto: '2026-12-25T15:59:00-03:00'}})]);
		await rp.refresh();
		const waiting = rp.getRequests()[0];
		expect(waiting.etapa).toBe('legenda');
		expect(rp.isOpen(waiting)).toBe(true);
		expect(rp.isSpinning(waiting)).toBe(true);
		expect(rp.lineOf(waiting)).toBe('Buscando a legenda');
		expect(events).toHaveLength(0);
		answer([film({legenda: 'pronta', legenda_ptbr: true, horarios: {pronto: '2026-12-25T15:59:00-03:00', completo: '2026-12-25T16:05:00-03:00'}})]);
		await rp.refresh();
		expect(events).toHaveLength(1);
		expect(events[0].request.etapa).toBe('pronto');
		expect(events[0].subtitleArrived).toBeFalsy();
		off();
	});

	test('a request just sent is asked for at once, then in short steps until listed', async () => {
		answer([]);
		await rp.refresh();
		await jest.advanceTimersByTimeAsync(60000);
		expect(global.fetch).toHaveBeenCalledTimes(1);
		global.mockSent();
		await jest.advanceTimersByTimeAsync(10);
		expect(global.fetch).toHaveBeenCalledTimes(2);
		answer([req('fila')]);
		await jest.advanceTimersByTimeAsync(3000);
		expect(global.fetch).toHaveBeenCalledTimes(1);
		await jest.advanceTimersByTimeAsync(15000);
		expect(global.fetch).toHaveBeenCalledTimes(1);
	});

	test('a server without the companion is not asked again', async () => {
		global.fetch = jest.fn(() => Promise.resolve({ok: false, status: 404}));
		await rp.refresh();
		rp.ensureStarted();
		expect(global.fetch).toHaveBeenCalledTimes(1);
	});

	test('steps, fill and the Seerr title in the viewer language', async () => {
		const ago = (h) => new Date(Date.now() - h * 3600 * 1000).toISOString();
		const r = rp.normalize(req('busca', {fase: 'preparo', passo: 'baixando', progresso: 0.5}));
		expect(r.etapa).toBe('preparo');
		expect(rp.fractionOf(r)).toBeCloseTo(0.75);
		expect(rp.lineOf(r)).toBe('Baixando na nuvem · 50%');
		// an old server's "busca" was only the queue: no search claimed, no guessed fill
		const old = rp.normalize(req('busca', {progresso: 50, horarios: {pedido: ago(0.1), busca: ago(0.08)}}));
		expect(old.etapa).toBe('fila');
		expect(rp.isMeasured(old)).toBe(false);
		expect(rp.fractionOf(old)).toBe(0);
		expect(rp.lineOf(old)).toBe('Na fila · há 4 min');
		expect(rp.lineOf({...old, lento: true})).toBe('Na fila há 4 min');
		rp.artFor(r);
		for (let i = 0; i < 10; i++) await Promise.resolve(); // eslint-disable-line no-await-in-loop
		expect(rp.titleOf(r)).toBe('Devoradores de Estrelas');
		expect(rp.selectionFor(req('pronto'))).toEqual({mediaId: 687163, mediaType: 'movie', libraryId: 'abc'});
	});

	const settle = async () => {
		for (let i = 0; i < 12; i++) await Promise.resolve(); // eslint-disable-line no-await-in-loop
	};
	const hoursAgo = (h) => new Date(Date.now() - h * 3600 * 1000).toISOString();

	test('a finished request leaves the capsule after an hour and the row after a day', async () => {
		const old = req('pronto', {horarios: {pronto: hoursAgo(2)}});
		rp.artFor(old);
		await settle();
		expect(rp.visibleRequests([old], 'capsule')).toHaveLength(0);
		expect(rp.visibleRequests([old], 'row')).toHaveLength(1);
		const older = req('pronto', {horarios: {pronto: hoursAgo(25)}});
		expect(rp.visibleRequests([older], 'row')).toHaveLength(0);
		expect(rp.visibleRequests([req('fila')], 'capsule')).toHaveLength(1);
	});

	test('a finished request leaves both once the viewer starts watching it', async () => {
		const r = req('pronto');
		rp.artFor(r);
		await settle();
		answer([r]);
		await rp.refresh();
		await settle();
		expect(rp.visibleRequests(undefined, 'capsule')).toHaveLength(1);
		require('./jellyfinApi').api.getItem.mockImplementation(() => Promise.resolve({UserData: {PlaybackPositionTicks: 1200000000}}));
		await rp.refresh();
		await settle();
		expect(require('./jellyfinApi').api.getItem).toHaveBeenCalledWith('abc');
		expect(rp.visibleRequests(undefined, 'capsule')).toHaveLength(0);
		expect(rp.visibleRequests(undefined, 'row')).toHaveLength(0);
	});

	test('opening the title clears a finished request, and it stays cleared', async () => {
		window.localStorage.clear();
		const r = req('pronto');
		answer([r]);
		await rp.refresh();
		await settle();
		expect(rp.visibleRequests(undefined, 'row')).toHaveLength(1);
		rp.dismissTitle({tmdb: 999});
		expect(rp.visibleRequests(undefined, 'row')).toHaveLength(1);
		rp.dismissTitle({libraryId: 'abc'});
		expect(rp.visibleRequests(undefined, 'row')).toHaveLength(0);
		expect(JSON.parse(window.localStorage.getItem('moonfin_local_requests_seen:u1'))).toEqual(['88']);
	});

	test('opening a title does not clear a request still on its way', async () => {
		window.localStorage.clear();
		answer([req('preparo')]);
		await rp.refresh();
		rp.dismissTitle({tmdb: '687163'});
		expect(rp.visibleRequests(undefined, 'capsule')).toHaveLength(1);
	});
});
