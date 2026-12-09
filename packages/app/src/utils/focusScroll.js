import Spotlight from '@enact/spotlight';

// Spotlight focuses without scrolling, so anything taller than its box has to
// bring the focused row into view itself. scrollIntoView options are ignored on
// older Tizen and webOS WebKit, which would leave the row parked off screen, so
// the scroller is nudged by hand instead.
const SCROLL_PADDING = 24;

// True while a pointer is driving focus. A hovered element already sits under
// the cursor, so scrolling it into place would slide it away from the pointer
// and land the hover on whatever came in behind it. Anything that scrolls or
// acts on focus alone should answer key driven focus only.
export const pointerHover = () => Spotlight.getPointerMode();

const AXES = {
	x: {offset: 'scrollLeft', size: 'clientWidth', total: 'scrollWidth'},
	y: {offset: 'scrollTop', size: 'clientHeight', total: 'scrollHeight'}
};

// How long a row takes to glide to a newly focused card, and the ease-out it glides with.
const GLIDE_MS = 220;
const FRAME_MS = 16;
const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);

let smooth = true;
export const setSmoothScrolling = (on) => {
	smooth = on !== false;
};
export const smoothScrollingOn = () => smooth;

// How a glide is drawn. 'frames' writes the scroll offset on every frame, which is smoothest
// where the main thread has room for it. 'transform' sets the offset once and lets a CSS
// transition on the scroller's track slide the content into place, so the compositor carries
// the motion and a busy main thread (a focus change re-rendering the details, a backdrop
// swap) doesn't stall it. Older TVs that raster in software use 'transform'.
let glideMode = 'frames';
export const setGlideMode = (mode) => {
	glideMode = mode === 'transform' ? 'transform' : 'frames';
};
export const getGlideMode = () => glideMode;

// The child a scroller slides in 'transform' mode carries this attribute.
export const GLIDE_TRACK_ATTR = 'data-glide-track';
// A glide that has to slide the track lands a little faster than a frame glide, since it can't
// be redirected as smoothly halfway through.
const TRACK_GLIDE_MS = 200;
const TRACK_EASE = 'cubic-bezier(0.25, 0.8, 0.25, 1)';

/**
 * The CSS cubic-bezier timing function, so a scroll can keep step with a transition on the same curve.
 */
export const cubicBezier = (x1, y1, x2, y2) => {
	const at = (a, b, t) => 3 * a * t * (1 - t) * (1 - t) + 3 * b * t * t * (1 - t) + t * t * t;
	const slope = (a, b, t) => 3 * a * (1 - t) * (1 - t) + 6 * (b - a) * t * (1 - t) + 3 * (1 - b) * t * t;
	return (x) => {
		if (x <= 0 || x >= 1) return Math.max(0, Math.min(1, x));
		// Newton's method finds the curve's t for this x, falling back to halving where the slope flattens.
		let t = x;
		for (let i = 0; i < 8; i++) {
			const d = slope(x1, x2, t);
			if (Math.abs(d) < 1e-6) break;
			t -= (at(x1, x2, t) - x) / d;
		}
		if (t < 0 || t > 1 || Math.abs(at(x1, x2, t) - x) > 1e-4) {
			let lo = 0;
			let hi = 1;
			t = x;
			for (let i = 0; i < 20; i++) {
				if (at(x1, x2, t) < x) lo = t;
				else hi = t;
				t = (lo + hi) / 2;
			}
		}
		return at(y1, y2, t);
	};
};

// One animation per scroller and axis, since a held key would otherwise stack loops that fight over the offset.
// Each keeps where it's headed and the last offset it wrote.
const glides = {x: new WeakMap(), y: new WeakMap()};
// Every glide under way anywhere, so heavier work can hold off until the screen is still.
const moving = new Set();

/**
 * Runs `fn` once no glide is under way, so work that costs frames, like swapping the backdrop,
 * doesn't land in the middle of one.
 */
export const whenStill = (fn) => {
	if (moving.size === 0) {
		fn();
		return;
	}
	window.requestAnimationFrame(() => whenStill(fn));
};

// Older WebKit engines (Tizen 3 and earlier) only know the prefixed transform and transition, so a slide
// looks up which names this engine takes once and uses those.
let slideProps = null;
const props = () => {
	if (!slideProps) {
		const style = typeof document !== 'undefined' ? document.documentElement.style : {};
		const plain = 'transform' in style || !('webkitTransform' in style);
		slideProps = plain ?
			{transform: 'transform', transition: 'transition', css: 'transform', end: 'transitionend'} :
			{transform: 'webkitTransform', transition: 'webkitTransition', css: '-webkit-transform', end: 'webkitTransitionEnd'};
	}
	return slideProps;
};

const clearSlide = (track) => {
	const p = props();
	track.style[p.transition] = '';
	track.style[p.transform] = '';
};

const endGlide = (axis, node, glide) => {
	window.cancelAnimationFrame(glide.frame);
	if (glide.track) {
		window.clearTimeout(glide.timer);
		glide.track.removeEventListener(glide.endEvent, glide.onEnd);
		node.removeEventListener('scroll', glide.onScroll);
	}
	moving.delete(glide);
	glides[axis].delete(node);
};

export const stopScrollAnimation = (node) => {
	['x', 'y'].forEach((axis) => {
		const glide = glides[axis].get(node);
		if (glide) {
			if (glide.track) clearSlide(glide.track);
			endGlide(axis, node, glide);
		}
	});
};

const animate = (node, axis, target, duration, start, ease = easeOutCubic) => {
	const {offset} = AXES[axis];
	const running = glides[axis].get(node);
	if (running) {
		if (running.track) clearSlide(running.track);
		endGlide(axis, node, running);
	}
	// A glide under way carries on from the offset it last wrote, whatever the browser's own focus scroll has
	// done to the node since.
	const from = running ? running.at : (typeof start === 'number' ? start : node[offset]);
	const distance = target - from;
	if (!distance) {
		node[offset] = target;
		return;
	}
	const glide = {target, at: from, frame: 0};
	// The clock starts on the next frame, already a frame in, since the frame that paints the focus change can
	// take 100 ms on a slow TV and would otherwise use up most of the glide.
	let started = 0;
	const step = () => {
		if (!started) started = Date.now() - FRAME_MS;
		const t = Math.min(1, (Date.now() - started) / duration);
		glide.at = from + distance * ease(t);
		node[offset] = glide.at;
		if (t < 1) glide.frame = window.requestAnimationFrame(step);
		else endGlide(axis, node, glide);
	};
	glides[axis].set(node, glide);
	moving.add(glide);
	// The start goes straight in, so a node the browser scrolled on focus is back where it was before
	// anything paints.
	node[offset] = from;
	glide.frame = window.requestAnimationFrame(step);
};

export const animateScrollTop = (node, target, duration) => animate(node, 'y', target, duration);

export const isGliding = (node, axis) => glides[axis].has(node);

const trackOf = (node) => {
	const kids = node.children;
	if (!kids) return null;
	for (let i = 0; i < kids.length; i++) {
		if (kids[i].hasAttribute && kids[i].hasAttribute(GLIDE_TRACK_ATTR)) return kids[i];
	}
	return null;
};

// How far a track is currently shifted on an axis by a slide still under way.
const trackShift = (track, axis) => {
	const p = props();
	if (!track.style[p.transform]) return 0;
	const computed = window.getComputedStyle(track);
	const value = computed[p.transform] || computed.transform;
	if (!value || value === 'none') return 0;
	const parts = value.slice(value.indexOf('(') + 1, -1).split(',').map(parseFloat);
	// matrix(a, b, c, d, tx, ty) or matrix3d(..., tx, ty, tz, 1)
	if (parts.length === 6) return axis === 'x' ? parts[4] : parts[5];
	if (parts.length === 16) return axis === 'x' ? parts[12] : parts[13];
	return 0;
};

/**
 * Lands the scroller on `target` at once, then slides its track from where the content showed
 * on screen to its new place with a CSS transition. Only the transform moves while the slide
 * runs, which the compositor can draw without the main thread.
 */
const slideTrack = (node, axis, track, target, start, duration) => {
	const {offset} = AXES[axis];
	const running = glides[axis].get(node);
	// What was on screen: the offset the scroller held, less whatever a slide under way still
	// has left to cover.
	const base = running ? running.target : (typeof start === 'number' ? start : node[offset]);
	const shown = base - trackShift(track, axis);
	if (running) endGlide(axis, node, running);
	const distance = target - shown;
	node[offset] = target;
	if (Math.abs(distance) < 1) {
		clearSlide(track);
		return;
	}
	const glide = {target, at: target, frame: 0, track};
	const shift = axis === 'x' ? `translate3d(${distance}px, 0, 0)` : `translate3d(0, ${distance}px, 0)`;
	const p = props();
	track.style[p.transition] = 'none';
	track.style[p.transform] = shift;
	// Reading layout commits the starting shift, so the transition runs from it.
	track.getBoundingClientRect();
	track.style[p.transition] = `${p.css} ${duration}ms ${TRACK_EASE}`;
	track.style[p.transform] = 'translate3d(0, 0, 0)';
	const done = () => {
		if (glides[axis].get(node) !== glide) return;
		clearSlide(track);
		endGlide(axis, node, glide);
	};
	// transitionend doesn't come for a slide that a newer one replaced or that the engine skipped,
	// so a timer closes it as well.
	glide.timer = window.setTimeout(done, duration + 60);
	glide.onEnd = (e) => {
		if (e.target === track) done();
	};
	glide.endEvent = p.end;
	track.addEventListener(p.end, glide.onEnd);
	// The browser scrolls a newly focused card into view by where it shows, and while the track is
	// shifted that is off by the shift, so it would scroll the rows past their place. The scroller
	// holds its target until the slide is over.
	glide.onScroll = () => {
		if (Math.abs(node[offset] - target) >= 1) node[offset] = target;
	};
	node.addEventListener('scroll', glide.onScroll);
	glides[axis].set(node, glide);
	moving.add(glide);
};

/**
 * Moves a scroller to `target` on an axis, gliding there unless Smooth Scrolling is off.
 * `start` is the offset the scroller showed before the browser's own focus scroll moved it, read in a focus
 * handler, so the move starts from what was on screen. `duration` and `ease` time the glide to match something
 * else moving with it, so a glide given an `ease` runs even with Smooth Scrolling off. Gives back the target,
 * kept within the scroller's range.
 */
export const glideScroll = (node, axis, target, start, {duration = GLIDE_MS, ease} = {}) => {
	const {offset, size, total} = AXES[axis];
	const clamped = Math.max(0, Math.min(target, node[total] - node[size]));
	const running = glides[axis].get(node);
	if (running && Math.abs(running.target - clamped) < 1) return clamped;
	if (!smooth && !ease) {
		stopScrollAnimation(node);
		node[offset] = clamped;
		return clamped;
	}
	if (glideMode === 'transform' && !ease) {
		const track = trackOf(node);
		if (track) {
			slideTrack(node, axis, track, clamped, start, duration === GLIDE_MS ? TRACK_GLIDE_MS : duration);
		} else {
			// Without a track to slide, a frame glide would cost the frames this mode avoids.
			stopScrollAnimation(node);
			node[offset] = clamped;
		}
		return clamped;
	}
	animate(node, axis, clamped, duration, start, ease);
	return clamped;
};

/**
 * Glides a row so the focused card sits where the row's first item sits at rest, which keeps focus at the leading
 * edge while the row moves under it. The last few cards can't scroll that far and keep what's left. `start` is as
 * for glideScroll.
 */
export const glideToCard = (scroller, card, start) =>
	glideScroll(scroller, 'x', card.offsetLeft - card.parentNode.firstElementChild.offsetLeft, start);

/**
 * Scrolls the focused element into view inside its container, on whichever axis
 * it has run past the edge. Goes straight on the scrolling element as its
 * onFocus handler. A container that only scrolls one way ignores the other,
 * since setting the offset it has no room for does nothing.
 *
 * @param {Object} e - the focus event, whose currentTarget is the scroller
 */
export const keepFocusInView = (e) => {
	if (pointerHover()) return;
	const container = e.currentTarget;
	const el = e.target;
	if (!container || !el || !el.getBoundingClientRect) return;
	const view = container.getBoundingClientRect();
	const row = el.getBoundingClientRect();
	if (row.top < view.top) {
		container.scrollTop -= (view.top - row.top) + SCROLL_PADDING;
	} else if (row.bottom > view.bottom) {
		container.scrollTop += (row.bottom - view.bottom) + SCROLL_PADDING;
	}
	if (row.left < view.left) {
		container.scrollLeft -= (view.left - row.left) + SCROLL_PADDING;
	} else if (row.right > view.right) {
		container.scrollLeft += (row.right - view.right) + SCROLL_PADDING;
	}
};
