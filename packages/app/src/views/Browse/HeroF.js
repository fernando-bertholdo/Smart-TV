import {useState, useEffect, useCallback, useRef, memo} from 'react';
import Spottable from '@enact/spotlight/Spottable';
import Spotlight from '@enact/spotlight';
import $L from '@enact/i18n/$L';
import {getFeaturedBackdropUrl} from '../../utils/helpers';
import {KEYS} from '../../utils/keys';
import {carouselIntervalMs} from '../../utils/carouselTiming';
import {useScreensaverActive} from '../../hooks/useScreensaverActive';
import HeroDots from './HeroDots';
import {canPlay, heroMove, isResumable, kickOf, runtimeLabel, ratingLabel} from './heroSlides';
import browseCss from './Browse.module.less';
import css from './HeroF.module.less';

// The Home F opening: the picture fills the screen and the words sit straight on it, with no
// panel behind them. One title at a time, its status and one line of facts, two lines of the
// story and two buttons. Left and Right walk the buttons and then the dots beside them, and on the
// dots they change the title, so focus never jumps back on its own.

const PRELOAD_ADJACENT_SLIDES = 1;
const IDS = {first: 'featured-banner', second: 'hero-f-info', dots: 'hero-f-dots'};
// After a key the title stays put this long, so it never changes under the viewer's hands.
const HOLD_MS = 20000;
const GENRES_SHOWN = 2;

const SpottableButton = Spottable('button');
const SpottableDiv = Spottable('div');

const PlayIcon = () => (
	<svg viewBox='0 0 24 24' className={css.icon} aria-hidden='true'><path fill='currentColor' d='M8 5v14l11-7z' /></svg>
);
const InfoIcon = () => (
	<svg viewBox='0 0 24 24' className={css.icon} aria-hidden='true'>
		<circle cx='12' cy='12' r='9' fill='none' stroke='currentColor' strokeWidth='2' />
		<path fill='currentColor' d='M11 10h2v7h-2zM11 7h2v2h-2z' />
	</svg>
);

const Arrow = ({d, off}) => (
	<svg viewBox='0 0 24 24' className={`${css.arrow} ${off ? css.arrowOff : ''}`} aria-hidden='true'>
		<path d={d} fill='none' stroke='currentColor' strokeWidth='2.6' strokeLinecap='round' strokeLinejoin='round' />
	</svg>
);

const Kick = ({item}) => {
	const kind = kickOf(item);
	if (kind === 'arrived') {
		return (
			<div className={css.kick}>
				<b className={css.kickArrived}>{$L('Arrived')}</b>
				<span>{$L('from your list, since your last visit')}</span>
			</div>
		);
	}
	return (
		<div className={css.kick}>
			<b>{kind === 'resume' ? $L('Continue Watching') : $L('Featured')}</b>
		</div>
	);
};

const Title = ({item}) => {
	const [failed, setFailed] = useState(false);
	useEffect(() => setFailed(false), [item.LogoUrl]);
	const handleError = useCallback(() => setFailed(true), []);
	if (item.LogoUrl && !failed) {
		return (
			<div className={css.logoBox}>
				<img className={css.logo} src={item.LogoUrl} alt={item.Name} onError={handleError} />
			</div>
		);
	}
	return <h1 className={css.title}>{item.Name}</h1>;
};

const Meta = ({item}) => {
	const facts = [
		item.ProductionYear,
		runtimeLabel(item),
		(item.Genres || []).slice(0, GENRES_SHOWN).join(' · ')
	].filter(Boolean);
	const rating = ratingLabel(item);
	return (
		<div className={css.meta}>
			{canPlay(item) && <span className={css.pill}>{$L('Available')}</span>}
			{facts.map((fact, i) => <span key={i} className={css.fact}>{fact}</span>)}
			{rating && <span className={`${css.fact} ${css.star}`}>★ {rating}</span>}
		</div>
	);
};

const HeroF = memo(({
	isVisible,
	ghost = false,
	browseVisible = true,
	slides,
	settings,
	getItemServerUrl,
	onSelectItem,
	onPlayItem,
	onNavigateDown,
	onFeaturedFocus,
	onSlideOpened
}) => {
	const [index, setIndex] = useState(0);
	const [focused, setFocused] = useState(false);
	const [held, setHeld] = useState(false);
	const holdTimer = useRef(null);
	const screensaverActive = useScreensaverActive();
	const preloaded = useRef(new Set());
	const count = slides.length;
	const current = slides[index] || slides[0];
	const playable = canPlay(current);

	useEffect(() => setIndex(0), [slides]);

	// The next picture is fetched ahead so the swap doesn't wait on the network.
	useEffect(() => {
		for (let offset = -PRELOAD_ADJACENT_SLIDES; offset <= PRELOAD_ADJACENT_SLIDES; offset++) {
			const item = slides[(index + offset + count) % count];
			if (!item) continue;
			[getFeaturedBackdropUrl(getItemServerUrl(item), item, {maxWidth: 1920, quality: 85}), item.LogoUrl].forEach((url) => {
				if (!url || preloaded.current.has(url)) return;
				const img = new window.Image();
				img.src = url;
				preloaded.current.add(url);
			});
		}
	}, [index, slides, count, getItemServerUrl]);

	const step = useCallback((delta) => {
		if (count <= 1) return;
		setIndex((at) => (at + delta + count) % count);
	}, [count]);

	const hold = useCallback(() => {
		clearTimeout(holdTimer.current);
		setHeld(true);
		holdTimer.current = setTimeout(() => setHeld(false), HOLD_MS);
	}, []);
	useEffect(() => () => clearTimeout(holdTimer.current), []);

	// The run only moves on while the hero has focus, the way the other bars behave.
	const speed = carouselIntervalMs(settings.autoAdvance, settings.autoAdvanceInterval, settings.carouselSpeed);
	const counting = isVisible && browseVisible && !screensaverActive && focused && !held && count > 1 && speed > 0;
	useEffect(() => {
		if (!counting) return undefined;
		const timer = setInterval(() => step(1), speed);
		return () => clearInterval(timer);
	}, [counting, speed, step, index]);

	// A slide without Play keeps focus on the one button it has.
	useEffect(() => {
		if (!playable && document.activeElement?.dataset?.heroButton === 'second') Spotlight.focus(IDS.first);
	}, [playable]);

	const openPage = useCallback(() => {
		if (!current) return;
		onSlideOpened?.(current);
		onSelectItem(current);
	}, [current, onSelectItem, onSlideOpened]);

	const play = useCallback(() => {
		if (!current) return;
		onSlideOpened?.(current);
		onPlayItem(current);
	}, [current, onPlayItem, onSlideOpened]);

	const handleKeyDown = useCallback((e) => {
		const which = e.currentTarget.dataset.heroButton;
		if (e.keyCode === KEYS.ENTER && e.repeat) {
			e.preventDefault();
		} else if (e.keyCode === KEYS.LEFT || e.keyCode === KEYS.RIGHT) {
			e.preventDefault();
			e.stopPropagation();
			hold();
			const delta = e.keyCode === KEYS.RIGHT ? 1 : -1;
			const move = heroMove({stop: which, delta, playable, count, index});
			if (move.focus) Spotlight.focus(IDS[move.focus]);
			else if (move.step) step(move.step);
			else if (move.leave && settings.navbarPosition === 'left') Spotlight.focus('navbar');
		} else if (e.keyCode === KEYS.UP) {
			e.preventDefault();
			e.stopPropagation();
			// Local build: with the sidebar, Up reaches the request capsule in the corner when it holds any.
			if (settings.navbarPosition !== 'left') Spotlight.focus('navbar-home');
			else Spotlight.focus('request-capsule');
		} else if (e.keyCode === KEYS.DOWN) {
			e.preventDefault();
			e.stopPropagation();
			setFocused(false);
			onNavigateDown?.();
		}
	}, [playable, count, index, hold, settings.navbarPosition, step, onNavigateDown]);

	// OK on the dots takes the title chosen: focus goes to its first button.
	const chooseSlide = useCallback(() => {
		hold();
		Spotlight.focus(IDS.first);
	}, [hold]);

	const handleFocus = useCallback(() => {
		setFocused(true);
		onFeaturedFocus?.();
	}, [onFeaturedFocus]);
	const handleBlur = useCallback(() => setFocused(false), []);

	if (!isVisible || !current) return null;

	const backdrop = getFeaturedBackdropUrl(getItemServerUrl(current), current, {maxWidth: 1920, quality: 85});
	const resumable = isResumable(current);
	const position = $L('{current} of {total}').replace('{current}', index + 1).replace('{total}', count);
	// A ghost is the hero on its way out, sliding up with the rows: seen, never focused.
	const buttonProps = {onKeyDown: handleKeyDown, onFocus: handleFocus, onBlur: handleBlur, spotlightDisabled: ghost};

	return (
		<div className={`${browseCss.featuredBanner} ${css.hero} ${ghost ? css.ghost : ''}`} data-testid={ghost ? 'home-hero-f-ghost' : 'home-hero-f'}>
			<div className={browseCss.featuredBackdrop}>
				{backdrop && <img key={current.Id} className={css.backdrop} src={backdrop} alt='' />}
			</div>
			<div className={css.shade} />
			<div className={css.info}>
				{/* Only the words are keyed to the slide, so they fade in anew while the buttons keep focus. */}
				<div className={css.text} key={current.Id}>
					<Kick item={current} />
					<Title item={current} />
					<Meta item={current} />
					{current.Overview && !settings.hideHomeMediaDescription && (
						<p className={css.overview}>{current.Overview}</p>
					)}
				</div>
				<div className={css.buttons}>
					{playable ? (
						<>
							<SpottableButton
								className={`${css.button} ${css.primary}`}
								spotlightId={IDS.first}
								data-hero-button='first'
								onClick={play}
								{...buttonProps}
							>
								<PlayIcon />{resumable ? $L('Resume') : $L('Watch')}
							</SpottableButton>
							<SpottableButton
								className={css.button}
								spotlightId={IDS.second}
								data-hero-button='second'
								onClick={openPage}
								{...buttonProps}
							>
								<InfoIcon />{$L('More info')}
							</SpottableButton>
						</>
					) : (
						<SpottableButton
							className={`${css.button} ${css.primary}`}
							spotlightId={IDS.first}
							data-hero-button='first'
							onClick={openPage}
							{...buttonProps}
						>
							<InfoIcon />{$L('More info')}
						</SpottableButton>
					)}
					{/* The dots ride on the buttons' line, so the hero ends at the buttons. */}
					{count > 1 && (
						<SpottableDiv
							className={css.selector}
							spotlightId={IDS.dots}
							data-hero-button='dots'
							role='button'
							aria-label={position}
							onClick={chooseSlide}
							{...buttonProps}
						>
							<Arrow d='M15 5l-7 7 7 7' off={index === 0} />
							<HeroDots count={count} active={index} duration={speed} counting={counting} />
							<Arrow d='M9 5l7 7-7 7' off={index === count - 1} />
							<span className={css.position}>{position}</span>
						</SpottableDiv>
					)}
				</div>
			</div>
		</div>
	);
});

export default HeroF;
