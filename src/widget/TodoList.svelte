<script lang="ts">
  import { onMount, tick } from 'svelte';
  import { slide } from 'svelte/transition';
  import { errorText, type Backend } from '../lib/backend';
  import Icon from '../lib/Icon.svelte';
  import {
    addTodo,
    cleanTodoText,
    createSaveQueue,
    dragShift,
    dropIndex,
    editTodo,
    MAX_TODO_CHARS,
    MAX_TODOS,
    moveTodo,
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
  /** Une ligne maintenue ce temps-là se soulève, prête à être déplacée. */
  const HOLD_DELAY = 300;
  /** Au-delà de ce déplacement (px), un clic devient un glissement. */
  const DRAG_THRESHOLD = 4;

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

  // Modification du texte d'un élément.
  let editingId = $state<string | null>(null);
  let editDraft = $state('');
  let editField = $state<HTMLTextAreaElement>();

  // Glissement d'une ligne : `press` dès l'appui, `drag` une fois la ligne soulevée.
  interface Press {
    id: string;
    pointerId: number;
    startX: number;
    startY: number;
    lastY: number;
    timer: ReturnType<typeof setTimeout>;
  }
  interface Geometry {
    mids: number[];
    center: number;
    minDy: number;
    maxDy: number;
  }
  let press: Press | null = null;
  let geometry: Geometry | null = null;
  let drag = $state<{ id: string; from: number; to: number; dy: number; size: number } | null>(null);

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
    const box = checkboxOf(id);
    if (box) box.checked = false;
  }

  function rowOf(id: string): HTMLElement | null {
    return list?.querySelector<HTMLElement>(`li[data-id="${CSS.escape(id)}"]`) ?? null;
  }

  function checkboxOf(id: string): HTMLInputElement | null {
    return rowOf(id)?.querySelector<HTMLInputElement>('input[type="checkbox"]') ?? null;
  }

  // --- Modifier le texte --------------------------------------------------------

  /** Ouvre la ligne en modification, curseur à l'endroit cliqué (sinon en fin de texte). */
  async function startEditing(item: TodoItem, x?: number, y?: number) {
    let caret = item.text.length;
    const span = rowOf(item.id)?.querySelector('.text');
    const range = x !== undefined && y !== undefined ? document.caretRangeFromPoint?.(x, y) : null;
    if (span && range && span.contains(range.startContainer)) caret = range.startOffset;
    editingId = item.id;
    editDraft = item.text;
    await tick();
    editField?.focus();
    editField?.setSelectionRange(caret, caret);
  }

  /** Enregistre la modification ; un texte vidé garde l'ancien (on retire un élément en le cochant). */
  function commitEdit() {
    if (editingId === null) return;
    const next = editTodo(items, editingId, editDraft);
    editingId = null;
    if (next !== items) update(next);
  }

  function onEditKey(event: KeyboardEvent) {
    if (event.key === 'Enter') {
      event.preventDefault();
      commitEdit();
    } else if (event.key === 'Escape') {
      event.stopPropagation();
      editingId = null;
    }
  }

  // --- Déplacer une ligne -------------------------------------------------------

  function onRowPointerDown(event: PointerEvent, item: TodoItem) {
    if (event.button !== 0 || press || drag) return;
    // La case à cocher et le champ de modification gardent leur comportement normal.
    if ((event.target as HTMLElement).closest('input, textarea')) return;
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    press = {
      id: item.id,
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      lastY: event.clientY,
      timer: setTimeout(startDrag, HOLD_DELAY),
    };
  }

  /** Soulève la ligne appuyée : on mesure les lignes une fois, au départ. */
  function startDrag() {
    if (!press || drag) return;
    clearTimeout(press.timer);
    const id = press.id;
    const from = items.findIndex((item) => item.id === id);
    const rects = items.map((item) => rowOf(item.id)?.getBoundingClientRect());
    if (from < 0 || rects.some((rect) => !rect)) return;
    const boxes = rects as DOMRect[];
    const own = boxes[from];
    const center = own.top + own.height / 2;
    geometry = {
      mids: boxes.map((rect) => rect.top + rect.height / 2),
      center,
      // Le centre de la ligne tenue peut aller jusqu'aux bords de la liste : assez pour passer
      // devant la première ligne ou derrière la dernière, quelle que soit leur hauteur.
      minDy: boxes[0].top - center,
      maxDy: boxes[boxes.length - 1].bottom - center,
    };
    drag = { id, from, to: from, dy: 0, size: own.height };
    followPointer();
  }

  function followPointer() {
    if (!press || !drag || !geometry) return;
    const dy = Math.min(geometry.maxDy, Math.max(geometry.minDy, press.lastY - press.startY));
    drag.dy = dy;
    drag.to = dropIndex(geometry.mids, drag.from, geometry.center + dy);
  }

  function onRowPointerMove(event: PointerEvent) {
    if (!press || event.pointerId !== press.pointerId) return;
    press.lastY = event.clientY;
    if (drag) {
      followPointer();
    } else if (
      Math.abs(event.clientY - press.startY) > DRAG_THRESHOLD ||
      Math.abs(event.clientX - press.startX) > DRAG_THRESHOLD
    ) {
      startDrag();
    }
  }

  function onRowPointerUp(event: PointerEvent, item: TodoItem) {
    if (!press || event.pointerId !== press.pointerId) return;
    clearTimeout(press.timer);
    press = null;
    if (drag) {
      const { from, to } = drag;
      drag = null;
      geometry = null;
      if (to !== from) update(moveTodo(items, from, to));
    } else {
      // Un simple clic : on modifie le texte.
      void startEditing(item, event.clientX, event.clientY);
    }
  }

  function cancelPress() {
    if (press) clearTimeout(press.timer);
    press = null;
    drag = null;
    geometry = null;
  }

  /** Décalage vertical d'une ligne pendant un glissement. */
  function shiftOf(index: number): string | undefined {
    if (!drag) return undefined;
    const dy = index === drag.from ? drag.dy : dragShift(index, drag.from, drag.to, drag.size);
    return dy ? `translateY(${dy}px)` : undefined;
  }

  /** Alt+↑ / Alt+↓ sur la case à cocher : même chose au clavier. */
  async function onBoxKey(event: KeyboardEvent, item: TodoItem) {
    if (!event.altKey || (event.key !== 'ArrowUp' && event.key !== 'ArrowDown')) return;
    event.preventDefault();
    const from = items.findIndex((entry) => entry.id === item.id);
    const to = from + (event.key === 'ArrowUp' ? -1 : 1);
    if (from < 0 || to < 0 || to >= items.length) return;
    update(moveTodo(items, from, to));
    await tick();
    checkboxOf(item.id)?.focus();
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

    <ul class="list" class:sorting={drag !== null} bind:this={list}>
      {#each items as item, index (item.id)}
        <!-- Clic : modifier le texte. Appui maintenu ou glissé : déplacer la ligne (Alt+↑/↓ au clavier). -->
        <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
        <li
          data-id={item.id}
          class:dragging={drag?.id === item.id}
          class:editing={editingId === item.id}
          style:transform={shiftOf(index)}
          title={editingId === item.id ? undefined : 'Cliquer pour modifier · maintenir et glisser pour déplacer'}
          out:slide={{ duration: 160 }}
          onpointerdown={(event) => onRowPointerDown(event, item)}
          onpointermove={onRowPointerMove}
          onpointerup={(event) => onRowPointerUp(event, item)}
          onpointercancel={cancelPress}
          onlostpointercapture={cancelPress}
        >
          <input
            type="checkbox"
            title="Cocher quand c'est fait"
            aria-label="Fait : {item.text}"
            aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown"
            onchange={() => complete(item)}
            onkeydown={(event) => onBoxKey(event, item)}
          />
          {#if editingId === item.id}
            <textarea
              bind:this={editField}
              bind:value={editDraft}
              class="edit"
              rows="1"
              maxlength={MAX_TODO_CHARS}
              aria-label="Modifier l'élément"
              onkeydown={onEditKey}
              onblur={commitEdit}
            ></textarea>
          {:else}
            <span class="text">{item.text}</span>
          {/if}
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
    position: relative;
    display: flex;
    align-items: flex-start;
    gap: 8px;
    padding: 3px 12px;
    font-size: 12.5px;
    user-select: none;
  }
  li:hover:not(.new, .editing) {
    background: var(--hover);
  }
  /* Pendant un glissement, les voisines s'écartent en douceur ; la ligne tenue suit la souris. */
  .list.sorting li:not(.dragging) {
    transition: transform 140ms ease;
  }
  li.dragging {
    z-index: 2;
    background: var(--surface);
    box-shadow: 0 3px 10px rgb(0 0 0 / 0.28);
    cursor: grabbing;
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
    flex: 1;
    min-width: 0;
    overflow-wrap: anywhere;
    cursor: text;
  }
  .dragging .text {
    cursor: grabbing;
  }
  .edit {
    flex: 1;
    min-width: 0;
    /* Le soulignement ne doit pas grandir la ligne d'un pixel en passant en modification. */
    margin: 0 0 -1px;
    padding: 0;
    border: 0;
    border-bottom: 1px solid var(--accent);
    background: transparent;
    color: var(--fg);
    font: inherit;
    line-height: inherit;
    resize: none;
    overflow: hidden;
    /* Le champ grandit avec le texte, comme la ligne affichée. */
    field-sizing: content;
    user-select: text;
  }
  .edit:focus-visible {
    outline: none;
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
