import {memo, useCallback, useEffect, useRef, useState} from 'react';
import Spottable from '@enact/spotlight/Spottable';
import Spotlight from '@enact/spotlight';
import SpotlightContainerDecorator from '@enact/spotlight/SpotlightContainerDecorator';
import $L from '@enact/i18n/$L';
import {getFeaturedBackdropUrl, getImageUrl} from '../../utils/helpers';
import {getPerfTier} from '../../utils/perfTier';
import {KEYS} from '../../utils/keys';
import {loadPeekStills} from '../../services/peekStills';
import {STILL_EVERY_MS, STILL_FIRST_MS, episodeLine, peekCaptionLine, peekFacts, peekRating as rating, peekTitle, remainingLine} from './homePeekLayout';
import QualityChips from '../../components/QualityChips/QualityChips';
import useQualityChips from '../../hooks/useQualityChips';
import {awardsFor, fetchAwardsFull, requestAwards, subscribeAwards} from '../../services/premios';
import css from './HomePeek.module.less';

// Prototype switch for the awards look (local build): card 'line' | 'merge' | 'badge', drawer 'line' | 'panel'.
export const awardsVariant = () => {
	try {
		const v = JSON.parse(localStorage.getItem('moonfin_premiosVariant') || 'null');
		return {card: (v && v.card) || 'line', drawer: (v && v.drawer) || 'line'};
	} catch (e) {
		return {card: 'line', drawer: 'line'};
	}
};

// The awards entry of a title, asking for it the first time and re-rendering when it arrives.
export const useAwards = (item) => {
	const [, setTick] = useState(0);
	useEffect(() => {
		if (!item) return undefined;
		requestAwards([item]);
		return subscribeAwards(() => setTick((n) => n + 1));
	}, [item]);
	return item ? awardsFor(item) : null;
};

// Netflix-style seal: half wreaths around the award, a gold count on top and the best category under it.
export const AwardSeal = ({awards, big}) => {
	let seal = awards.seal;
	if (!seal) {
		const m = /^(Vencedora?|Indicada?o?) (de|a|ao|do|da) ([^·]+?)(?: · (.+))?$/.exec(awards.card || '');
		seal = m ? {top: (m[1] + ' ' + m[2]).toUpperCase(), main: m[3], sub: (m[4] || '').toUpperCase()} : {top: '', main: awards.card, sub: ''};
	}
	return (
		<div className={`${css.seal} ${big ? css.sealBig : ''}`} data-testid="award-seal">
			<span className={css.sealWreath} />
			<span className={css.sealText}>
				{seal.top && <span className={css.sealTop}>{seal.top}</span>}
				<span className={css.sealMain}>{seal.main}</span>
				{seal.sub && <span className={css.sealSub}>{seal.sub}</span>}
			</span>
			<span className={`${css.sealWreath} ${css.sealWreathR}`} />
		</div>
	);
};

const Laurel = ({className}) => <span className={`${css.laurel} ${className || ''}`} aria-hidden="true" />;


// The peek layer of the home rows: a card that rests in focus plays a few stills of the title in
// its own picture, with the title and a short line of facts under it, and OK opens a panel under
// the row with the rest. Only one of them shows at a time, so a title's name and facts are never on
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
// In a boxed title the logo or the name sits at the bottom left of a box of fixed height, so a tall
// logo and a wide one take the same room and everything under them stays put.
const TitleArt = ({item, serverUrl, maxWidth, className, logoClassName, innerClassName}) => {
	const url = peekLogoUrl(serverUrl, item, maxWidth);
	const [failed, setFailed] = useState(null);
	const handleError = useCallback(() => setFailed(url), [url]);
	const content = url && failed !== url
		? <img className={logoClassName} src={url} alt={peekTitle(item)} onError={handleError} />
		: peekTitle(item);
	return (
		<div className={className}>
			{innerClassName ? <span className={innerClassName}>{content}</span> : content}
		</div>
	);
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

const fontStyle = (fonts, key) => (fonts && fonts[key] ? {fontSize: fonts[key]} : undefined);

// The focused card's own picture turns into the peek: stills of the title play inside it, with its
// logo small at the bottom, and its caption becomes the title over one line of facts. It stays
// where the card is and as tall as the card, so the row never changes height and nothing around it
// is covered; a poster opens sideways to 16:9 while the cards after it move over.
export const PeekCard = memo(({api, item, rect, serverUrl, stillsEnabled, onStill}) => {
	const firstUrl = item ? backdropOf(serverUrl, item, 780) : null;
	const layers = useStillCycle({api, item, firstUrl, enabled: stillsEnabled && !!rect, onIndex: onStill});
	const awards = useAwards(item);
	if (!item || !rect) return null;
	const stars = rating(item);
	const progress = item.UserData?.PlayedPercentage || 0;
	const line = peekCaptionLine(item);
	const variant = awardsVariant().card;
	const card = awards && awards.card;
	return (
		<div className={css.peekCard} data-testid="home-peek-card" style={{left: rect.left + 'px', top: rect.top + 'px', width: rect.width + 'px'}} aria-hidden="true">
			<div className={css.peekArt} style={rect.ring ? {height: rect.height + 'px', boxShadow: `0 0 0 4px ${rect.ring}`} : {height: rect.height + 'px'}}>
				<StillLayers layers={layers} />
				<div className={css.peekArtShade} />
				<TitleArt item={item} serverUrl={serverUrl} maxWidth={400} className={css.peekTitle} logoClassName={css.peekLogo} />
				{card && variant === 'badge' && (
					<div className={css.awardBadge} data-testid="award-badge"><Laurel />{awards.badge || card}</div>
				)}
				{progress > 0 && (
					<div className={css.progress}><i style={{width: Math.min(100, progress) + '%'}} /></div>
				)}
			</div>
			{rect.captionTop != null && (
				<div className={css.peekCaption} style={{top: rect.captionTop + 'px'}}>
					<div className={css.peekCaptionTitle} style={fontStyle(rect.captionFonts, 'title')}>{peekTitle(item)}</div>
					<div className={css.peekCaptionLine} style={fontStyle(rect.captionFonts, 'line')}>
						{line}
						{stars && <span className={css.stars}>{line ? ' · ' : ''}{stars}</span>}
						{card && variant === 'merge' && <span className={css.awardInline}> · <Laurel />{awards.short || card}</span>}
					</div>
					{card && variant === 'line' && (
						<div className={css.awardLine} data-testid="award-line" style={fontStyle(rect.captionFonts, 'line')}><Laurel />{card}</div>
					)}
				</div>
			)}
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
export const PeekDrawer = memo(({item, top, height, offsetLeft = 0, serverUrl, stillUrl, onPlay, onOpen, onClose}) => {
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

	// Fork: the chips of the version this TV plays, or what a film outside the library could
	// arrive in. Called before the early return so the hooks keep their order.
	const quality = useQualityChips(item, {delayMs: 300});
	const awards = useAwards(item);
	const [full, setFull] = useState(null);
	useEffect(() => {
		setFull(null);
		if (!item) return undefined;
		let live = true;
		fetchAwardsFull(item).then((data) => live && setFull(data));
		return () => { live = false; };
	}, [item]);
	if (!item) return null;
	const drawerVariant = awardsVariant().drawer;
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
			{drawerVariant === 'panel' && full && full.groups && full.groups.length > 0 && (
				<div className={css.awardPanel} data-testid="drawer-award-panel">
					<div className={css.awardPanelHead}><Laurel />{awards && awards.headline ? awards.headline : 'Prêmios'}</div>
					{full.groups.slice(0, 4).map((g) => (
						<div key={g.ceremony + g.year} className={css.awardPanelRow}>
							<span className={css.awardPanelCer}>{g.ceremony}{g.year ? ' ' + g.year : ''}</span>
							<span className={css.awardPanelList}>{g.awards.filter((a) => a.won).map((a) => a.name).join(', ') || ''}
								{g.awards.some((a) => !a.won) && <span className={css.awardPanelNom}>{g.awards.some((a) => a.won) ? ' · ' : ''}{g.awards.filter((a) => !a.won).length} {g.awards.filter((a) => !a.won).length === 1 ? 'indicação' : 'indicações'}</span>}
							</span>
						</div>
					))}
				</div>
			)}
			<div className={`${css.drawerInfo} ${drawerVariant === 'selo' && awards && awards.card ? css.drawerInfoSeal : ''}`}>
				{drawerVariant === 'selo' && awards && awards.card && <AwardSeal awards={awards} />}
				<TitleArt item={item} serverUrl={serverUrl} maxWidth={800} className={css.drawerTitle} innerClassName={css.drawerTitleInner} logoClassName={css.drawerLogo} />
				{episode && <div className={css.drawerEpisode}>{episode}</div>}
				<div className={css.peekFacts}>
					{facts.map((fact) => <span key={fact} className={css.fact}>{fact}</span>)}
					{stars && <span className={`${css.fact} ${css.stars}`}>{stars}</span>}
					{left && <span className={css.fact}>{left}</span>}
					<QualityChips value={quality} className={css.fact} />
				</div>
				{awards && awards.line1 && drawerVariant === 'line' && (
					<div className={css.drawerAwards} data-testid="drawer-awards">
						<div className={css.drawerAwardsMain}><Laurel />{awards.line1}</div>
						{awards.line2 && <div className={css.drawerAwardsSub}>{awards.line2}</div>}
					</div>
				)}
				{item.Overview && <p className={`${css.drawerOverview} ${awards && awards.line1 && drawerVariant === 'line' ? css.drawerOverviewShort : ''}`}>{item.Overview}</p>}
				<DrawerContainer className={css.drawerButtons} spotlightId="home-peek-drawer">
					<DrawerButton className={`${css.drawerButton} ${css.drawerPrimary}`} onClick={onPlay} onKeyDown={handleKeyDown} spotlightId="home-peek-play">
						<span className={css.playGlyph} />{resume ? $L('Resume') : $L('Play')}
					</DrawerButton>
					<DrawerButton className={css.drawerButton} onClick={onOpen} onKeyDown={handleKeyDown} spotlightId="home-peek-open">
						{$L('Full Page')}
					</DrawerButton>
				</DrawerContainer>
			</div>
		</div>
	);
});
