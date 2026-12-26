import RAPIER from '@dimforge/rapier3d-compat';
import { Game } from './core/Game';
import { preloadModels } from './gfx/ModelAssets';

const loading = document.getElementById('loading');
const statusLabel = document.querySelector<HTMLElement>('#loading span');
const progress = document.querySelector<HTMLProgressElement>('#loading progress');
function stage(label: string, completed?: number, total?: number): void {
  if (statusLabel) statusLabel.textContent = label;
  if (!progress) return;
  if (completed === undefined || !total) progress.removeAttribute('value');
  else {
    progress.max = total;
    progress.value = completed;
  }
}

async function boot(): Promise<void> {
  await Promise.all([
    RAPIER.init(),
    preloadModels((n, total) => stage(`正在加载模型与动作　${n} / ${total}`, n, total)),
  ]);
  stage('正在生成海岸与街区');
  await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
  const canvas = document.getElementById('game') as HTMLCanvasElement | null;
  if (!canvas) throw new Error('找不到游戏画布');
  const game = new Game(canvas);
  (window as unknown as { __game: Game }).__game = game;
  await game.start();
  requestAnimationFrame(() => loading?.remove());
}

boot().catch((err) => {
  console.error('[boot]', err);
  stage('启动失败，请检查网络和浏览器的 WebGL 2 支持。');
  progress?.remove();
  const retry = document.createElement('button');
  retry.textContent = '重新加载';
  retry.addEventListener('click', () => location.reload());
  loading?.append(retry);
});
