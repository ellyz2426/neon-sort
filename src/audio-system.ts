import { createSystem, World } from '@iwsdk/core';
import { GameSystem } from './game-system';

export class AudioSystem extends createSystem({}) {
  world!: World;
  game!: GameSystem;
  ctx: AudioContext | null = null;
  started = false;

  init() {
    this.world = (this as any).getWorld();
    this.game = this.world.getSystem(GameSystem)!;
  }

  ensureAudio() {
    if (this.ctx) return;
    try {
      this.ctx = new AudioContext();
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine'; osc.frequency.value = 55; gain.gain.value = 0.04;
      osc.connect(gain); gain.connect(this.ctx.destination); osc.start();
    } catch {}
  }

  tone(freq: number, dur: number, type: OscillatorType = 'sine', vol = 0.15) {
    if (!this.ctx) return;
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = type; o.frequency.value = freq; g.gain.value = vol;
    g.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + dur);
    o.connect(g); g.connect(this.ctx.destination); o.start(); o.stop(this.ctx.currentTime + dur);
  }

  update() {
    if (!this.started && this.game.state !== 'menu') { this.ensureAudio(); this.started = true; }
    if (this.game.audioPour) { this.game.audioPour = false; this.tone(440,0.15); setTimeout(() => this.tone(554,0.12), 60); setTimeout(() => this.tone(660,0.10), 120); }
    if (this.game.audioSelect) { this.game.audioSelect = false; this.tone(880,0.08,'square',0.06); }
    if (this.game.audioError) { this.game.audioError = false; this.tone(150,0.2,'sawtooth',0.1); }
    if (this.game.audioWin) { this.game.audioWin = false; [523,659,784,1047].forEach((f,i) => setTimeout(() => this.tone(f,0.3), i*120)); }
    if (this.game.audioLose) { this.game.audioLose = false; this.tone(300,0.3,'sawtooth',0.1); setTimeout(() => this.tone(200,0.4,'sawtooth',0.08), 200); }
    if (this.game.audioUndo) { this.game.audioUndo = false; this.tone(600,0.08,'triangle',0.08); setTimeout(() => this.tone(400,0.08,'triangle',0.06), 60); }
    if (this.game.audioClick) { this.game.audioClick = false; this.tone(1200,0.04,'square',0.04); }
    if (this.game.audioAchievement) { this.game.audioAchievement = false; [784,988,1175,1568].forEach((f,i) => setTimeout(() => this.tone(f,0.2), i*80)); }
  }
}
