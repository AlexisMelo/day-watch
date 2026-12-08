import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { openUrl } from '@tauri-apps/plugin-opener';
import { saveWindowState, StateFlags } from '@tauri-apps/plugin-window-state';
import { createDemoBackend } from './demo';
import type { AppConfig, FeedResult, TodoItem } from './types';

/** Tout ce que l'interface demande à la partie native. Une version « démo » existe pour le navigateur. */
export interface Backend {
  readonly demo: boolean;
  getConfig(): Promise<AppConfig>;
  saveConfig(config: AppConfig): Promise<AppConfig>;
  setAlwaysOnTop(value: boolean): Promise<AppConfig>;
  syncFeed(id: string): Promise<FeedResult>;
  testFeed(url: string): Promise<string>;
  openSettings(): Promise<void>;
  getTodos(): Promise<TodoItem[]>;
  /** Enregistre toute la liste à faire et la renvoie telle qu'enregistrée. */
  saveTodos(items: TodoItem[]): Promise<TodoItem[]>;
  openUrl(url: string): Promise<void>;
  closeWindow(): Promise<void>;
  onConfigChanged(handler: (config: AppConfig) => void): Promise<() => void>;
  onRefreshRequested(handler: () => void): Promise<() => void>;
  startDragging(): void;
  startResizing(): void;
  /**
   * Donne au widget la hauteur voulue (pixels CSS) sans sortir de l'écran, et la hauteur
   * minimale en dessous de laquelle on ne peut plus le réduire à la main. Renvoie la hauteur obtenue.
   */
  fitHeight(height: number, minHeight: number): Promise<number>;
  /** Mémorise position et taille de la fenêtre quand on la déplace (enregistrement différé). */
  rememberGeometry(): Promise<() => void>;
}

export function errorText(error: unknown): string {
  if (typeof error === 'string') return error;
  if (error instanceof Error) return error.message;
  return 'Erreur inconnue';
}

function isSafeUrl(url: string): boolean {
  return /^https?:\/\//i.test(url);
}

function tauriBackend(): Backend {
  return {
    demo: false,
    getConfig: () => invoke<AppConfig>('get_config'),
    saveConfig: (config) => invoke<AppConfig>('save_config', { config }),
    setAlwaysOnTop: (value) => invoke<AppConfig>('set_always_on_top', { value }),
    syncFeed: (id) => invoke<FeedResult>('sync_feed', { id }),
    testFeed: (url) => invoke<string>('test_feed', { url }),
    openSettings: () => invoke('open_settings'),
    getTodos: () => invoke<TodoItem[]>('get_todos'),
    saveTodos: (items) => invoke<TodoItem[]>('save_todos', { items }),
    openUrl: async (url) => {
      if (isSafeUrl(url)) await openUrl(url);
    },
    closeWindow: () => getCurrentWindow().close(),
    onConfigChanged: (handler) => listen<AppConfig>('config-changed', (event) => handler(event.payload)),
    onRefreshRequested: (handler) => listen('refresh-requested', () => handler()),
    startDragging: () => void getCurrentWindow().startDragging(),
    startResizing: () => void getCurrentWindow().startResizeDragging('SouthEast'),
    fitHeight: (height, minHeight) => invoke<number>('fit_widget_height', { height, minHeight }),
    async rememberGeometry() {
      const window = getCurrentWindow();
      let timer: ReturnType<typeof setTimeout> | undefined;
      const save = () => {
        clearTimeout(timer);
        timer = setTimeout(() => void saveWindowState(StateFlags.SIZE | StateFlags.POSITION), 800);
      };
      const offMoved = await window.onMoved(save);
      const offResized = await window.onResized(save);
      return () => {
        clearTimeout(timer);
        offMoved();
        offResized();
      };
    },
  };
}

export function createBackend(): Backend {
  const inTauri = typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
  return inTauri ? tauriBackend() : createDemoBackend();
}
