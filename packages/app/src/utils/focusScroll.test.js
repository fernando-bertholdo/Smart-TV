import {GLIDE_TRACK_ATTR, cubicBezier, glideScroll, glideToCard, isGliding, setGlideMode, setSmoothScrolling, stopScrollAnimation, whenStill} from './focusScroll';

jest.mock('@enact/spotlight', () => ({getPointerMode: () => false}));

// A scroller 1000 wide over 3000 of content, its view starting at 0 on screen.
const lane = (scrollLeft = 0) => {
	const node = document.createElement('div');
	Object.defineProperty(node, 'clientWidth', {value: 1000});
	Object.defineProperty(node, 'scrollWidth', {value: 3000});
	node.scrollLeft = scrollLeft;
	return node;
};

// Cards side by side in one row, each at its own offset.
const cardsAt = (...lefts) => {
	const items = document.createElement('div');
	return lefts.map((left) => {
		const card = document.createElement('div');
		Object.defineProperty(card, 'offsetLeft', {value: left});
		items.appendChild(card);
		return card;
	});
};

describe('focus glides', () => {
	let frames;
	let now;

	beforeEach(() => {
		frames = [];
		now = 0;
		jest.spyOn(Date, 'now').mockImplementation(() => now);
		jest.spyOn(window, 'requestAnimationFrame').mockImplementation((fn) => frames.push(fn));
		jest.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {});
	});

	const runFor = (ms) => {
		now += ms;
		const due = frames;
		frames = [];
		due.forEach((fn) => fn());
	};

	afterEach(() => {
		// Glides are tracked across the module, so each test lets its own run out.
		for (let i = 0; i < 10 && frames.length; i++) runFor(1000);
		jest.restoreAllMocks();
		setSmoothScrolling(true);
	});

	it('jumps with Smooth Scrolling off, unless the glide keeps step with something else moving', () => {
		setSmoothScrolling(false);
		const node = lane();
		expect(glideScroll(node, 'x', 400)).toBe(400);
		expect(node.scrollLeft).toBe(400);
		expect(frames).toHaveLength(0);

		const timed = lane();
		glideScroll(timed, 'x', 400, 0, {duration: 180, ease: (t) => t});
		expect(timed.scrollLeft).toBe(0);
		expect(frames).toHaveLength(1);
	});

	it('glides from where the lane was before the focus scroll, and lands on the target', () => {
		const node = lane(0);
		// The browser's own focus scroll has already moved the lane.
		node.scrollLeft = 300;
		glideScroll(node, 'x', 500, 0);
		expect(node.scrollLeft).toBe(0);
		runFor(110);
		expect(node.scrollLeft).toBeGreaterThan(0);
		expect(node.scrollLeft).toBeLessThan(500);
		runFor(300);
		expect(node.scrollLeft).toBe(500);
	});

	it("starts the clock on the first frame, so a slow one doesn't use up the glide", () => {
		const node = lane(0);
		glideScroll(node, 'x', 500, 0);
		expect(node.scrollLeft).toBe(0);
		// The frame that paints the focus change takes 150 ms.
		runFor(150);
		expect(node.scrollLeft).toBeGreaterThan(0);
		expect(node.scrollLeft).toBeLessThan(200);
	});

	it('keeps the target inside the lane', () => {
		expect(glideScroll(lane(), 'x', 5000)).toBe(2000);
		expect(glideScroll(lane(), 'x', -50)).toBe(0);
	});

	it('parks the focused card where the first one sits, until the row runs out', () => {
		const cards = cardsAt(60, 280, 500, 2900);
		expect(glideToCard(lane(0), cards[0], 0)).toBe(0);
		expect(glideToCard(lane(0), cards[2], 0)).toBe(440);
		expect(glideToCard(lane(0), cards[3], 0)).toBe(2000);
	});

	it('follows a CSS curve, so a glide keeps step with a transition on it', () => {
		const linear = cubicBezier(0, 0, 1, 1);
		[0, 0.25, 0.5, 0.8, 1].forEach((x) => expect(linear(x)).toBeCloseTo(x, 4));

		// The modern cards' ease-in-out: symmetric about the middle, slow at both ends.
		const card = cubicBezier(0.65, 0, 0.35, 1);
		expect(card(0.5)).toBeCloseTo(0.5, 4);
		expect(card(0.2) + card(0.8)).toBeCloseTo(1, 4);
		expect(card(0.1)).toBeLessThan(0.05);
		let previous = 0;
		for (let x = 0.05; x <= 1; x += 0.05) {
			expect(card(x)).toBeGreaterThanOrEqual(previous);
			previous = card(x);
		}
	});

	it('holds work back until every glide has finished', () => {
		const idle = jest.fn();
		whenStill(idle);
		expect(idle).toHaveBeenCalled();

		glideScroll(lane(0), 'x', 500, 0);
		const held = jest.fn();
		whenStill(held);
		runFor(100);
		expect(held).not.toHaveBeenCalled();
		runFor(300);
		runFor(16);
		expect(held).toHaveBeenCalled();
	});
});

describe('track slides', () => {
	// A lane whose content sits in a track the glide can slide.
	const tracked = (scrollLeft = 0) => {
		const node = lane(scrollLeft);
		const track = document.createElement('div');
		track.setAttribute(GLIDE_TRACK_ATTR, '');
		node.appendChild(track);
		return {node, track};
	};

	beforeEach(() => {
		jest.useFakeTimers();
		setGlideMode('transform');
	});

	afterEach(() => {
		jest.runOnlyPendingTimers();
		jest.useRealTimers();
		setGlideMode('frames');
		setSmoothScrolling(true);
	});

	it('lands the lane at once and slides the track from where the content showed', () => {
		const {node, track} = tracked(0);
		// The browser's own focus scroll has already moved the lane.
		node.scrollLeft = 300;
		expect(glideScroll(node, 'x', 500, 0)).toBe(500);
		expect(node.scrollLeft).toBe(500);
		// The content still shows where it was and transitions back to rest.
		expect(track.style.transform).toBe('translate3d(0, 0, 0)');
		expect(track.style.transition).toMatch(/^transform 200ms/);
		expect(isGliding(node, 'x')).toBe(true);
	});

	it('holds the lane on its target when the browser scrolls a focused card into view mid-slide', () => {
		const {node} = tracked(0);
		glideScroll(node, 'x', 500, 0);
		// The browser places the newly focused card by where it shows, still shifted by the slide.
		node.scrollLeft = 840;
		node.dispatchEvent(new Event('scroll'));
		expect(node.scrollLeft).toBe(500);
		jest.advanceTimersByTime(300);
		// Once the slide is over, the lane scrolls freely again.
		node.scrollLeft = 700;
		node.dispatchEvent(new Event('scroll'));
		expect(node.scrollLeft).toBe(700);
	});

	it('clears the slide once it has run, so the track keeps its own style', () => {
		const {node, track} = tracked(0);
		glideScroll(node, 'x', 400, 0);
		const idle = jest.fn();
		whenStill(idle);
		jest.advanceTimersByTime(300);
		expect(track.style.transform).toBe('');
		expect(track.style.transition).toBe('');
		expect(isGliding(node, 'x')).toBe(false);
	});

	it('slides rows on the vertical axis too', () => {
		const node = document.createElement('div');
		Object.defineProperty(node, 'clientHeight', {value: 800});
		Object.defineProperty(node, 'scrollHeight', {value: 4000});
		const track = document.createElement('div');
		track.setAttribute(GLIDE_TRACK_ATTR, '');
		node.appendChild(track);
		glideScroll(node, 'y', 600, 0);
		expect(node.scrollTop).toBe(600);
		expect(isGliding(node, 'y')).toBe(true);
	});

	it('jumps where the scroller has no track, rather than gliding frame by frame', () => {
		const node = lane(0);
		glideScroll(node, 'x', 400, 0);
		expect(node.scrollLeft).toBe(400);
		expect(isGliding(node, 'x')).toBe(false);
	});

	it('jumps with Smooth Scrolling off', () => {
		setSmoothScrolling(false);
		const {node, track} = tracked(0);
		glideScroll(node, 'x', 400, 0);
		expect(node.scrollLeft).toBe(400);
		expect(track.style.transform).toBe('');
	});

	it('stopping puts the track straight back at rest', () => {
		const {node, track} = tracked(0);
		glideScroll(node, 'x', 400, 0);
		stopScrollAnimation(node);
		expect(track.style.transform).toBe('');
		expect(isGliding(node, 'x')).toBe(false);
	});
});
