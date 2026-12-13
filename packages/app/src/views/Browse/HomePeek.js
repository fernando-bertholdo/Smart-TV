import {memo, useCallback, useEffect, useRef, useState} from 'react';
import Spottable from '@enact/spotlight/Spottable';
import Spotlight from '@enact/spotlight';
import SpotlightContainerDecorator from '@enact/spotlight/SpotlightContainerDecorator';
import $L from '@enact/i18n/$L';
import {getFeaturedBackdropUrl, getImageUrl} from '../../utils/helpers';
import {getPerfTier} from '../../utils/perfTier';
import {KEYS} from '../../utils/keys';
import {loadPeekStills} from '../../services/peekStills';
import {STILL_EVERY_MS, STILL_FIRST_MS, episodeLine, peekFacts, peekRating as rating, peekTitle, remainingLine} from './homePeekLayout';
import css from './HomePeek.module.less';

// The peek layer of the home rows: a card that rests in focus grows into a small card with the
// title, a short line of facts and a few stills of the title, and OK opens a panel under the row
// with the rest. Only one of them shows at a time, so a title's name and facts are never on
// screen twice. Both are drawn over the rows and never take part in the row layout, so the rows
// keep their own focus and scrolling, and the TV only composites opacity and transform.

const backdropOf = (serverUrl, item, maxWidth) => getFeaturedBackdropUrl(serverUrl, item, {maxWidth, quality: 80});

// The title's own stylized logo, as the info area and the media bar show it. Episodes borrow
// their series logo.
export const peekLogoUrl = (serverUrl, item, maxWidth) => {
	if (!item) return null;
	if (item._externalLogoUrl) return item._externalLogoUrl;
	if (!serverUrl) return null;
	if (item.Type === 'Episode' || item.Type === 'Season') {
		const logoId = item.ParentLogoItemId || item.SeriesId;
		return item.ParentLogoImageTag && logoId
			? getImageUrl(serverUrl, logoId, 'Logo', {maxWidth, quality: 80, tag: item.ParentLogoImageTag})
			: null;
	}
	return item.ImageTags && item.ImageTags.Logo
		? getImageUrl(serverUrl, item.Id, 'Logo', {maxWidth, quality: 80, tag: item.ImageTags.Logo})
		: null;
};

// The logo stands in for the written title, and the title comes back if the logo fails to load.
const TitleArt = ({item, serverUrl, maxWidth, className, logoClassName}) => {
	const url = peekLogoUrl(serverUrl, item, maxWidth);
	const [failed, setFailed] = useState(null);
	const handleError = useCallback(() => setFailed(url), [url]);
	if (url && failed !== url) {
		return (
			<div className={className}>
				<img className={logoClassName} src={url} alt={peekTitle(item)} onError={handleError} />
			</div>
		);
	}
	return <div className={className}>{peekTitle(item)}</div>;
};

// Two stacked layers take turns: the next still is set on the hidden one, which then fades in
// over the other. Low tier sets skip the slow push in and only fade.
const useStillCycle = ({api, item, firstUrl, enabled, onIndex}) => {
	const [layers, setLayers] = useState({a: firstUrl, b: null, top: 'a', n: 0});
	const timers = useRef({first: null, every: null});

	useEffect(() => {
		setLayers({a: firstUrl, b: null, top: 'a', n: 0});
		onIndex?.(firstUrl);
		if (!enabled || !item) return undefined;
		let cancelled = false;
		const pending = timers.current;
		let frames = [firstUrl];
		let index = 0;
		const step = () => {
			if (cancelled || frames.length < 2) return;
			index = (index + 1) % frames.length;
			const url = frames[index];
			setLayers((current) => (current.top === 'a'
				? {a: current.a, b: url, top: 'b', n: current.n + 1}
				: {a: url, b: current.b, top: 'a', n: current.n + 1}));
			onIndex?.(url);
		};
		loadPeekStills(api, item).then((stills) => {
			if (cancelled || !stills.length) return;
			frames = [firstUrl, ...stills].filter(Boolean);
			// The first swap waits on the pictures being in the cache, so it never fades to a blank.
			frames.slice(1).forEach((url) => {
				const image = new window.Image();
				image.src = url;
			});
			pending.first = setTimeout(() => {
				step();
				pending.every = setInterval(step, STILL_EVERY_MS);
			}, STILL_FIRST_MS);
		});
		return () => {
			cancelled = true;
			clearTimeout(pending.first);
			clearInterval(pending.every);
		};
	// The cycle restarts only for another title.
	// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [item && item.Id, enabled]);

	return layers;
};

const StillLayers = ({layers, className}) => {
	const push = getPerfTier() !== 'low';
	return (
		<div className={`${css.stills} ${className || ''}`}>
			{['a', 'b'].map((key) => (
				<div
					key={key}
					className={`${css.still} ${layers.top === key ? css.stillOn : ''} ${push && layers.top === key ? css.stillPush : ''}`}
					style={layers[key] ? {backgroundImage: `url("${layers[key]}")`} : undefined}
				/>
			))}
		</div>
	);
};

export const PeekCard = memo(({api, item, rect, serverUrl, stillsEnabled, onStill}) => {
	const firstUrl = item ? backdropOf(serverUrl, item, 780) : null;
	const layers = useStillCycle({api, item, firstUrl, enabled: stillsEnabled && !!rect, onIndex: onStill});
	if (!item || !rect) return null;
	const facts = peekFacts(item);
	const stars = rating(item);
	const progress = item.UserData?.PlayedPercentage || 0;
	const episode = episodeLine(item);
	return (
		<div className={css.peekCard} data-testid="home-peek-card" style={{left: rect.left + 'px', top: rect.top + 'px', width: rect.width + 'px'}} aria-hidden="true">
			<div className={css.peekArt}>
				<StillLayers layers={layers} />
				<div className={css.peekArtShade} />
				<TitleArt item={item} serverUrl={serverUrl} maxWidth={500} className={css.peekTitle} logoClassName={css.peekLogo} />
			</div>
			<div className={css.peekBody}>
				<div className={css.peekActions}>
					<span className={css.peekPlay}><span className={css.playGlyph} /></span>
					<span className={css.peekSpacer} />
					<span className={css.peekHint}><span className={css.kbd}>OK</span>{$L('more info')}</span>
				</div>
				{episode && <div className={css.peekEpisode}>{episode}</div>}
				<div className={css.peekFacts}>
					{facts.map((fact) => <span key={fact} className={css.fact}>{fact}</span>)}
					{stars && <span className={`${css.fact} ${css.stars}`}>{stars}</span>}
				</div>
				{progress > 0 && (
					<div className={css.progress}><i style={{width: Math.min(100, progress) + '%'}} /></div>
				)}
			</div>
		</div>
	);
});

const DrawerButton = Spottable('div');

// Focus stays inside the drawer while it's open; Up and Down are its own keys to leave.
const DrawerContainer = SpotlightContainerDecorator({
	enterTo: 'default-element',
	restrict: 'self-only',
	leaveFor: {left: '', right: '', up: '', down: ''}
}, 'div');

// The panel OK opens under the focused card's row. Up or Back closes it and puts focus back on
// the card, Down closes it and moves on to the next row.
export const PeekDrawer = memo(({item, top, height, offsetLeft = 0, serverUrl, stillUrl, rowTitle, onPlay, onOpen, onClose}) => {
	useEffect(() => {
		if (!item) return undefined;
		// A beat later than the OK that opened it, so the key's own handling is done with the card.
		const timer = setTimeout(() => Spotlight.focus('home-peek-play'), 100);
		return () => clearTimeout(timer);
	}, [item]);

	const handleKeyDown = useCallback((e) => {
		if (e.keyCode === KEYS.UP) {
			e.preventDefault();
			e.stopPropagation();
			onClose('up');
		} else if (e.keyCode === KEYS.DOWN) {
			e.preventDefault();
			e.stopPropagation();
			onClose('down');
		}
	}, [onClose]);

	if (!item) return null;
	const facts = peekFacts(item);
	const stars = rating(item);
	const resume = item.UserData?.PlaybackPositionTicks > 0;
	const left = remainingLine(item);
	const episode = episodeLine(item);
	const art = stillUrl || backdropOf(serverUrl, item, 1280);
	return (
		<div className={css.drawer} data-testid="home-peek-drawer" style={{top: top + 'px', height: height + 'px', left: offsetLeft + 'px'}}>
			<div className={css.drawerArt} style={art ? {backgroundImage: `url("${art}")`} : undefined} />
			<div className={css.drawerShade} />
			<div className={css.drawerInfo}>
				{(rowTitle || left) && (
					<div className={css.drawerKicker}>
						{rowTitle && <b>{rowTitle}</b>}
						{left && <span>{left}</span>}
					</div>
				)}
				<TitleArt item={item} serverUrl={serverUrl} maxWidth={800} className={css.drawerTitle} logoClassName={css.drawerLogo} />
				{episode && <div className={css.drawerEpisode}>{episode}</div>}
				<div className={css.peekFacts}>
					{facts.map((fact) => <span key={fact} className={css.fact}>{fact}</span>)}
					{stars && <span className={`${css.fact} ${css.stars}`}>{stars}</span>}
				</div>
				{item.Overview && <p className={css.drawerOverview}>{item.Overview}</p>}
				<DrawerContainer className={css.drawerButtons} spotlightId="home-peek-drawer">
					<DrawerButton className={`${css.drawerButton} ${css.drawerPrimary}`} onClick={onPlay} onKeyDown={handleKeyDown} spotlightId="home-peek-play">
						<span className={css.playGlyph} />{resume ? $L('Resume') : $L('Play')}
					</DrawerButton>
					<DrawerButton className={css.drawerButton} onClick={onOpen} onKeyDown={handleKeyDown} spotlightId="home-peek-open">
						{$L('Full Page')}
					</DrawerButton>
				</DrawerContainer>
				<div className={css.drawerKeys}>
					<span><span className={css.kbd}>↑</span>{$L('back to the row')}</span>
					<span><span className={css.kbd}>↓</span>{$L('next row')}</span>
				</div>
			</div>
		</div>
	);
});
