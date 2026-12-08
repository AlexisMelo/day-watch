import type { TodoItem } from './types';

/** Mêmes limites que la partie native (src-tauri/src/todos.rs). */
export const MAX_TODO_CHARS = 500;
export const MAX_TODOS = 500;

/** Élément retiré de la liste, avec sa place, pour pouvoir le remettre. */
export interface RemovedTodo {
  item: TodoItem;
  index: number;
}

/** Texte sur une seule ligne, espaces réduits et longueur bornée. */
export function cleanTodoText(raw: string): string {
  const oneLine = raw.split(/\s+/).filter(Boolean).join(' ');
  return Array.from(oneLine).slice(0, MAX_TODO_CHARS).join('');
}

/** Ajoute en fin de liste, dans l'ordre de saisie. */
export function addTodo(items: TodoItem[], item: TodoItem): TodoItem[] {
  return [...items, item];
}

export function removeTodo(items: TodoItem[], id: string): { items: TodoItem[]; removed: RemovedTodo | null } {
  const index = items.findIndex((item) => item.id === id);
  if (index < 0) return { items, removed: null };
  return { items: items.filter((_, i) => i !== index), removed: { item: items[index], index } };
}

/** Remet un élément coché par erreur à sa place d'origine. */
export function restoreTodo(items: TodoItem[], removed: RemovedTodo): TodoItem[] {
  if (items.some((item) => item.id === removed.item.id)) return items;
  const index = Math.min(removed.index, items.length);
  return [...items.slice(0, index), removed.item, ...items.slice(index)];
}

/**
 * Enregistre la liste en arrière-plan, un envoi à la fois et dans l'ordre : un envoi lent
 * ne peut pas écraser un état plus récent. Si plusieurs états attendent, seul le dernier part.
 * `report` reçoit l'erreur du dernier envoi, ou null quand il a réussi.
 */
export function createSaveQueue(
  save: (items: TodoItem[]) => Promise<unknown>,
  report: (error: unknown) => void,
): (items: TodoItem[]) => Promise<void> {
  let pending: TodoItem[] | null = null;
  // Marqué de façon synchrone : juste après l'appel, on sait toujours si une boucle tourne.
  let busy = false;
  let idle: Promise<void> = Promise.resolve();

  async function drain() {
    busy = true;
    try {
      while (pending) {
        const next = pending;
        pending = null;
        try {
          await save(next);
          report(null);
        } catch (error) {
          report(error);
        }
      }
    } finally {
      busy = false;
    }
  }

  return (items) => {
    pending = items;
    if (!busy) idle = drain();
    return idle;
  };
}
