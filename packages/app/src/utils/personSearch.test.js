import {nameAnswersQuery, namedPerson, roleFromCredits, filmographyFor} from './personSearch';

const person = (id, name) => ({id, mediaType: 'person', name});
const movie = (id, title, extra = {}) => ({id, mediaType: 'movie', title, releaseDate: '2000-01-01', posterPath: '/p.jpg', ...extra});

describe('personSearch', () => {
	test('a partial name reads as the person', () => {
		expect(nameAnswersQuery('Wes Anderson', 'wes and')).toBe(true);
		expect(nameAnswersQuery('Pedro Almodóvar', 'almodovar')).toBe(true);
		expect(nameAnswersQuery('Wes Anderson', 'anderson wes')).toBe(false);
		expect(nameAnswersQuery('Wes Anderson', 'wes and kyra')).toBe(false);
		expect(nameAnswersQuery('Wes Anderson', 'w')).toBe(false);
	});

	test('picks the person after titles that carry the name', () => {
		expect(namedPerson('wes and', [movie(1, 'Wes and Kyra'), person(5655, 'Wes Anderson')])?.id).toBe(5655);
	});

	test('one word names a person only when they lead', () => {
		expect(namedPerson('nolan', [person(525, 'Christopher Nolan')])?.id).toBe(525);
		expect(namedPerson('anderson', [movie(1, 'Anderson'), person(2, 'Gillian Anderson')])).toBe(null);
		expect(namedPerson('oldboy', [movie(1, 'Oldboy')])).toBe(null);
	});

	test('a director: directed titles newest first, one card per title', () => {
		const credits = {
			crew: [
				movie(10, 'Rushmore', {job: 'Director', releaseDate: '1998-09-17'}),
				movie(10, 'Rushmore', {job: 'Writer', releaseDate: '1998-09-17'}),
				movie(11, 'Asteroid City', {job: 'Director', releaseDate: '2023-06-16'}),
				movie(11, 'Asteroid City', {job: 'Producer', releaseDate: '2023-06-16'}),
				movie(12, 'Bottle Rocket', {job: 'Director', releaseDate: '1996-02-21'}),
				movie(13, 'Produced', {job: 'Producer', voteCount: 50}),
				movie(14, 'No Poster', {job: 'Director', posterPath: null})
			],
			cast: [
				movie(15, 'Fantastic Mr. Fox', {character: 'Weasel (voice)', voteCount: 10}),
				movie(16, 'A Doc', {character: 'Self'})
			]
		};
		expect(roleFromCredits(credits)).toBe('directing');
		const titles = filmographyFor(credits);
		expect(titles.map((t) => t.id)).toEqual([11, 10, 12, 13, 15]);
		expect(titles[0].job).toBe('Director, Producer');
	});

	test('an actor: roles by votes', () => {
		const credits = {
			cast: [movie(1, 'Small', {character: 'A', voteCount: 5}), movie(2, 'Big', {character: 'B', voteCount: 900})],
			crew: [movie(3, 'Once', {job: 'Director'})]
		};
		expect(roleFromCredits(credits)).toBe('acting');
		expect(filmographyFor(credits).map((t) => t.id)).toEqual([2, 1, 3]);
	});
});
