/**
 * 音效系统：全部用 Web Audio API 即时合成（无外部音频文件，离线可用）。
 * 音效可通过设置单独关闭（AudioManager.setEnabled）。
 */
export type SoundName =
  | 'click'
  | 'select'
  | 'swap'
  | 'invalid'
  | 'match'
  | 'clear'
  | 'bond'
  | 'reaction'
  | 'electric'
  | 'nuclear'
  | 'chain'
  | 'unlock'
  | 'levelComplete'
  | 'fail'
  | 'lab';

interface Tone {
  freq: number;
  /** 起始时间（秒） */
  at: number;
  dur: number;
  type: OscillatorType;
  gain: number;
  slideTo?: number;
}

const RECIPES: Record<SoundName, Tone[]> = {
  click: [{ freq: 560, at: 0, dur: 0.05, type: 'sine', gain: 0.1 }],
  select: [{ freq: 720, at: 0, dur: 0.06, type: 'sine', gain: 0.12 }],
  swap: [
    { freq: 460, at: 0, dur: 0.06, type: 'triangle', gain: 0.14, slideTo: 560 },
    { freq: 700, at: 0.075, dur: 0.06, type: 'sine', gain: 0.1 }
  ],
  invalid: [
    { freq: 200, at: 0, dur: 0.11, type: 'sawtooth', gain: 0.08, slideTo: 150 },
    { freq: 160, at: 0.1, dur: 0.11, type: 'sawtooth', gain: 0.07, slideTo: 120 }
  ],
  match: [
    { freq: 660, at: 0, dur: 0.12, type: 'triangle', gain: 0.16 },
    { freq: 880, at: 0.07, dur: 0.14, type: 'triangle', gain: 0.14 }
  ],
  clear: [
    { freq: 920, at: 0, dur: 0.15, type: 'sine', gain: 0.12, slideTo: 380 },
    { freq: 1380, at: 0.02, dur: 0.1, type: 'triangle', gain: 0.07, slideTo: 620 }
  ],
  bond: [
    { freq: 587.33, at: 0, dur: 0.1, type: 'triangle', gain: 0.13 },
    { freq: 783.99, at: 0.06, dur: 0.12, type: 'triangle', gain: 0.14 },
    { freq: 1046.5, at: 0.12, dur: 0.2, type: 'sine', gain: 0.13 }
  ],
  reaction: [
    { freq: 523.25, at: 0, dur: 0.16, type: 'sine', gain: 0.16 },
    { freq: 659.25, at: 0.07, dur: 0.16, type: 'sine', gain: 0.16 },
    { freq: 783.99, at: 0.14, dur: 0.18, type: 'sine', gain: 0.16 },
    { freq: 1046.5, at: 0.21, dur: 0.26, type: 'triangle', gain: 0.15 }
  ],
  electric: [
    { freq: 1800, at: 0, dur: 0.05, type: 'sawtooth', gain: 0.1, slideTo: 400 },
    { freq: 2400, at: 0.05, dur: 0.05, type: 'square', gain: 0.07, slideTo: 600 },
    { freq: 1500, at: 0.11, dur: 0.07, type: 'sawtooth', gain: 0.1, slideTo: 260 },
    { freq: 2100, at: 0.18, dur: 0.12, type: 'triangle', gain: 0.09, slideTo: 500 }
  ],
  nuclear: [
    { freq: 80, at: 0, dur: 0.6, type: 'sawtooth', gain: 0.18, slideTo: 32 },
    { freq: 140, at: 0.02, dur: 0.5, type: 'triangle', gain: 0.14, slideTo: 48 },
    { freq: 520, at: 0.05, dur: 0.7, type: 'sine', gain: 0.08, slideTo: 120 },
    { freq: 1300, at: 0.1, dur: 0.35, type: 'sine', gain: 0.05, slideTo: 300 }
  ],
  chain: [
    { freq: 659.25, at: 0, dur: 0.1, type: 'triangle', gain: 0.16 },
    { freq: 880, at: 0.055, dur: 0.1, type: 'triangle', gain: 0.16 },
    { freq: 1174.66, at: 0.11, dur: 0.11, type: 'triangle', gain: 0.16 },
    { freq: 1567.98, at: 0.17, dur: 0.2, type: 'sine', gain: 0.16 },
    { freq: 2093, at: 0.22, dur: 0.22, type: 'sine', gain: 0.08 }
  ],
  unlock: [
    { freq: 783.99, at: 0, dur: 0.12, type: 'sine', gain: 0.15 },
    { freq: 987.77, at: 0.08, dur: 0.12, type: 'sine', gain: 0.15 },
    { freq: 1318.51, at: 0.16, dur: 0.24, type: 'triangle', gain: 0.14 },
    { freq: 1975.53, at: 0.24, dur: 0.2, type: 'sine', gain: 0.07 }
  ],
  levelComplete: [
    { freq: 523.25, at: 0, dur: 0.18, type: 'triangle', gain: 0.16 },
    { freq: 659.25, at: 0.12, dur: 0.18, type: 'triangle', gain: 0.16 },
    { freq: 783.99, at: 0.24, dur: 0.18, type: 'triangle', gain: 0.16 },
    { freq: 1046.5, at: 0.36, dur: 0.5, type: 'sine', gain: 0.17 },
    { freq: 1318.51, at: 0.46, dur: 0.4, type: 'sine', gain: 0.1 }
  ],
  fail: [
    { freq: 392, at: 0, dur: 0.2, type: 'triangle', gain: 0.14 },
    { freq: 329.63, at: 0.16, dur: 0.22, type: 'triangle', gain: 0.14 },
    { freq: 261.63, at: 0.34, dur: 0.36, type: 'sine', gain: 0.14 }
  ],
  lab: [
    { freq: 392, at: 0, dur: 0.12, type: 'sine', gain: 0.12, slideTo: 523 },
    { freq: 783.99, at: 0.09, dur: 0.16, type: 'sine', gain: 0.1 }
  ]
};

export class AudioManager {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private enabled: boolean;

  constructor(enabled = true) {
    this.enabled = enabled;
  }

  get isEnabled(): boolean {
    return this.enabled;
  }

  setEnabled(value: boolean): void {
    this.enabled = value;
    if (value) this.unlock();
  }

  /** 需要在用户手势后调用以解锁浏览器音频策略 */
  unlock(): void {
    if (!this.enabled) return;
    try {
      if (!this.ctx) {
        const Ctor: typeof AudioContext | undefined =
          window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!Ctor) return;
        this.ctx = new Ctor();
        this.master = this.ctx.createGain();
        this.master.gain.value = 0.32;
        this.master.connect(this.ctx.destination);
      }
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume().catch(() => undefined);
      }
    } catch {
      this.ctx = null;
      this.master = null;
    }
  }

  play(name: SoundName): void {
    if (!this.enabled) return;
    this.unlock();
    const ctx = this.ctx;
    const master = this.master;
    if (!ctx || !master) return;
    try {
      const recipe = RECIPES[name];
      const now = ctx.currentTime + 0.012;
      for (const tone of recipe) {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = tone.type;
        const start = now + tone.at;
        const end = start + tone.dur;
        osc.frequency.setValueAtTime(tone.freq, start);
        if (tone.slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, tone.slideTo), end);
        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.exponentialRampToValueAtTime(tone.gain, start + 0.014);
        gain.gain.exponentialRampToValueAtTime(0.0001, end);
        osc.connect(gain);
        gain.connect(master);
        osc.start(start);
        osc.stop(end + 0.03);
      }
    } catch {
      /* 音效失败不影响游戏运行 */
    }
  }
}
