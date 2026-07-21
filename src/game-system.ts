import {
  createSystem,
  World,
  Entity,
  CylinderGeometry,
  Mesh,
  MeshStandardMaterial,
  MeshBasicMaterial,
  Color,
  Group,
  TorusGeometry,
  DoubleSide,
  BoxGeometry,
  RayInteractable,
  Pressed,
  InputComponent,
  PanelUI,
} from '@iwsdk/core';

export type GameMode = 'classic' | 'speed' | 'zen' | 'challenge';
export type GameState = 'menu' | 'playing' | 'paused' | 'won' | 'levelselect' | 'settings' | 'achievements' | 'tutorial';
export type Difficulty = 'easy' | 'medium' | 'hard';

interface TubeData {
  layers: number[];
  capacity: number;
  group: Group;
  hitEntity: Entity;
}

interface LevelConfig { numColors: number; layersPerColor: number; extraTubes: number; }

export const NEON_COLORS: Record<string, number[][]> = {
  cyan: [[0x00ffff,0x00cccc],[0xff00ff,0xcc00cc],[0x00ff44,0x00cc33],[0xff8800,0xcc6600],[0xffff00,0xcccc00],[0xff0044,0xcc0033],[0x4488ff,0x3366cc],[0xaa00ff,0x8800cc],[0xff4488,0xcc3366],[0x00ff88,0x00cc66]],
  green: [[0x44ff88,0x33cc66],[0xff4488,0xcc3366],[0x4488ff,0x3366cc],[0xffaa00,0xcc8800],[0xddff00,0xaacc00],[0xff2244,0xcc1133],[0x00ddff,0x00aacc],[0xcc44ff,0x9933cc],[0xff6644,0xcc5533],[0x22ffaa,0x11cc88]],
  magenta: [[0xff44ff,0xcc33cc],[0x44ffff,0x33cccc],[0xffff44,0xcccc33],[0x44ff44,0x33cc33],[0xff4444,0xcc3333],[0x4444ff,0x3333cc],[0xff8844,0xcc6633],[0xaa44ff,0x8833cc],[0x44ffaa,0x33cc88],[0xff44aa,0xcc3388]],
  gold: [[0xffcc00,0xccaa00],[0x00ccff,0x00aacc],[0xff4400,0xcc3300],[0x44ff00,0x33cc00],[0xcc00ff,0xaa00cc],[0xff0066,0xcc0055],[0x00ff99,0x00cc77],[0x6644ff,0x5533cc],[0xff6688,0xcc5566],[0x88ff44,0x66cc33]],
};

const DIFF_CONFIGS: Record<Difficulty, LevelConfig> = {
  easy: { numColors: 4, layersPerColor: 4, extraTubes: 2 },
  medium: { numColors: 6, layersPerColor: 4, extraTubes: 2 },
  hard: { numColors: 8, layersPerColor: 4, extraTubes: 2 },
};

export const ACHIEVEMENTS = [
  { id: 'first_sort', name: 'First Sort', desc: 'Complete your first puzzle' },
  { id: 'easy_clear', name: 'Easy Does It', desc: 'Complete an Easy puzzle' },
  { id: 'medium_clear', name: 'Getting Harder', desc: 'Complete a Medium puzzle' },
  { id: 'hard_clear', name: 'Sort Master', desc: 'Complete a Hard puzzle' },
  { id: 'speed_win', name: 'Speed Sorter', desc: 'Win a Speed mode game' },
  { id: 'zen_clear', name: 'Zen Master', desc: 'Complete a Zen mode puzzle' },
  { id: 'challenge_win', name: 'Challenge Accepted', desc: 'Win a Challenge mode game' },
  { id: 'no_undo', name: 'No Take Backs', desc: 'Complete without using undo' },
  { id: 'under_20', name: 'Efficient Sorter', desc: 'Complete in under 20 moves' },
  { id: 'under_10', name: 'Minimal Moves', desc: 'Complete in under 10 moves' },
  { id: 'streak_3', name: 'Hat Trick', desc: 'Win 3 puzzles in a row' },
  { id: 'streak_5', name: 'On Fire', desc: 'Win 5 puzzles in a row' },
  { id: 'streak_10', name: 'Unstoppable', desc: 'Win 10 puzzles in a row' },
  { id: 'fast_30', name: 'Quick Thinker', desc: 'Complete in under 30 seconds' },
  { id: 'fast_15', name: 'Lightning Sort', desc: 'Complete in under 15 seconds' },
  { id: 'all_easy', name: 'Easy Sweep', desc: 'Complete all 5 Easy levels' },
  { id: 'all_medium', name: 'Medium Sweep', desc: 'Complete all 5 Medium levels' },
  { id: 'all_hard', name: 'Hard Sweep', desc: 'Complete all 5 Hard levels' },
  { id: 'total_50', name: 'Sorting Addict', desc: 'Complete 50 total puzzles' },
  { id: 'all_modes', name: 'Well Rounded', desc: 'Win in all 4 game modes' },
];

export interface SaveData { bestMoves: Record<string,number>; bestTimes: Record<string,number>; achievements: Record<string,boolean>; colorScheme: string; }

export function loadSave(): SaveData {
  try { const r = localStorage.getItem('neon-sort-save'); if (r) return JSON.parse(r); } catch {}
  return { bestMoves: {}, bestTimes: {}, achievements: {}, colorScheme: 'cyan' };
}
export function saveSave(d: SaveData) { try { localStorage.setItem('neon-sort-save', JSON.stringify(d)); } catch {} }

export class GameSystem extends createSystem({
  interactive: { required: [RayInteractable] },
  pressed: { required: [Pressed, RayInteractable] },
}) {
  world!: World;
  panelEntities: Record<string, Entity> = {};
  panelPositions: Record<string, [number,number,number]> = {};

  state: GameState = 'menu';
  mode: GameMode = 'classic';
  difficulty: Difficulty = 'easy';
  level = 1;
  tubes: TubeData[] = [];
  selectedTube = -1;
  moves = 0;
  undoUsed = false;
  moveHistory: { from: number; to: number; count: number }[] = [];
  timer = 0;
  moveLimit = 0;
  winStreak = 0;
  totalWins = 0;
  modesWon = new Set<string>();
  save: SaveData = loadSave();
  colorPalette: number[][] = [];

  R = 0.12; H = 0.8; LH = 0.16; SP = 0.45; TY = 0.8; TZ = -1.8;
  selGlow = 0;
  table: Mesh | null = null;
  input!: any;

  audioPour = false; audioSelect = false; audioError = false; audioWin = false;
  audioLose = false; audioUndo = false; audioClick = false; audioAchievement = false;
  stickHeld = false;

  setRefs(refs: { world: World; panelEntities: Record<string,Entity>; panelPositions: Record<string,[number,number,number]> }) {
    this.world = refs.world;
    this.panelEntities = refs.panelEntities;
    this.panelPositions = refs.panelPositions;
    this.input = (this.world as any).input;
    this.colorPalette = NEON_COLORS[this.save.colorScheme] || NEON_COLORS['cyan'];
    this.buildTable();
  }

  setColorScheme(s: string) {
    this.save.colorScheme = s;
    this.colorPalette = NEON_COLORS[s] || NEON_COLORS['cyan'];
    saveSave(this.save);
    if (this.tubes.length > 0) this.refreshVisuals();
  }

  buildTable() {
    if (this.table) this.world.scene.remove(this.table);
    const geo = new BoxGeometry(6, 0.06, 1.2);
    const mat = new MeshStandardMaterial({ color: 0x0a0a1a, emissive: new Color('#050510'), emissiveIntensity: 0.3, metalness: 0.8, roughness: 0.3 });
    this.table = new Mesh(geo, mat);
    this.table.position.set(0, this.TY - 0.03, this.TZ);
    this.world.scene.add(this.table);
  }

  generatePuzzle() {
    this.clearTubes();
    const cfg = DIFF_CONFIGS[this.difficulty];
    const total = cfg.numColors + cfg.extraTubes;
    const pool: number[] = [];
    for (let c = 0; c < cfg.numColors; c++) for (let l = 0; l < cfg.layersPerColor; l++) pool.push(c);
    for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
    let pi = 0;
    for (let t = 0; t < total; t++) {
      const layers: number[] = [];
      if (t < cfg.numColors) for (let l = 0; l < cfg.layersPerColor; l++) layers.push(pool[pi++]);
      this.createTube(t, total, layers, cfg.layersPerColor);
    }
    if (this.isSolved()) { this.generatePuzzle(); return; }
    this.moves = 0; this.undoUsed = false; this.moveHistory = []; this.timer = 0; this.selectedTube = -1;
    this.moveLimit = this.mode === 'challenge' ? cfg.numColors * cfg.layersPerColor * 2 : 0;
  }

  createTube(idx: number, total: number, layers: number[], cap: number) {
    const g = new Group();
    const tw = (total - 1) * this.SP;
    g.position.set(-tw / 2 + idx * this.SP, this.TY, this.TZ);

    const tg = new CylinderGeometry(this.R, this.R, this.H, 16, 1, true);
    const tm = new MeshStandardMaterial({ color: 0x88ccff, emissive: new Color('#112244'), emissiveIntensity: 0.3, transparent: true, opacity: 0.2, side: DoubleSide });
    const tb = new Mesh(tg, tm); tb.position.y = this.H / 2; g.add(tb);

    const cg = new CylinderGeometry(this.R, this.R, 0.02, 16);
    const cm = new MeshStandardMaterial({ color: 0x88ccff, emissive: new Color('#223355'), emissiveIntensity: 0.4, transparent: true, opacity: 0.4 });
    const cp = new Mesh(cg, cm); cp.position.y = 0.01; g.add(cp);

    const rg = new TorusGeometry(this.R, 0.008, 8, 16);
    const rm = new MeshStandardMaterial({ color: 0x88ccff, emissive: new Color('#44aaff'), emissiveIntensity: 0.6, transparent: true, opacity: 0.5 });
    const ri = new Mesh(rg, rm); ri.rotation.x = Math.PI / 2; ri.position.y = this.H; g.add(ri);

    this.addLayers(g, layers);
    this.world.scene.add(g);

    // Hit target mesh for ray interaction
    const hg = new CylinderGeometry(this.R + 0.04, this.R + 0.04, this.H + 0.1, 16);
    const hm = new Mesh(hg, new MeshBasicMaterial({ visible: false }));
    hm.position.set(g.position.x, g.position.y + this.H / 2, g.position.z);
    hm.userData = { tubeIdx: idx };
    this.world.scene.add(hm);
    const he = this.world.createTransformEntity(hm);
    he.addComponent(RayInteractable);

    this.tubes.push({ layers: [...layers], capacity: cap, group: g, hitEntity: he });
  }

  addLayers(g: Group, layers: number[]) {
    while (g.children.length > 3) g.remove(g.children[g.children.length - 1]);
    for (let i = 0; i < layers.length; i++) {
      const c = this.colorPalette[layers[i]] || [0xffffff, 0xcccccc];
      const lg = new CylinderGeometry(this.R - 0.01, this.R - 0.01, this.LH - 0.005, 16);
      const lm = new MeshStandardMaterial({ color: c[0], emissive: new Color(c[0]), emissiveIntensity: 0.6, transparent: true, opacity: 0.85 });
      const lx = new Mesh(lg, lm); lx.position.y = 0.02 + i * this.LH + this.LH / 2; g.add(lx);
    }
  }

  refreshVisuals() {
    for (let t = 0; t < this.tubes.length; t++) {
      const tube = this.tubes[t];
      this.addLayers(tube.group, tube.layers);
      const tb = tube.group.children[0] as Mesh;
      const mat = tb.material as MeshStandardMaterial;
      if (t === this.selectedTube) {
        mat.emissive.setHex(0x005588); mat.emissiveIntensity = 0.8; mat.opacity = 0.35;
        tube.group.position.y = this.TY + 0.08;
      } else {
        mat.emissive.setHex(0x112244); mat.emissiveIntensity = 0.3; mat.opacity = 0.2;
        tube.group.position.y = this.TY;
      }
    }
  }

  clearTubes() {
    for (const tube of this.tubes) {
      this.world.scene.remove(tube.group);
      if (tube.hitEntity.object3D) this.world.scene.remove(tube.hitEntity.object3D);
      tube.hitEntity.destroy();
    }
    this.tubes = [];
  }

  canPour(fi: number, ti: number): { ok: boolean; count: number } {
    if (fi === ti) return { ok: false, count: 0 };
    const f = this.tubes[fi], t = this.tubes[ti];
    if (!f || !t || f.layers.length === 0) return { ok: false, count: 0 };
    if (t.layers.length >= t.capacity) return { ok: false, count: 0 };
    const tc = f.layers[f.layers.length - 1];
    if (t.layers.length > 0 && t.layers[t.layers.length - 1] !== tc) return { ok: false, count: 0 };
    let c = 0;
    for (let i = f.layers.length - 1; i >= 0; i--) { if (f.layers[i] === tc) c++; else break; }
    return { ok: true, count: Math.min(c, t.capacity - t.layers.length) };
  }

  executePour(fi: number, ti: number) {
    const { ok, count } = this.canPour(fi, ti);
    if (!ok || count === 0) return;
    const f = this.tubes[fi], t = this.tubes[ti];
    const col = f.layers[f.layers.length - 1];
    for (let i = 0; i < count; i++) { f.layers.pop(); t.layers.push(col); }
    this.moveHistory.push({ from: fi, to: ti, count });
    this.moves++; this.selectedTube = -1; this.refreshVisuals(); this.audioPour = true;
    if (this.isSolved()) this.onWin();
    else if (this.mode === 'challenge' && this.moveLimit > 0 && this.moves >= this.moveLimit) this.onLose();
  }

  undoMove() {
    if (this.moveHistory.length === 0) return;
    const last = this.moveHistory.pop()!;
    const f = this.tubes[last.to], t = this.tubes[last.from];
    for (let i = 0; i < last.count; i++) { const c = f.layers.pop(); if (c !== undefined) t.layers.push(c); }
    this.moves++; this.undoUsed = true; this.selectedTube = -1; this.refreshVisuals(); this.audioUndo = true;
  }

  isSolved(): boolean {
    for (const t of this.tubes) {
      if (t.layers.length === 0) continue;
      if (t.layers.length !== t.capacity) return false;
      if (!t.layers.every(c => c === t.layers[0])) return false;
    }
    return true;
  }

  onWin() {
    this.state = 'won'; this.winStreak++; this.totalWins++; this.audioWin = true;
    const key = `${this.mode}-${this.difficulty}-${this.level}`;
    if (!this.save.bestMoves[key] || this.moves < this.save.bestMoves[key]) this.save.bestMoves[key] = this.moves;
    if (!this.save.bestTimes[key] || this.timer < this.save.bestTimes[key]) this.save.bestTimes[key] = this.timer;
    this.modesWon.add(this.mode);
    this.checkAch('first_sort');
    if (this.difficulty === 'easy') this.checkAch('easy_clear');
    if (this.difficulty === 'medium') this.checkAch('medium_clear');
    if (this.difficulty === 'hard') this.checkAch('hard_clear');
    if (this.mode === 'speed') this.checkAch('speed_win');
    if (this.mode === 'zen') this.checkAch('zen_clear');
    if (this.mode === 'challenge') this.checkAch('challenge_win');
    if (!this.undoUsed) this.checkAch('no_undo');
    if (this.moves < 20) this.checkAch('under_20');
    if (this.moves < 10) this.checkAch('under_10');
    if (this.winStreak >= 3) this.checkAch('streak_3');
    if (this.winStreak >= 5) this.checkAch('streak_5');
    if (this.winStreak >= 10) this.checkAch('streak_10');
    if (this.timer < 30) this.checkAch('fast_30');
    if (this.timer < 15) this.checkAch('fast_15');
    if (this.modesWon.size >= 4) this.checkAch('all_modes');
    if (this.totalWins >= 50) this.checkAch('total_50');
    for (const d of ['easy','medium','hard'] as Difficulty[]) {
      let all = true;
      for (let l = 1; l <= 5; l++) if (!this.save.bestMoves[`${this.mode}-${d}-${l}`]) { all = false; break; }
      if (all) this.checkAch(`all_${d}`);
    }
    saveSave(this.save);
    this.onStateChange?.();
  }

  onLose() { this.state = 'won'; this.winStreak = 0; this.audioLose = true; this.onStateChange?.(); }

  checkAch(id: string) {
    if (!this.save.achievements[id]) { this.save.achievements[id] = true; this.audioAchievement = true; saveSave(this.save); }
  }

  getStars(): number {
    const cfg = DIFF_CONFIGS[this.difficulty];
    const ratio = this.moves / (cfg.numColors * 2);
    if (ratio <= 1.5) return 3; if (ratio <= 2.5) return 2; return 1;
  }

  handleTubeClick(idx: number) {
    if (this.state !== 'playing') return;
    if (this.selectedTube === -1) {
      if (this.tubes[idx].layers.length > 0) { this.selectedTube = idx; this.refreshVisuals(); this.audioSelect = true; }
    } else if (this.selectedTube === idx) {
      this.selectedTube = -1; this.refreshVisuals(); this.audioClick = true;
    } else {
      if (this.canPour(this.selectedTube, idx).ok) this.executePour(this.selectedTube, idx);
      else if (this.tubes[idx].layers.length > 0) { this.selectedTube = idx; this.refreshVisuals(); this.audioSelect = true; }
      else this.audioError = true;
    }
  }

  startGame(mode: GameMode, difficulty: Difficulty, level: number) {
    this.mode = mode; this.difficulty = difficulty; this.level = level;
    this.state = 'playing'; this.generatePuzzle(); this.onStateChange?.();
  }

  onStateChange: (() => void) | null = null;

  update(delta: number) {
    if (this.state === 'playing') {
      if (this.mode !== 'zen') this.timer += delta;
      if (this.mode === 'speed' && this.timer >= 120) { this.onLose(); return; }

      // Keyboard
      const kb = this.input?.keyboard;
      if (kb) {
        if (kb.getKeyDown('ArrowLeft') || kb.getKeyDown('KeyA')) {
          this.selectedTube = this.selectedTube === -1 ? this.tubes.length - 1 : (this.selectedTube - 1 + this.tubes.length) % this.tubes.length;
          this.refreshVisuals(); this.audioSelect = true;
        }
        if (kb.getKeyDown('ArrowRight') || kb.getKeyDown('KeyD')) {
          this.selectedTube = this.selectedTube === -1 ? 0 : (this.selectedTube + 1) % this.tubes.length;
          this.refreshVisuals(); this.audioSelect = true;
        }
        if (kb.getKeyDown('Space') || kb.getKeyDown('Enter')) {
          // Space/Enter: if tube selected and no target, pour to first valid empty
        }
        if (kb.getKeyDown('KeyU') || kb.getKeyDown('KeyZ')) this.undoMove();
        if (kb.getKeyDown('KeyR')) this.startGame(this.mode, this.difficulty, this.level);
        if (kb.getKeyDown('Escape')) { this.state = 'paused'; this.onStateChange?.(); }
      }

      // XR controllers
      const right = this.input?.xr?.gamepads?.right;
      const left = this.input?.xr?.gamepads?.left;
      const stick = right?.getAxesValues(InputComponent.Thumbstick) || left?.getAxesValues(InputComponent.Thumbstick);
      if (stick && Math.abs(stick.x) > 0.7) {
        if (!this.stickHeld) {
          this.stickHeld = true;
          const dir = stick.x > 0 ? 1 : -1;
          this.selectedTube = this.selectedTube === -1 ? (dir > 0 ? 0 : this.tubes.length - 1) : (this.selectedTube + dir + this.tubes.length) % this.tubes.length;
          this.refreshVisuals(); this.audioSelect = true;
        }
      } else this.stickHeld = false;
      if (right?.getButtonDown(InputComponent.A_Button) || left?.getButtonDown(InputComponent.X_Button)) {
        // A/X = confirm
      }
      if (right?.getButtonDown(InputComponent.B_Button) || left?.getButtonDown(InputComponent.Y_Button)) {
        this.state = 'paused'; this.onStateChange?.();
      }

      // Ray interaction
      for (const entity of this.queries.pressed.entities) {
        if (!entity.hasComponent(Pressed)) continue;
        const obj = entity.object3D;
        if (obj?.userData?.tubeIdx !== undefined) {
          this.handleTubeClick(obj.userData.tubeIdx as number);
        }
      }

      // Animate selection glow
      this.selGlow += delta * 3;
      if (this.selectedTube >= 0 && this.selectedTube < this.tubes.length) {
        const mat = (this.tubes[this.selectedTube].group.children[0] as Mesh).material as MeshStandardMaterial;
        mat.emissiveIntensity = 0.5 + 0.3 * Math.sin(this.selGlow);
      }
    } else if (this.state === 'paused') {
      const kb = this.input?.keyboard;
      if (kb?.getKeyDown('Escape')) { this.state = 'playing'; this.onStateChange?.(); }
    }
  }
}
