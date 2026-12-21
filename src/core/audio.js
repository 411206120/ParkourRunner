// 音效與背景音樂：全部用 Web Audio API 即時合成，不需要任何音檔。
// 瀏覽器要求使用者互動後才能播音，因此由 main.js 在點擊／按鍵時呼叫 unlock()。

const BASS = [
  110, 110, 130.81, 110, 98, 98, 116.54, 98,
  87.31, 87.31, 110, 87.31, 82.41, 82.41, 98, 82.41,
];
const ARP = [
  440, 523.25, 659.25, 523.25, 392, 493.88, 587.33, 493.88,
  349.23, 440, 523.25, 440, 329.63, 392, 493.88, 392,
];
const BPM = 112;

export class AudioManager {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.muted = false;
    this.noiseBuffer = null;
    this.musicTimer = null;
    this.musicStep = 0;
    this.nextNoteTime = 0;
  }

  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.9;
      this.master.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  setMuted(muted) {
    this.muted = muted === true;
    if (this.ctx && this.master) {
      this.master.gain.setTargetAtTime(this.muted ? 0 : 0.9, this.ctx.currentTime, 0.02);
    }
  }

  // ---------- 基本合成器 ----------
  tone({ freq, endFreq = freq, dur = 0.15, type = 'sine', gain = 0.08, delay = 0 }) {
    if (!this.ctx) return;
    const t0 = this.ctx.currentTime + Math.max(0, delay);
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (endFreq !== freq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(1, endFreq), t0 + dur);
    }
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(gain, t0 + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g);
    g.connect(this.master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.04);
  }

  getNoiseBuffer() {
    if (!this.noiseBuffer) {
      const length = Math.floor(this.ctx.sampleRate * 1);
      const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
      this.noiseBuffer = buffer;
    }
    return this.noiseBuffer;
  }

  noise({ dur = 0.2, gain = 0.08, freq = 1200, endFreq = null, type = 'lowpass', delay = 0 }) {
    if (!this.ctx) return;
    const t0 = this.ctx.currentTime + Math.max(0, delay);
    const src = this.ctx.createBufferSource();
    src.buffer = this.getNoiseBuffer();
    const filter = this.ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.setValueAtTime(freq, t0);
    if (endFreq) filter.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t0 + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(gain, t0 + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(filter);
    filter.connect(g);
    g.connect(this.master);
    src.start(t0);
    src.stop(t0 + dur + 0.04);
  }

  // ---------- 音效 ----------
  play(name) {
    if (!this.ctx || this.muted) return;
    switch (name) {
      case 'jump':
        this.tone({ freq: 300, endFreq: 640, dur: 0.16, type: 'triangle', gain: 0.1 });
        break;
      case 'doubleJump':
        this.tone({ freq: 520, endFreq: 1080, dur: 0.17, type: 'triangle', gain: 0.1 });
        this.tone({ freq: 780, endFreq: 1560, dur: 0.12, type: 'sine', gain: 0.04, delay: 0.02 });
        break;
      case 'land':
        this.tone({ freq: 150, endFreq: 70, dur: 0.08, type: 'sine', gain: 0.09 });
        break;
      case 'coin':
        this.tone({ freq: 1046, dur: 0.07, type: 'square', gain: 0.035 });
        this.tone({ freq: 1568, dur: 0.14, type: 'square', gain: 0.035, delay: 0.06 });
        break;
      case 'shield':
        [523.25, 659.25, 783.99, 1046.5].forEach((freq, i) =>
          this.tone({ freq, dur: 0.14, type: 'triangle', gain: 0.075, delay: i * 0.06 }),
        );
        break;
      case 'magnet':
        [392, 523.25, 659.25, 880].forEach((freq, i) =>
          this.tone({ freq, endFreq: freq * 1.12, dur: 0.12, type: 'sine', gain: 0.07, delay: i * 0.055 }),
        );
        break;
      case 'star':
        [659.25, 830.61, 987.77, 1318.51].forEach((freq, i) =>
          this.tone({ freq, dur: 0.13, type: 'triangle', gain: 0.07, delay: i * 0.05 }),
        );
        this.tone({ freq: 1975.5, dur: 0.2, type: 'sine', gain: 0.035, delay: 0.22 });
        break;
      case 'slow':
        this.tone({ freq: 560, endFreq: 250, dur: 0.5, type: 'sine', gain: 0.08 });
        this.noise({ dur: 0.34, gain: 0.035, freq: 900, endFreq: 280 });
        break;
      case 'spring':
        // 彈簧鞋：低→高快速滑音，像「啵」一聲往上彈
        this.tone({ freq: 240, endFreq: 780, dur: 0.18, type: 'sine', gain: 0.095 });
        this.tone({ freq: 480, endFreq: 1320, dur: 0.14, type: 'triangle', gain: 0.04, delay: 0.05 });
        break;
      case 'double':
        // 雙倍金幣：四個上行高音，像金幣連彈兩次
        [1046.5, 1318.51, 1568, 2093].forEach((freq, i) =>
          this.tone({ freq, dur: 0.1, type: 'square', gain: 0.03, delay: i * 0.045 }),
        );
        break;
      case 'dash':
        // 衝刺暴走：噴射低→高掃頻＋高頻氣流
        this.tone({ freq: 180, endFreq: 920, dur: 0.34, type: 'sawtooth', gain: 0.07 });
        this.noise({ dur: 0.42, gain: 0.06, freq: 600, endFreq: 2600, type: 'bandpass' });
        break;
      case 'fever':
        // 金幣狂熱：快速上行五聲音階
        [523.25, 659.25, 783.99, 1046.5, 1318.51].forEach((freq, i) =>
          this.tone({ freq, dur: 0.11, type: 'triangle', gain: 0.06, delay: i * 0.045 }),
        );
        break;
      case 'graze':
        // 極限閃避：短促明亮的「咻」聲
        this.noise({ dur: 0.09, gain: 0.045, freq: 2400, endFreq: 5200, type: 'highpass' });
        this.tone({ freq: 1568, endFreq: 2349, dur: 0.08, type: 'sine', gain: 0.045 });
        break;
      case 'revive':
        // 復活：上行大三和弦＋柔和閃光，像重新站起來
        [392, 523.25, 659.25, 1046.5].forEach((freq, i) =>
          this.tone({ freq, dur: 0.22, type: 'triangle', gain: 0.07, delay: i * 0.07 }),
        );
        this.noise({ dur: 0.3, gain: 0.03, freq: 3200, endFreq: 6800, type: 'highpass' });
        break;
      case 'buy':
        // 商店購買：「叮噹」收銀音
        this.tone({ freq: 1318.5, dur: 0.09, type: 'square', gain: 0.035 });
        this.tone({ freq: 1760, dur: 0.16, type: 'triangle', gain: 0.07, delay: 0.07 });
        this.tone({ freq: 2637, dur: 0.12, type: 'sine', gain: 0.03, delay: 0.09 });
        break;
      case 'feather':
        // 不死鳥之羽（撿取）：三連上行清亮琶音＋一點羽毛沙沙聲
        [587.33, 783.99, 1046.5].forEach((freq, i) =>
          this.tone({ freq, dur: 0.13, type: 'triangle', gain: 0.07, delay: i * 0.055 }),
        );
        this.tone({ freq: 1568, dur: 0.18, type: 'sine', gain: 0.03, delay: 0.17 });
        this.noise({ dur: 0.16, gain: 0.025, freq: 4200, endFreq: 7000, type: 'highpass' });
        break;
      case 'phoenix':
        // 不死鳥重生：火焰掃頻＋上行大調和弦
        this.noise({ dur: 0.42, gain: 0.06, freq: 320, endFreq: 2800, type: 'bandpass' });
        [392, 523.25, 659.25, 783.99, 1046.5].forEach((freq, i) =>
          this.tone({ freq, dur: 0.24, type: 'triangle', gain: 0.07, delay: 0.03 + i * 0.065 }),
        );
        this.tone({ freq: 1568, dur: 0.3, type: 'sine', gain: 0.035, delay: 0.34 });
        break;
      case 'lava':
        // 岩漿燙傷：低沉嘶嘶聲＋往下滑的悶響
        this.noise({ dur: 0.34, gain: 0.095, freq: 1500, endFreq: 260 });
        this.tone({ freq: 130, endFreq: 52, dur: 0.32, type: 'sawtooth', gain: 0.075 });
        break;
      case 'storm':
        // 雷電觸電：高頻劈啪＋急速下墜的電流聲
        this.noise({ dur: 0.1, gain: 0.06, freq: 3200, endFreq: 900, type: 'bandpass' });
        this.tone({ freq: 1400, endFreq: 210, dur: 0.16, type: 'square', gain: 0.045 });
        this.tone({ freq: 90, endFreq: 55, dur: 0.22, type: 'sawtooth', gain: 0.06, delay: 0.03 });
        break;
      case 'smash':
        this.noise({ dur: 0.16, gain: 0.09, freq: 1900, endFreq: 320 });
        this.tone({ freq: 230, endFreq: 85, dur: 0.14, type: 'square', gain: 0.055 });
        break;
      case 'combo':
        this.tone({ freq: 880, endFreq: 1320, dur: 0.12, type: 'triangle', gain: 0.06 });
        this.tone({ freq: 1318.5, dur: 0.12, type: 'triangle', gain: 0.05, delay: 0.07 });
        break;
      case 'zone':
        [392, 493.88, 587.33].forEach((freq, i) =>
          this.tone({ freq, dur: 0.55, type: 'sine', gain: 0.05, delay: i * 0.07 }),
        );
        break;
      case 'flipCeiling':
        this.tone({ freq: 280, endFreq: 760, dur: 0.2, type: 'sine', gain: 0.075 });
        this.noise({ dur: 0.12, gain: 0.03, freq: 1400, type: 'highpass' });
        break;
      case 'flatten':
        this.tone({ freq: 230, endFreq: 90, dur: 0.13, type: 'sine', gain: 0.085 });
        this.noise({ dur: 0.16, gain: 0.05, freq: 600, endFreq: 160 });
        break;
      case 'shieldBreak':
        this.noise({ dur: 0.3, gain: 0.1, freq: 2400, endFreq: 500, type: 'bandpass' });
        this.tone({ freq: 640, endFreq: 130, dur: 0.32, type: 'sawtooth', gain: 0.06 });
        break;
      case 'hit':
        this.noise({ dur: 0.36, gain: 0.14, freq: 1400, endFreq: 160 });
        this.tone({ freq: 190, endFreq: 45, dur: 0.42, type: 'sawtooth', gain: 0.1 });
        break;
      case 'gameover':
        [392, 329.63, 261.63, 196].forEach((freq, i) =>
          this.tone({ freq, dur: 0.24, type: 'triangle', gain: 0.075, delay: 0.1 + i * 0.17 }),
        );
        break;
      case 'bait':
        // 第十版：誘惑金幣——帶點危險感的紅金雙音（急促高音＋不協和裝飾）
        this.tone({ freq: 1174.66, dur: 0.09, type: 'triangle', gain: 0.075 });
        this.tone({ freq: 1480, dur: 0.1, type: 'triangle', gain: 0.065, delay: 0.07 });
        this.tone({ freq: 1760, dur: 0.16, type: 'square', gain: 0.022, delay: 0.14 });
        this.noise({ dur: 0.14, gain: 0.025, freq: 3600, endFreq: 5200, type: 'highpass' });
        break;
      case 'coinRain':
        // 第十版：金幣雨——一連串從天而降的清脆金幣叮咚
        [1046.5, 1318.51, 1567.98, 2093, 1567.98, 2093, 2637.02].forEach((freq, i) =>
          this.tone({ freq, dur: 0.11, type: 'sine', gain: 0.05, delay: i * 0.065 }),
        );
        this.noise({ dur: 0.5, gain: 0.02, freq: 5000, endFreq: 7000, type: 'highpass' });
        break;
      case 'chest':
        // 第十版：寶箱——木蓋彈開的悶響＋上行大三和弦＋金粉閃光
        this.tone({ freq: 180, endFreq: 90, dur: 0.12, type: 'sine', gain: 0.07 });
        [523.25, 659.25, 783.99, 1046.5].forEach((freq, i) =>
          this.tone({ freq, dur: 0.24, type: 'triangle', gain: 0.065, delay: 0.05 + i * 0.055 }),
        );
        this.noise({ dur: 0.3, gain: 0.03, freq: 4200, endFreq: 6800, type: 'highpass' });
        break;
      case 'tunnelEnter':
        // 第十版：進入寶藏地道——往下鑽的滑音＋亮晶晶的上行琶音
        this.noise({ dur: 0.36, gain: 0.06, freq: 320, endFreq: 1800, type: 'bandpass' });
        this.tone({ freq: 784, endFreq: 294, dur: 0.28, type: 'sine', gain: 0.055 });
        [587.33, 783.99, 987.77, 1174.66].forEach((freq, i) =>
          this.tone({ freq, dur: 0.16, type: 'triangle', gain: 0.05, delay: 0.12 + i * 0.055 }),
        );
        break;
      case 'tunnelExit':
        // 第十版：地道出口——明亮的上行掃頻＋三和弦
        this.noise({ dur: 0.34, gain: 0.055, freq: 600, endFreq: 3600, type: 'bandpass' });
        this.tone({ freq: 330, endFreq: 990, dur: 0.26, type: 'triangle', gain: 0.055 });
        [659.25, 880, 1318.51].forEach((freq, i) =>
          this.tone({ freq, dur: 0.22, type: 'triangle', gain: 0.06, delay: 0.1 + i * 0.06 }),
        );
        break;
      case 'start':
        [392, 523.25, 659.25, 783.99].forEach((freq, i) =>
          this.tone({ freq, dur: 0.13, type: 'triangle', gain: 0.065, delay: i * 0.07 }),
        );
        break;
      case 'ui':
        this.tone({ freq: 660, dur: 0.06, type: 'triangle', gain: 0.04 });
        break;
      default:
        break;
    }
  }

  // ---------- 背景音樂（簡單 Synthwave 循環） ----------
  startMusic() {
    if (!this.ctx || this.musicTimer) return;
    this.musicStep = 0;
    this.nextNoteTime = this.ctx.currentTime + 0.08;
    this._scheduleMusic();
    this.musicTimer = setInterval(() => this._scheduleMusic(), 100);
  }

  _scheduleMusic() {
    if (!this.ctx) return;
    const stepDur = 60 / BPM / 2; // 八分音符
    while (this.nextNoteTime < this.ctx.currentTime + 0.3) {
      const delay = Math.max(0, this.nextNoteTime - this.ctx.currentTime);
      const i = this.musicStep % 16;
      this.tone({ freq: BASS[i], dur: stepDur * 0.85, type: 'triangle', gain: 0.055, delay });
      this.tone({ freq: ARP[i], dur: stepDur * 0.55, type: 'square', gain: 0.016, delay });
      if (i % 4 === 2) {
        this.noise({ dur: 0.04, gain: 0.02, freq: 7000, type: 'highpass', delay });
      }
      this.nextNoteTime += stepDur;
      this.musicStep += 1;
    }
  }

  stopMusic() {
    if (this.musicTimer) clearInterval(this.musicTimer);
    this.musicTimer = null;
  }
}
