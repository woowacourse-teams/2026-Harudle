import { carolLap, frequencyOf, SILENT_NIGHT, type Strike } from './carol';

export type SoundEffect = 'place' | 'sent' | 'unseal';

export interface VillageSound {
  /** 누른 순간에 부른다. 처음 부를 때 AudioContext를 만든다. */
  play(effect: SoundEffect): void;
  setCarol(on: boolean): void;
  dispose(): void;
}

const CAROL = carolLap(SILENT_NIGHT, {
  dottedQuarterPerMinute: 46,
  restSeconds: 3.5,
});
const CAROL_GAIN = 0.25;
const EFFECT_GAIN = 0.45;
const FADE_SECONDS = 0.3;
const LAP_LEAD_SECONDS = 2;
const TICK_MS = 500;
const ATTACK_SECONDS = 0.003;
// 지수 감쇠는 0에 닿지 못하므로 들리지 않는 크기까지 내린 뒤 멈춘다.
const SILENT = 0.0001;

interface Overtone {
  readonly ratio: number;
  readonly level: number;
  // 음 전체 감쇠 시간 중 이 배음이 울리는 몫
  readonly decay: number;
}

const TINE: readonly Overtone[] = [
  { ratio: 1, level: 1, decay: 1 },
  { ratio: 2, level: 0.2, decay: 0.6 },
  // 오르골 빗살의 높은 배음은 정수배에서 살짝 어긋나 있어 금속성 반짝임을 낸다.
  { ratio: 5.04, level: 0.06, decay: 0.25 },
];
const BELL: readonly Overtone[] = [
  { ratio: 1, level: 1, decay: 1 },
  { ratio: 2.76, level: 0.35, decay: 0.6 },
  { ratio: 5.4, level: 0.15, decay: 0.35 },
];
const CAROL_DECAY_SECONDS = 1.6;

const ring = (
  ctx: BaseAudioContext,
  destination: AudioNode,
  overtones: readonly Overtone[],
  { at, frequency, gain }: Strike,
  decaySeconds: number,
): void => {
  for (const { ratio, level, decay } of overtones) {
    const hz = frequency * ratio;
    if (hz >= ctx.sampleRate / 2) continue;
    const end = at + decaySeconds * decay;
    const oscillator = ctx.createOscillator();
    oscillator.frequency.value = hz;
    const envelope = ctx.createGain();
    envelope.gain.setValueAtTime(0, at);
    envelope.gain.linearRampToValueAtTime(gain * level, at + ATTACK_SECONDS);
    envelope.gain.exponentialRampToValueAtTime(SILENT, end);
    oscillator.connect(envelope).connect(destination);
    oscillator.start(at);
    oscillator.stop(end + 0.02);
  }
};

interface Hiss {
  readonly at: number;
  readonly seconds: number;
  readonly gain: number;
  readonly fromHz: number;
  readonly toHz: number;
}

const hiss = (
  ctx: BaseAudioContext,
  destination: AudioNode,
  { at, seconds, gain, fromHz, toHz }: Hiss,
): void => {
  const length = Math.ceil(seconds * ctx.sampleRate);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const samples = buffer.getChannelData(0);
  for (let i = 0; i < length; i += 1) samples[i] = Math.random() * 2 - 1;
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.Q.value = 1.2;
  filter.frequency.setValueAtTime(fromHz, at);
  filter.frequency.exponentialRampToValueAtTime(toHz, at + seconds);
  const envelope = ctx.createGain();
  envelope.gain.setValueAtTime(0, at);
  envelope.gain.linearRampToValueAtTime(gain, at + 0.002);
  envelope.gain.exponentialRampToValueAtTime(SILENT, at + seconds);
  source.connect(filter).connect(envelope).connect(destination);
  source.start(at);
};

// 종이가 바닥에 닿는 낮은 톡. 음높이가 빠르게 떨어져야 북이 아니라 톡으로 들린다.
const thump = (
  ctx: BaseAudioContext,
  destination: AudioNode,
  at: number,
): void => {
  const end = at + 0.1;
  const oscillator = ctx.createOscillator();
  oscillator.frequency.setValueAtTime(210, at);
  oscillator.frequency.exponentialRampToValueAtTime(90, at + 0.08);
  const envelope = ctx.createGain();
  envelope.gain.setValueAtTime(0, at);
  envelope.gain.linearRampToValueAtTime(0.7, at + 0.002);
  envelope.gain.exponentialRampToValueAtTime(SILENT, end);
  oscillator.connect(envelope).connect(destination);
  oscillator.start(at);
  oscillator.stop(end + 0.01);
};

type Voice = (
  ctx: BaseAudioContext,
  destination: AudioNode,
  at: number,
) => void;

const EFFECTS: Record<SoundEffect, Voice> = {
  place: (ctx, destination, at): void => {
    hiss(ctx, destination, {
      at,
      seconds: 0.05,
      gain: 0.3,
      fromHz: 2600,
      toHz: 1400,
    });
    thump(ctx, destination, at);
  },
  sent: (ctx, destination, at): void => {
    [91, 95, 98].forEach((midi, index): void =>
      ring(
        ctx,
        destination,
        BELL,
        { at: at + index * 0.12, frequency: frequencyOf(midi), gain: 0.5 },
        0.5,
      ),
    );
  },
  unseal: (ctx, destination, at): void => {
    hiss(ctx, destination, {
      at,
      seconds: 0.16,
      gain: 0.4,
      fromHz: 800,
      toHz: 3200,
    });
    [84, 88, 91, 96].forEach((midi, index): void =>
      ring(
        ctx,
        destination,
        TINE,
        {
          at: at + 0.2 + index * 0.12,
          frequency: frequencyOf(midi),
          gain: 0.7,
        },
        0.6,
      ),
    );
  },
};

export const scheduleEffect = (
  ctx: BaseAudioContext,
  destination: AudioNode,
  effect: SoundEffect,
  at: number,
): void => EFFECTS[effect](ctx, destination, at);

/** 한 바퀴를 startAt부터 예약하고 끝의 쉼까지 더한 길이(초)를 돌려준다. */
export const scheduleCarolLap = (
  ctx: BaseAudioContext,
  destination: AudioNode,
  startAt: number,
): number => {
  for (const strike of CAROL.strikes)
    ring(
      ctx,
      destination,
      TINE,
      { ...strike, at: startAt + strike.at },
      CAROL_DECAY_SECONDS,
    );
  return CAROL.duration;
};

// 작은 방에서 울리는 느낌만 내는 피드백 딜레이 하나
const createRoom = (
  ctx: BaseAudioContext,
  destination: AudioNode,
): AudioNode => {
  const input = ctx.createGain();
  const delay = ctx.createDelay(1);
  delay.delayTime.value = 0.23;
  const tone = ctx.createBiquadFilter();
  tone.type = 'lowpass';
  tone.frequency.value = 2400;
  const feedback = ctx.createGain();
  feedback.gain.value = 0.3;
  const wet = ctx.createGain();
  wet.gain.value = 0.2;
  input.connect(destination);
  input.connect(delay).connect(tone).connect(feedback).connect(delay);
  tone.connect(wet).connect(destination);
  return input;
};

type AudioSessionType = 'auto' | 'playback' | 'ambient';

// 가정: iOS 사파리는 'ambient'면 무음 스위치를 따르고 'playback'이면 켜 둔 캐롤을 무음 스위치와 상관없이 낸다. 실제 기기에서 확인하지 못했다.
const setAudioSession = (type: AudioSessionType): void => {
  if (!('audioSession' in navigator)) return;
  const session = navigator.audioSession;
  if (typeof session === 'object' && session !== null && 'type' in session)
    session.type = type;
};

const createAudioContext = (): AudioContext | null => {
  if (typeof AudioContext === 'undefined') return null;
  try {
    return new AudioContext({ latencyHint: 'interactive' });
  } catch {
    return null;
  }
};

interface Output {
  readonly ctx: AudioContext;
  readonly room: AudioNode;
  readonly effects: GainNode;
}

interface CarolRun {
  readonly bus: GainNode;
  readonly timer: ReturnType<typeof setInterval>;
}

const ignore = (): void => {};

export const createVillageSound = (): VillageSound => {
  let output: Output | null = null;
  let carol: CarolRun | null = null;
  let disposed = false;
  const fades = new Set<ReturnType<typeof setTimeout>>();

  const onVisibility = (): void => {
    if (!output) return;
    if (document.hidden) void output.ctx.suspend().catch(ignore);
    else if (carol) void output.ctx.resume().catch(ignore);
  };

  // 모바일은 누른 순간에만 소리를 풀어 주므로 부를 때마다 resume한다.
  const open = (): Output | null => {
    if (disposed) return null;
    if (!output) {
      const ctx = createAudioContext();
      if (!ctx) return null;
      const room = createRoom(ctx, ctx.destination);
      const effects = ctx.createGain();
      effects.gain.value = EFFECT_GAIN;
      effects.connect(room);
      output = { ctx, room, effects };
      document.addEventListener('visibilitychange', onVisibility);
    }
    if (!document.hidden) void output.ctx.resume().catch(ignore);
    return output;
  };

  const startCarol = ({ ctx, room }: Output): CarolRun => {
    const now = ctx.currentTime;
    const bus = ctx.createGain();
    bus.gain.setValueAtTime(0, now);
    bus.gain.linearRampToValueAtTime(CAROL_GAIN, now + FADE_SECONDS);
    bus.connect(room);
    // 일시 정지된 동안 멈추는 ctx.currentTime으로 예약해야 돌아와도 박자가 어긋나지 않는다.
    let nextLapAt = now + 0.05;
    nextLapAt += scheduleCarolLap(ctx, bus, nextLapAt);
    const timer = setInterval((): void => {
      if (ctx.currentTime < nextLapAt - LAP_LEAD_SECONDS) return;
      nextLapAt += scheduleCarolLap(ctx, bus, nextLapAt);
    }, TICK_MS);
    return { bus, timer };
  };

  const stopCarol = (ctx: AudioContext, { bus, timer }: CarolRun): void => {
    clearInterval(timer);
    const now = ctx.currentTime;
    bus.gain.cancelScheduledValues(now);
    bus.gain.setValueAtTime(bus.gain.value, now);
    bus.gain.linearRampToValueAtTime(0, now + FADE_SECONDS);
    // 이미 예약한 바퀴는 끝까지 울리므로 페이드가 끝나면 줄을 끊는다.
    const fade = setTimeout(
      (): void => {
        fades.delete(fade);
        bus.disconnect();
      },
      FADE_SECONDS * 1000 + 100,
    );
    fades.add(fade);
  };

  return {
    play(effect): void {
      const opened = open();
      if (opened)
        scheduleEffect(
          opened.ctx,
          opened.effects,
          effect,
          opened.ctx.currentTime,
        );
    },
    setCarol(on): void {
      if (disposed) return;
      setAudioSession(on ? 'playback' : 'ambient');
      if (!on) {
        if (output && carol) stopCarol(output.ctx, carol);
        carol = null;
        return;
      }
      const opened = open();
      if (opened && !carol) carol = startCarol(opened);
    },
    dispose(): void {
      if (disposed) return;
      disposed = true;
      if (carol) clearInterval(carol.timer);
      carol = null;
      fades.forEach(clearTimeout);
      fades.clear();
      document.removeEventListener('visibilitychange', onVisibility);
      if (output) void output.ctx.close().catch(ignore);
      output = null;
      setAudioSession('auto');
    },
  };
};
