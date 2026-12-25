jest.mock('../../services/jellyfinApi', () => ({
	getApiKey: () => 'tok',
	getServerUrl: () => 'http://192.168.15.106:8096',
	getServerType: () => 'jellyfin',
	getUserId: () => 'u1',
	api: {getItem: jest.fn()}
}));
jest.mock('../../services/seerrApi', () => ({
	getMovie: jest.fn(() => new Promise(() => {})),
	getTv: jest.fn(() => new Promise(() => {})),
	getImageUrl: (p) => p
}));

const {summaryOf, requestNotice} = require('./requestSummary');

const r = (id, etapa, titulo, tipo = 'movie', extra = {}) => ({pedido_id: id, tmdb: id, tipo, etapa, titulo, ...extra});

describe('request capsule summary', () => {
	test('a lone request shows its title and step', () => {
		expect(summaryOf([r('1', 'preparo', 'Paprika')])).toEqual({title: 'Paprika', line: 'Preparando'});
		expect(summaryOf([r('1', 'preparo', 'Paprika', 'movie', {passo: 'baixando', progresso: 0.42})]).line).toBe('Baixando na nuvem · 42%');
		expect(summaryOf([r('1', 'pronto', 'Paprika')])).toEqual({title: 'Paprika', line: 'Pronto para assistir'});
	});

	test('several count the open ones and name the one moving', () => {
		const s = summaryOf([r('1', 'preparo', 'Paprika'), r('2', 'fila', 'Ruptura', 'show'), r('3', 'pronto', 'Chihiro')]);
		expect(s).toEqual({title: '2 a caminho · 1 pronto', line: 'Paprika preparando'});
	});

	test('only finished ones read as prontos', () => {
		expect(summaryOf([r('1', 'pronto', 'A'), r('2', 'pronto', 'B'), r('3', 'pronto', 'C')])).toEqual({title: '3 prontos', line: 'A, B +1'});
	});

	test('series with episode counts show them', () => {
		expect(summaryOf([r('1', 'preparo', 'Ruptura', 'show', {episodios: {prontos: 3, total: 9}})]).line).toBe('3 de 9 episódios');
	});
});

describe('grouped request notices', () => {
	test('one event keeps the single banner', () => {
		const n = requestNotice([{request: r('1', 'pronto', 'Chihiro'), previous: 'biblioteca'}]);
		expect(n.title).toBe('Chihiro');
		expect(n.body).toBe('Pronto para assistir');
	});

	test('a batch of new requests shares one banner', () => {
		const n = requestNotice([1, 2, 3, 4].map((i) => ({request: r(String(i), 'pedido', `T${i}`), previous: null})));
		expect(n.title).toBe('4 pedidos recebidos');
		expect(n.body).toBe('T1, T2 e mais 2');
	});

	test('films finishing together', () => {
		const n = requestNotice([{request: r('1', 'pronto', 'A'), previous: 'biblioteca'}, {request: r('2', 'pronto', 'B'), previous: 'biblioteca'}]);
		expect(n.title).toBe('2 filmes prontos');
	});

	test('the same request twice counts once', () => {
		const n = requestNotice([{request: r('1', 'busca', 'A'), previous: 'pedido'}, {request: r('1', 'preparo', 'A'), previous: 'busca'}]);
		expect(n.title).toBe('A');
	});

	test('mixed news is summed up', () => {
		const n = requestNotice([{request: r('1', 'pronto', 'A'), previous: 'biblioteca'}, {request: r('2', 'pedido', 'B'), previous: null}]);
		expect(n).toMatchObject({title: '2 pedidos', body: '1 pronto · 1 recebido'});
	});
});

describe('where the list hangs', () => {
	const {panelPlace} = require('./panelPlace');

	test('flush with the right edge of the pills, below them', () => {
		expect(panelPlace({bottom: 98, right: 1872, width: 446}, 1920)).toEqual({top: 112, right: 48, width: 680});
	});

	test('never narrower than the pills', () => {
		expect(panelPlace({bottom: 98, right: 1872, width: 760}, 1920).width).toBe(760);
	});

	test('keeps its default place when the pills cannot be measured', () => {
		expect(panelPlace(undefined, 1920)).toBeUndefined();
	});
});

describe('subtitles arriving with something ready', () => {
	test('the ready title speaks alone', () => {
		const n = requestNotice([{request: r('1', 'pronto', 'Ray Gunn'), previous: 'pronto', subtitleArrived: true}, {request: r('2', 'pronto', 'Duna'), previous: 'preparo'}]);
		expect(n).toMatchObject({title: 'Duna', body: 'Pronto para assistir'});
	});
});
