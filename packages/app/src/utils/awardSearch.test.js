import {awardCollectionIndex, queryAsksForAward} from './awardSearch';

const names = [
	'Oscar · Melhor Animação',
	'Oscar · Melhor Ator Coadjuvante',
	'Oscar · Melhor Ator',
	'Oscar · Melhor Filme',
	'Oscar · Melhor Filme Internacional',
	'Oscar · Melhor Direção',
	'Oscar · Vencedores (qualquer categoria)',
	'Coleção Toy Story'
];
const pick = (q) => {
	const i = awardCollectionIndex(q, names);
	return i === null ? null : names[i];
};

describe('awardSearch', () => {
	test('an award query with no category opens Best Picture', () => {
		expect(pick('oscar melhor')).toBe('Oscar · Melhor Filme');
		expect(pick('oscar')).toBe('Oscar · Melhor Filme');
		expect(pick('oscar melhor filme')).toBe('Oscar · Melhor Filme');
	});
	test('a category picks its collection', () => {
		expect(pick('oscar direção')).toBe('Oscar · Melhor Direção');
		expect(pick('oscar melhor ator')).toBe('Oscar · Melhor Ator');
		expect(pick('oscar filme internacional')).toBe('Oscar · Melhor Filme Internacional');
		expect(pick('vencedores do oscar')).toBe('Oscar · Vencedores (qualquer categoria)');
	});
	test('titles and unknown categories are left alone', () => {
		expect(pick('toy story')).toBe(null);
		expect(pick('oscar zzqxv')).toBe(null);
		expect(queryAsksForAward('oldboy')).toBe(false);
	});
});
