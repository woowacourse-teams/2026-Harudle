export interface Note {
  // null은 쉼표다.
  readonly midi: number | null;
  // 16분음표 몇 개만큼 이어지는지
  readonly steps: number;
}

export interface Score {
  readonly stepsPerBar: number;
  readonly melody: readonly Note[];
  // 마디마다 첫 박에 작게 까는 화음의 뿌리음
  readonly bass: readonly number[];
}

export interface Strike {
  // 바퀴 시작부터 초
  readonly at: number;
  readonly frequency: number;
  readonly gain: number;
}

export interface Lap {
  readonly strikes: readonly Strike[];
  // 끝의 쉼까지 더한 한 바퀴 길이(초)
  readonly duration: number;
}

export interface Tempo {
  readonly dottedQuarterPerMinute: number;
  readonly restSeconds: number;
}

const C5 = 72;
const D5 = 74;
const E5 = 76;
const F5 = 77;
const G5 = 79;
const A5 = 81;
const B5 = 83;
const C6 = 84;
const D6 = 86;
const E6 = 88;
const F6 = 89;

const I = 60;
const IV = 65;
const V = 67;

const note = (midi: number | null, steps: number): Note => ({ midi, steps });

// 고요한 밤(Gruber, 1818). 위키백과 Silent Night 문서의 "Contemporary" 가락을 다장조 그대로, 오르골 음역에 맞춰 한 옥타브 올렸다.
export const SILENT_NIGHT: Score = {
  stepsPerBar: 12,
  // 한 줄이 한 마디다.
  // prettier-ignore
  melody: [
    note(G5, 3), note(A5, 1), note(G5, 2), note(E5, 6),
    note(G5, 3), note(A5, 1), note(G5, 2), note(E5, 6),
    note(D6, 4), note(D6, 2), note(B5, 6),
    note(C6, 4), note(C6, 2), note(G5, 6),
    note(A5, 4), note(A5, 2), note(C6, 3), note(B5, 1), note(A5, 2),
    note(G5, 3), note(A5, 1), note(G5, 2), note(E5, 6),
    note(A5, 4), note(A5, 2), note(C6, 3), note(B5, 1), note(A5, 2),
    note(G5, 3), note(A5, 1), note(G5, 2), note(E5, 6),
    note(D6, 4), note(D6, 2), note(F6, 3), note(D6, 1), note(B5, 2),
    note(C6, 6), note(E6, 4), note(null, 2),
    note(C6, 3), note(G5, 1), note(E5, 2), note(G5, 3), note(F5, 1), note(D5, 2),
    note(C5, 10), note(null, 2),
  ],
  bass: [I, I, V, I, IV, I, IV, I, V, I, I, I],
};

const MELODY_GAIN = 1;
const BASS_GAIN = 0.4;

export const frequencyOf = (midi: number): number =>
  440 * 2 ** ((midi - 69) / 12);

export const carolLap = (
  { stepsPerBar, melody, bass }: Score,
  { dottedQuarterPerMinute, restSeconds }: Tempo,
): Lap => {
  const stepSeconds = 60 / dottedQuarterPerMinute / 6;
  const strikes: Strike[] = bass.map((root, bar): Strike => ({
    at: bar * stepsPerBar * stepSeconds,
    frequency: frequencyOf(root),
    gain: BASS_GAIN,
  }));
  let step = 0;
  for (const { midi, steps } of melody) {
    if (midi !== null)
      strikes.push({
        at: step * stepSeconds,
        frequency: frequencyOf(midi),
        gain: MELODY_GAIN,
      });
    step += steps;
  }
  return {
    strikes: strikes.sort((a, b): number => a.at - b.at),
    duration: step * stepSeconds + restSeconds,
  };
};
