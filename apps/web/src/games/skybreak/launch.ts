import url from '@deshi/game/skybreak/skybreak.wasm?url';
import { launch } from './game.mjs';
import './style.css';

export async function start(root: HTMLElement) {
  const module = await WebAssembly.compileStreaming(fetch(url));
  launch(root, module, true);
}
