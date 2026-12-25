import {render, screen} from '@testing-library/react';
import QualityChips, {qualityBadges} from './QualityChips';

// The CLI ships a second copy of React, so the components' JSX goes through the copy under test.
// Children written side by side arrive as an array, and are spread so React doesn't ask for keys.
jest.mock('react/jsx-dev-runtime', () => {
	const React = require('react');
	return {
		Fragment: React.Fragment,
		jsxDEV: (type, {children, ...props}, key, isStaticChildren) => {
			const config = key === undefined ? props : {...props, key};
			if (children === undefined) return React.createElement(type, config);
			return isStaticChildren ? React.createElement(type, config, ...children) : React.createElement(type, config, children);
		}
	};
});


describe('QualityChips', () => {
	test('the version this TV plays, with the count of the others', () => {
		render(<QualityChips value={{state: 'library', chips: [{kind: 'resolution', label: '4K'}, {kind: 'picture', label: 'Dolby Vision'}], others: 2}} />);
		expect(screen.getByTestId('quality-chips').textContent).toBe('4KDolby Vision+2 versões');
	});

	test('searching, then what it could arrive in', () => {
		const {rerender} = render(<QualityChips value={{state: 'searching', chips: [], others: 0}} />);
		expect(screen.getByTestId('quality-searching').textContent).toBe('Procurando versões');
		rerender(<QualityChips value={{state: 'available', chips: [{kind: 'resolution', label: '4K'}, {kind: 'picture', label: 'HDR10+'}], others: 0}} />);
		expect(screen.getByTestId('quality-chips').textContent).toBe('Disponível em4KHDR10+');
	});

	test('nothing to show leaves no space', () => {
		const {container} = render(<QualityChips value={{state: 'none', chips: [], others: 0}} />);
		expect(container.innerHTML).toBe('');
	});

	test('badges for a detail screen of a film outside the library', () => {
		expect(qualityBadges({state: 'searching'})).toHaveLength(1);
		const ready = qualityBadges({state: 'available', chips: [{kind: 'resolution', label: '4K'}, {kind: 'picture', label: 'HDR10+'}]});
		expect(ready.map((b) => b.label)).toEqual(['Disponível em', '4K', 'HDR10+']);
		expect(ready[2].className).toContain('goldChip');
		expect(qualityBadges({state: 'none', chips: []})).toEqual([]);
	});
});
