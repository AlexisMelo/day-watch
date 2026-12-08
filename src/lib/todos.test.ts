import { describe, expect, it } from 'vitest';
import {
  addTodo,
  cleanTodoText,
  createSaveQueue,
  dragShift,
  dropIndex,
  editTodo,
  MAX_TODO_CHARS,
  moveTodo,
  removeTodo,
  restoreTodo,
} from './todos';
import type { TodoItem } from './types';

const todo = (id: string, text = id): TodoItem => ({ id, text, createdAt: 0 });

describe('cleanTodoText', () => {
  it('met le texte sur une ligne', () => {
    expect(cleanTodoText('  Appeler\n le   garage \t')).toBe('Appeler le garage');
    expect(cleanTodoText('   ')).toBe('');
  });

  it('borne la longueur', () => {
    expect(Array.from(cleanTodoText('é'.repeat(MAX_TODO_CHARS + 20)))).toHaveLength(MAX_TODO_CHARS);
  });
});

describe('liste', () => {
  it('ajoute en fin de liste', () => {
    expect(addTodo([todo('a')], todo('b')).map((t) => t.id)).toEqual(['a', 'b']);
  });

  it('retire puis remet un élément à sa place', () => {
    const items = [todo('a'), todo('b'), todo('c')];
    const { items: left, removed } = removeTodo(items, 'b');
    expect(left.map((t) => t.id)).toEqual(['a', 'c']);
    expect(restoreTodo(left, removed!).map((t) => t.id)).toEqual(['a', 'b', 'c']);
  });

  it('remet en fin de liste si la place a disparu entre-temps', () => {
    const { items: left, removed } = removeTodo([todo('a'), todo('b'), todo('c')], 'c');
    const shorter = removeTodo(left, 'b').items;
    expect(restoreTodo(shorter, removed!).map((t) => t.id)).toEqual(['a', 'c']);
  });

  it('ne remet pas un élément déjà présent', () => {
    const items = [todo('a')];
    expect(restoreTodo(items, { item: todo('a'), index: 0 })).toBe(items);
  });

  it('ignore un identifiant inconnu', () => {
    const items = [todo('a')];
    expect(removeTodo(items, 'x')).toEqual({ items, removed: null });
  });
});

describe('modifier et déplacer', () => {
  const ids = (items: TodoItem[]) => items.map((t) => t.id);

  it('déplace un élément vers le bas ou vers le haut', () => {
    const items = [todo('a'), todo('b'), todo('c'), todo('d')];
    expect(ids(moveTodo(items, 0, 2))).toEqual(['b', 'c', 'a', 'd']);
    expect(ids(moveTodo(items, 3, 1))).toEqual(['a', 'd', 'b', 'c']);
    expect(moveTodo(items, 1, 1)).toBe(items);
  });

  it('remplace le texte, nettoyé', () => {
    const items = [todo('a', 'Ancien'), todo('b', 'Autre')];
    const next = editTodo(items, 'a', '  Nouveau\n texte ');
    expect(next.map((t) => t.text)).toEqual(['Nouveau texte', 'Autre']);
    expect(next[0].createdAt).toBe(items[0].createdAt);
  });

  it('garde le texte si le nouveau est vide ou identique', () => {
    const items = [todo('a', 'Texte')];
    expect(editTodo(items, 'a', '   ')).toBe(items);
    expect(editTodo(items, 'a', ' Texte ')).toBe(items);
    expect(editTodo(items, 'x', 'Autre')).toBe(items);
  });

  it('trouve la place visée en passant le milieu des voisines', () => {
    // Quatre lignes de 20 px : milieux à 10, 30, 50, 70. On fait glisser la deuxième (centre 30).
    const mids = [10, 30, 50, 70];
    expect(dropIndex(mids, 1, 30)).toBe(1);
    expect(dropIndex(mids, 1, 49)).toBe(1);
    expect(dropIndex(mids, 1, 51)).toBe(2);
    expect(dropIndex(mids, 1, 90)).toBe(3);
    expect(dropIndex(mids, 1, 9)).toBe(0);
  });

  it('écarte les voisines entre le départ et la place visée', () => {
    expect([0, 1, 2, 3].map((i) => dragShift(i, 1, 3, 20))).toEqual([0, 0, -20, -20]);
    expect([0, 1, 2, 3].map((i) => dragShift(i, 2, 0, 20))).toEqual([20, 20, 0, 0]);
  });
});

describe('createSaveQueue', () => {
  function deferred() {
    let resolve!: () => void;
    let reject!: (error: unknown) => void;
    const promise = new Promise<void>((ok, ko) => {
      resolve = ok;
      reject = ko;
    });
    return { promise, resolve, reject };
  }

  it("envoie dans l'ordre et ne garde que le dernier état en attente", async () => {
    const sent: string[][] = [];
    const calls: ReturnType<typeof deferred>[] = [];
    const persist = createSaveQueue(
      (items) => {
        sent.push(items.map((t) => t.id));
        const call = deferred();
        calls.push(call);
        return call.promise;
      },
      () => {},
    );

    const done = persist([todo('a')]);
    void persist([todo('a'), todo('b')]);
    void persist([todo('a'), todo('b'), todo('c')]);
    expect(sent).toEqual([['a']]);

    calls[0].resolve();
    await Promise.resolve();
    await Promise.resolve();
    expect(sent).toEqual([['a'], ['a', 'b', 'c']]);

    calls[1].resolve();
    await done;
    expect(sent).toHaveLength(2);
  });

  it("signale l'échec puis la réussite suivante", async () => {
    const reports: unknown[] = [];
    let fail = true;
    const persist = createSaveQueue(
      async () => {
        if (fail) throw 'disque plein';
      },
      (error) => reports.push(error),
    );

    await persist([todo('a')]);
    fail = false;
    await persist([todo('a')]);
    expect(reports).toEqual(['disque plein', null]);
  });
});
