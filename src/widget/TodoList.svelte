<script lang="ts">
  import { onMount, tick } from 'svelte';
  import { slide } from 'svelte/transition';
  import { errorText, type Backend } from '../lib/backend';
  import Icon from '../lib/Icon.svelte';
  import {
    addTodo,
    cleanTodoText,
    createSaveQueue,
    MAX_TODO_CHARS,
    MAX_TODOS,
    removeTodo,
    restoreTodo,
    type RemovedTodo,
  } from '../lib/todos';
  import type { TodoItem } from '../lib/types';

  let {
    backend,
    height = $bindable(0),
    ready = $bindable(false),
  }: {
    backend: Backend;
    /** Hauteur dont la liste a besoin pour tout montrer : la fenêtre s'allonge d'autant. */
    height?: number;
    /** Vrai une fois la liste lue (ou en échec) : sa hauteur ne bougera plus toute seule. */
    ready?: boolean;
  } = $props();

  /** Le temps de rattraper un élément coché par erreur. */
  const UNDO_DELAY = 6000;

  let items = $state<TodoItem[]>([]);
  let loaded = $state(false);
  let loadError = $state<string | null>(null);
  let saveError = $state<string | null>(null);
  let adding = $state(false);
  let draft = $state('');
  let lastDone = $state<RemovedTodo | null>(null);
  let field = $state<HTMLInputElement>();
  let list = $state<HTMLElement>();
  let scroller = $state<HTMLElement>();
  let undoTimer: ReturnType<typeof setTimeout> | undefined;

  // Le backend est fixé une fois pour toutes au lancement de la fenêtre.
  // svelte-ignore state_referenced_locally
  const persist = createSaveQueue(
    (next) => backend.saveTodos(next),
    (error) => (saveError = error === null ? null : `Liste non enregistrée : ${errorText(error)}`),
  );

  /** L'affichage change tout de suite ; l'enregistrement suit en arrière-plan. */
  function update(next: TodoItem[]) {
    items = next;
    void persist($state.snapshot(next));
  }

  /** Quand l'écran est trop petit pour allonger la fenêtre, la liste défile : on garde le champ visible. */
  function revealField() {
    if (scroller) scroller.scrollTop = scroller.scrollHeight;
  }

  async function startAdding() {
    adding = true;
    await tick();
    field?.focus();
    revealField();
  }

  function commitDraft(): boolean {
    const text = cleanTodoText(draft);
    if (!text) return false;
    if (items.length >= MAX_TODOS) {
      saveError = `La liste est limitée à ${MAX_TODOS} éléments.`;
      return false;
    }
    update(addTodo(items, { id: crypto.randomUUID(), text, createdAt: Date.now() }));
    draft = '';
    return true;
  }

  async function onFieldKey(event: KeyboardEvent) {
    if (event.key === 'Enter') {
      event.preventDefault();
      // Entrée ajoute et laisse le champ ouvert pour l'élément suivant ; sur un champ vide, il se ferme.
      if (!commitDraft()) {
        adding = draft.trim() !== '';
        return;
      }
      await tick();
      revealField();
    } else if (event.key === 'Escape') {
      event.stopPropagation();
      draft = '';
      adding = false;
    }
  }

  function onFieldBlur() {
    // Un brouillon reste ouvert (le temps d'aller copier un texte ailleurs) ; un champ vide se referme.
    if (!draft.trim()) {
      draft = '';
      adding = false;
    }
  }

  function complete(item: TodoItem) {
    const { items: next, removed } = removeTodo(items, item.id);
    if (!removed) return;
    update(next);
    lastDone = removed;
    clearTimeout(undoTimer);
    undoTimer = setTimeout(() => (lastDone = null), UNDO_DELAY);
  }

  async function undo() {
    if (!lastDone) return;
    clearTimeout(undoTimer);
    const { id } = lastDone.item;
    update(restoreTodo(items, lastDone));
    lastDone = null;
    // Si la ligne glissait encore, elle est réutilisée telle quelle, case cochée : on la décoche.
    await tick();
    const box = list?.querySelector<HTMLInputElement>(`input[data-id="${CSS.escape(id)}"]`);
    if (box) box.checked = false;
  }

  onMount(() => {
    backend
      .getTodos()
      .then((list) => {
        items = list;
        loaded = true;
      })
      .catch((e) => (loadError = `Liste à faire indisponible : ${errorText(e)}`))
      .finally(() => (ready = true));
    return () => clearTimeout(undoTimer);
  });
</script>

<section class="todos" aria-labelledby="todos-title" bind:this={scroller}>
  <div class="content" bind:offsetHeight={height}>
    <div class="head">
      <h2 id="todos-title">
        À faire
        {#if items.length}<span class="count">{items.length}</span>{/if}
      </h2>
      <!-- Désactivé tant que la liste n'est pas lue : un ajout écraserait les éléments déjà enregistrés. -->
      <button class="add" disabled={!loaded} onclick={startAdding}>
        <Icon name="plus" size={13} />
        Nouvel élément
      </button>
    </div>

    <ul class="list" bind:this={list}>
      {#each items as item (item.id)}
        <li out:slide={{ duration: 160 }}>
          <input
            type="checkbox"
            data-id={item.id}
            title="Cocher quand c'est fait"
            aria-label="Fait : {item.text}"
            onchange={() => complete(item)}
          />
          <span class="text">{item.text}</span>
        </li>
      {/each}
      {#if adding}
        <li class="new">
          <span class="box" aria-hidden="true"></span>
          <input
            bind:this={field}
            bind:value={draft}
            class="field"
            type="text"
            maxlength={MAX_TODO_CHARS}
            placeholder="À quoi veux-tu penser ?"
            aria-label="Nouvel élément"
            onkeydown={onFieldKey}
            onblur={onFieldBlur}
          />
        </li>
      {/if}
    </ul>

    {#if lastDone}
      <div class="undo" role="status">
        <span class="done">« {lastDone.item.text} » fait</span>
        <button class="link" onclick={undo}>Annuler</button>
      </div>
    {/if}
    {#if loadError}
      <p class="error">{loadError}</p>
    {:else if saveError}
      <p class="error">
        {saveError}
        <button class="link" onclick={() => persist($state.snapshot(items))}>Réessayer</button>
      </p>
    {/if}
  </div>
</section>

<style>
  /* La fenêtre s'allonge pour tout montrer ; si l'écran n'y suffit pas, la liste défile. */
  .todos {
    flex: 1 1 auto;
    min-height: 0;
    overflow-y: auto;
    overscroll-behavior: contain;
  }
  .content {
    border-top: 1px solid var(--line);
  }

  .head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 5px 6px 3px 12px;
  }
  h2 {
    display: flex;
    align-items: center;
    gap: 6px;
    margin: 0;
    font-size: 11px;
    font-weight: 600;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    color: var(--fg-3);
  }
  .count {
    padding: 0 5px;
    border-radius: 8px;
    background: var(--hover);
    color: var(--fg-2);
    font-size: 10.5px;
    letter-spacing: 0;
  }
  .add {
    display: inline-flex;
    align-items: center;
    gap: 3px;
    height: 22px;
    padding: 0 7px 0 5px;
    border: 0;
    border-radius: 6px;
    background: transparent;
    color: var(--accent);
    font: inherit;
    font-size: 11.5px;
    cursor: pointer;
  }
  .add:hover:not(:disabled) {
    background: var(--hover);
  }
  .add:disabled {
    color: var(--fg-3);
    cursor: default;
  }

  .list {
    margin: 0;
    padding: 0 0 4px;
    list-style: none;
  }
  li {
    display: flex;
    align-items: flex-start;
    gap: 8px;
    padding: 3px 12px;
    font-size: 12.5px;
  }
  li:hover:not(.new) {
    background: var(--hover);
  }
  input[type='checkbox'],
  .box {
    flex: none;
    width: 13px;
    height: 13px;
    margin: 2px 0 0;
  }
  input[type='checkbox'] {
    accent-color: var(--accent);
    cursor: pointer;
  }
  .box {
    border: 1px dashed var(--line-strong);
    border-radius: 3px;
  }
  .text {
    min-width: 0;
    overflow-wrap: anywhere;
  }
  .field {
    flex: 1;
    min-width: 0;
    margin: 0;
    padding: 0 0 1px;
    border: 0;
    border-bottom: 1px solid var(--accent);
    background: transparent;
    color: var(--fg);
    font: inherit;
  }
  .field:focus-visible {
    outline: none;
  }
  .field::placeholder {
    color: var(--fg-3);
  }

  .undo,
  .error {
    display: flex;
    align-items: baseline;
    gap: 8px;
    margin: 0;
    padding: 4px 12px 6px;
    font-size: 11.5px;
  }
  .undo {
    color: var(--fg-2);
  }
  .done {
    min-width: 0;
    flex: 0 1 auto;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .error {
    color: var(--danger);
  }
  .link {
    flex: none;
    padding: 0;
    border: 0;
    background: transparent;
    color: var(--accent);
    font: inherit;
    cursor: pointer;
  }
</style>
