import RAPIER from '@dimforge/rapier3d-compat';
import { Game } from './core/Game';
import { preloadModels } from './gfx/ModelAssets';
import { TransferError } from './gfx/ModelTransfer';

const loading = document.getElementById('loading');
const statusLabel = document.querySelector<HTMLElement>('#loading .load-status');
const amount = document.querySelector<HTMLElement>('#loading .load-amount');
const progress = document.querySelector<HTMLProgressElement>('#loading progress');

function stage(label: string, value?: number, total?: number, detail = ''): void {
  if (statusLabel && statusLabel.textContent !== label) statusLabel.textContent = label;
  if (amount && amount.textContent !== detail) amount.textContent = detail;
  if (!progress) return;
  if (value === undefined || !total) progress.removeAttribute('value');
  else {
    progress.max = total;
    progress.value = value;
  }
}

function download(bytes: number, total: number, retrying: boolean): void {
  const mb = (n: number) => (n / 1e6).toFixed(2);
  stage(retrying ? '正在重连，补齐模型' : '下载城市与人物', bytes, total, mb(bytes) + ' / ' + mb(total) + ' MB');
}

async function boot(): Promise<void> {
  const physics = RAPIER.init();
  for (;;) {
    try {
      await Promise.all([
        physics,
        preloadModels((n, total) => stage('组装模型与动作', n, total, n + ' / ' + total), download),
      ]);
      break;
    } catch (err) {
      if (!(err instanceof TransferError) || !loading || !statusLabel) throw err;
      statusLabel.textContent = '网络中断，已保留下载进度';
      const button = document.createElement('button');
      button.textContent = '继续下载';
      loading.append(button);
      await new Promise<void>(resolve => button.addEventListener('click', () => resolve(), { once: true }));
      button.remove();
    }
  }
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
