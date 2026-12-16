import {useEffect, useLayoutEffect, useRef, memo} from 'react';
import {getPerfTier} from '../../utils/perfTier';
import {whenStill} from '../../utils/focusScroll';
import {serverBlurredUrl} from '../../utils/serverBlur';

import css from './BackdropLayer.module.less';

const BACKDROP_DEBOUNCE_MS = 500;

const TIER_BLUR_CAPS = {low: 0, mid: 8, high: 20};

const clampBlur = (amount) => {
	const cap = TIER_BLUR_CAPS[getPerfTier()];
	return Math.min(amount || 0, cap);
};

const FADE_CLASS = {corner: css.cornerFadeDown, top: css.topFade};

const BackdropLayer = memo(({targetUrl: requestedUrl, blurAmount, overlayOpacity, placement, fadeMs, covered, revealAfterMs, coverAfterMs}) => {
	const blurredUrl = serverBlurredUrl(requestedUrl, blurAmount);
	const targetUrl = blurredUrl || requestedUrl;
	const layerARef = useRef(null);
	const layerBRef = useRef(null);
	const activeLayerRef = useRef('a');
	const currentUrlRef = useRef('');
	const wantedUrlRef = useRef('');
	const timeoutRef = useRef(null);
	const rootRef = useRef(null);
	const wasCoveredRef = useRef(false);
	const revealRef = useRef({timer: 0, frame: 0});

	// Fork: a screen that covers the whole backdrop (the Home F hero) has it skip painting, so the TV
	// doesn't keep its full-screen layers under the picture that hides them. Uncovering it repaints those
	// layers, which on the TV is a long frame on the graphics side. With `revealAfterMs` that frame waits
	// until the move that uncovered it is over and the picture fades in, instead of landing in the move.
	useLayoutEffect(() => {
		const root = rootRef.current;
		const reveal = revealRef.current;
		clearTimeout(reveal.timer);
		window.cancelAnimationFrame(reveal.frame);
		if (!root) return undefined;
		const was = wasCoveredRef.current;
		wasCoveredRef.current = Boolean(covered);
		if (covered) {
			root.style.opacity = '';
			root.style.transition = '';
			// Coming back under the hero, the picture stays until the hero has slid over it, so the
			// space the hero hasn't reached yet doesn't go black for the length of the slide.
			if (!was && coverAfterMs) {
				reveal.timer = setTimeout(() => {
					root.style.visibility = 'hidden';
				}, coverAfterMs);
			} else {
				root.style.visibility = 'hidden';
			}
			return undefined;
		}
		if (!was || !revealAfterMs) {
			root.style.visibility = '';
			return undefined;
		}
		root.style.visibility = 'hidden';
		reveal.timer = setTimeout(() => whenStill(() => {
			root.style.transition = 'none';
			root.style.opacity = '0';
			root.style.visibility = '';
			reveal.frame = window.requestAnimationFrame(() => {
				reveal.frame = window.requestAnimationFrame(() => {
					reveal.frame = 0;
					root.style.transition = 'opacity 0.3s ease';
					root.style.opacity = '1';
					// Done fading, it goes back to a plain layer with nothing pending on it.
					reveal.timer = setTimeout(() => {
						root.style.transition = '';
						root.style.opacity = '';
					}, 350);
				});
			});
		}), revealAfterMs);
		return undefined;
	}, [covered, revealAfterMs, coverAfterMs]);

	useEffect(() => () => {
		clearTimeout(revealRef.current.timer);
		window.cancelAnimationFrame(revealRef.current.frame);
	}, []);

	useEffect(() => {
		return () => {
			if (timeoutRef.current) clearTimeout(timeoutRef.current);
		};
	}, []);

	useEffect(() => {
		wantedUrlRef.current = targetUrl || '';
		if (!targetUrl) {
			if (currentUrlRef.current) {
				currentUrlRef.current = '';
				if (layerARef.current) layerARef.current.style.opacity = '0';
				if (layerBRef.current) layerBRef.current.style.opacity = '0';
			}
			if (timeoutRef.current) {
				clearTimeout(timeoutRef.current);
				timeoutRef.current = null;
			}
			return;
		}

		if (targetUrl === currentUrlRef.current) return;

		if (timeoutRef.current) clearTimeout(timeoutRef.current);

		timeoutRef.current = setTimeout(() => {
			const img = new window.Image();
			const apply = () => {
				// A picture that took its time to come in is dropped if focus has moved on since.
				if (wantedUrlRef.current !== targetUrl) return;
				const isA = activeLayerRef.current === 'a';
				const incoming = isA ? layerBRef.current : layerARef.current;
				const outgoing = isA ? layerARef.current : layerBRef.current;
				if (!incoming || !outgoing) return;

				incoming.style.transition = 'none';
				incoming.style.opacity = '0';
				incoming.style.backgroundImage = `url(${targetUrl})`;

				incoming.offsetHeight; // eslint-disable-line @babel/no-unused-expressions
				// A screen can ask for its own fade, and the stylesheet's stands otherwise.
				const fade = fadeMs ? `opacity ${fadeMs}ms ease` : '';
				incoming.style.transition = fade;
				outgoing.style.transition = fade;
				incoming.style.opacity = '1';
				outgoing.style.opacity = '0';

				activeLayerRef.current = isA ? 'b' : 'a';
				currentUrlRef.current = targetUrl;
			};
			// Decoded before it goes up, so the frame that shows it doesn't stall on it, and swapped in once the
			// rows have stopped gliding, so the fade and the scroll don't fight over the same frames.
			const settle = () => whenStill(apply);
			img.onload = () => (img.decode ? img.decode().then(settle, settle) : settle());
			img.onerror = settle;
			img.src = targetUrl;
		}, BACKDROP_DEBOUNCE_MS);
	}, [targetUrl, fadeMs]);

	const effectiveBlur = blurredUrl ? 0 : clampBlur(blurAmount);
	const filter = effectiveBlur > 0 ? `blur(${effectiveBlur}px)` : 'none';
	// A server blur darkens the edges like a CSS one, so both keep the oversize that hides them.
	const layerStyle = blurredUrl || effectiveBlur > 0
		? {WebkitFilter: filter, filter}
		: {WebkitFilter: 'none', filter: 'none', top: 0, left: 0, width: '100%', height: '100%'};

	// How much picture shows through is the screen's own call, since a page laying
	// a grid over the whole thing needs more of it covered than one that only
	// wants the colour.
	const overlayStyle = typeof overlayOpacity === 'number' ? {opacity: overlayOpacity} : undefined;

	return (
		<div className={css.globalBackdrop} ref={rootRef}>
			{/* The frames stay mounted either way, so the layers keep the picture they hold */}
			<div className={placement === 'corner' ? css.cornerFadeLeft : css.fill}>
				<div className={FADE_CLASS[placement] || css.fill}>
					<div
						ref={layerARef}
						className={css.globalBackdropImage}
						style={layerStyle}
					/>
					<div
						ref={layerBRef}
						className={css.globalBackdropImage}
						style={layerStyle}
					/>
				</div>
			</div>
			<div className={css.globalBackdropOverlay} style={overlayStyle} />
		</div>
	);
});

export default BackdropLayer;
