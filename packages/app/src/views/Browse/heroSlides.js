// The Home F hero: what goes on the slides and what each slide says about itself.
// Kept apart from the component so the choices can be tested without a screen.

const TICKS_PER_MINUTE = 600000000;
const MAX_ARRIVAL_SLIDES = 2;
// F shows a short run, one dot per slide, rather than every featured title.
export const MAX_HERO_SLIDES = 5;

// What arrived from Minha lista since the last visit leads the run, then the usual featured
// titles, with any title that would show twice kept only in its first place.
export const heroSlides = (featuredItems = [], arrivals = []) => {
	const seen = new Set();
	const slides = [];
	const add = (item, arrived) => {
		if (!item || !item.Id || seen.has(item.Id)) return;
		seen.add(item.Id);
		slides.push(arrived ? {...item, _heroArrived: true} : item);
	};
	arrivals.slice(0, MAX_ARRIVAL_SLIDES).forEach((item) => add(item, true));
	featuredItems.forEach((item) => add(item, false));
	return slides.slice(0, MAX_HERO_SLIDES);
};

// A title still in Seerr has nothing to play, so its slide only offers its page.
export const canPlay = (item) => Boolean(item) && !((item._seerr || item._external) && !item._resolvedFromExternal);

export const isResumable = (item) => (item?.UserData?.PlaybackPositionTicks || 0) > 0 && item.Type !== 'Series';

export const kickOf = (item) => {
	if (item?._heroArrived) return 'arrived';
	if (isResumable(item)) return 'resume';
	return 'featured';
};

export const runtimeLabel = (item) => {
	if (!item?.RunTimeTicks || item.Type === 'Series') return '';
	const minutes = Math.round(item.RunTimeTicks / TICKS_PER_MINUTE);
	if (minutes <= 0) return '';
	const hours = Math.floor(minutes / 60);
	const rest = minutes % 60;
	if (!hours) return `${rest}m`;
	return `${hours}h ${rest < 10 ? '0' : ''}${rest}m`;
};

export const ratingLabel = (item) => {
	const value = Number(item?.CommunityRating);
	return Number.isFinite(value) && value > 0 ? value.toFixed(1) : '';
};

// What Left or Right does from a place in the hero: the buttons first, then the dots, which
// change the title and end at the last one. Leaving is only ever to the left.
export const heroMove = ({stop, delta, playable, count, index}) => {
	const stops = ['first', playable && 'second', count > 1 && 'dots'].filter(Boolean);
	if (stop === 'dots') {
		const target = index + delta;
		if (target >= 0 && target < count) return {step: delta};
		if (delta > 0) return {};
	}
	const next = stops.indexOf(stop) + delta;
	if (next < 0) return {leave: true};
	return stops[next] ? {focus: stops[next]} : {};
};
