import { describe, expect, it, jest } from '@jest/globals';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import Fab from './Fab';

jest.mock('../scene/engine/village', () => ({
  paperRedUrl: (): string => '',
}));

const world = {
  shootPhoto: (): HTMLCanvasElement => document.createElement('canvas'),
  wind: (): boolean => true,
  nextView: (): 0 => 0,
};

const fab = (carolOn: boolean, onToggleCarol: () => void = () => {}) => (
  <Fab
    world={world}
    onSay={(): void => {}}
    carolOn={carolOn}
    onToggleCarol={onToggleCarol}
  />
);

describe('오르골 캐롤 단추', () => {
  it('꺼져 있으면 눌리지 않은 단추, 켜져 있으면 눌린 단추로 보인다', () => {
    const { rerender } = render(fab(false));
    const carol = screen.getByRole('button', { name: '오르골 캐롤' });
    expect(carol).toHaveAttribute('aria-pressed', 'false');

    rerender(fab(true));
    expect(carol).toHaveAttribute('aria-pressed', 'true');
  });

  it('누르면 캐롤을 켜고 끄는 요청을 한 번 보낸다', async () => {
    const onToggleCarol = jest.fn<() => void>();
    render(fab(false, onToggleCarol));

    await userEvent.click(screen.getByRole('button', { name: '오르골 캐롤' }));

    expect(onToggleCarol).toHaveBeenCalledTimes(1);
  });
});
