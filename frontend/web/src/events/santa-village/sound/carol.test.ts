import { describe, expect, it } from '@jest/globals';
import { carolLap, SILENT_NIGHT } from './carol';

const TEMPO = { dottedQuarterPerMinute: 46, restSeconds: 3.5 };
const BAR_SECONDS = (2 * 60) / 46;

describe('오르골 고요한 밤 한 바퀴', () => {
  it('가락 46음과 마디마다 하나씩 까는 낮은 음 12개를 친다', () => {
    expect(carolLap({ ...SILENT_NIGHT, bass: [] }, TEMPO).strikes).toHaveLength(
      46,
    );
    expect(carolLap(SILENT_NIGHT, TEMPO).strikes).toHaveLength(46 + 12);
  });

  it('한 바퀴는 6/8박자 12마디에 끝의 쉼을 더한 길이다', () => {
    expect(carolLap(SILENT_NIGHT, TEMPO).duration).toBeCloseTo(
      12 * BAR_SECONDS + 3.5,
      6,
    );
  });

  it('음은 시간 순서대로 나오고 한 바퀴 안에서 끝난다', () => {
    const { strikes, duration } = carolLap(SILENT_NIGHT, TEMPO);
    const times = strikes.map(({ at }) => at);
    expect(times).toEqual([...times].sort((a, b): number => a - b));
    expect(times[0]).toBe(0);
    expect(times[times.length - 1]).toBeLessThan(duration);
  });

  it('첫 여섯 음은 솔 라 솔 미 솔 라를 오르골 음역(5옥타브)으로 낸다', () => {
    const frequencies = carolLap({ ...SILENT_NIGHT, bass: [] }, TEMPO)
      .strikes.slice(0, 6)
      .map(({ frequency }) => frequency);
    [783.99, 880, 783.99, 659.26, 783.99, 880].forEach(
      (expected, index): void =>
        expect(frequencies[index]).toBeCloseTo(expected, 1),
    );
  });

  it('첫 마디는 점8분, 16분, 8분, 점4분음표 길이로 이어진다', () => {
    const sixteenth = BAR_SECONDS / 12;
    const times = carolLap({ ...SILENT_NIGHT, bass: [] }, TEMPO)
      .strikes.slice(0, 5)
      .map(({ at }) => at / sixteenth);
    [0, 3, 4, 6, 12].forEach((expected, index): void =>
      expect(times[index]).toBeCloseTo(expected, 6),
    );
  });
});
