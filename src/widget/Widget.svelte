<script lang="ts">
  import { onMount, tick } from 'svelte';
  import {
    dateFromKey,
    dayKey,
    dayRange,
    formatClock,
    formatDayTitle,
    formatDuration,
    formatSince,
    itemId,
    nextUpcoming,
    splitDay,
    statusAt,
  } from '../lib/agenda';
  import { errorText, type Backend } from '../lib/backend';
  import { startAlignedTicker } from '../lib/clock';
  import Icon from '../lib/Icon.svelte';
  import { FeedStore, type FeedIssue } from '../lib/store';
  import { defaultTopMinute, minuteOfDay } from '../lib/timeline';
  import type { AgendaItem, AppConfig, EventStatus } from '../lib/types';
  import EventDetails from './EventDetails.svelte';
  import Timeline from './Timeline.svelte';
  import TodoList from './TodoList.svelte';

  let { backend }: { backend: Backend } = $props();

  const MINUTE = 60_000;
  /** L'heure affichée bouge chaque minute ; la barre et les statuts toutes les 5 minutes seulement. */
  const LAYOUT_PERIOD = 5 * MINUTE;
  const RETRY_DELAY = 2 * MINUTE;
  const MAX_RETRIES = 3;
  /** Sans action pendant ce délai, le widget revient sur aujourd'hui et sur la plage horaire réglée. */
  const IDLE_DELAY = 5 * MINUTE;
  /** Hauteur minimale de l'agenda quand on réduit la fenêtre à la main. */
  const MIN_CALENDAR = 150;
  const CALENDAR_KEY = 'day-watch.calendar-height';
  /** Nos propres changements de taille arrivent un peu après la commande : on ne les prend pas pour un geste. */
  const OWN_RESIZE_GRACE = 400;

  // Le backend est fixé une fois pour toutes au lancement de la fenêtre.
  // svelte-ignore state_referenced_locally
  const store = new FeedStore(backend);

  let config = $state<AppConfig | null>(null);
  let loadError = $state<string | null>(null);
  let clockNow = $state(Date.now());
  let layoutNow = $state(Date.now());
  let dayOffset = $state(0);
  let dataVersion = $state(0);
  let syncing = $state(false);
  let lastSyncAt = $state<number | null>(null);
  let issues = $state<FeedIssue[]>([]);
  let expandedKey = $state<string | null>(null);
  let showIssues = $state(false);
  let timeline = $state<ReturnType<typeof Timeline>>();

  // Hauteurs : l'agenda garde la sienne, tout ce qui l'entoure s'ajoute et la fenêtre suit.
  let widgetEl = $state<HTMLElement>();
  let headerEl = $state<HTMLElement>();
  let bottomEl = $state<HTMLElement>();
  let frameHeight = $state(0);
  let headerHeight = $state(0);
  let bottomHeight = $state(0);
  let todoHeight = $state(0);
  let todosReady = $state(false);
  /** Hauteur de l'agenda (rangée « journée entière » comprise), choisie en redimensionnant la fenêtre. */
  let calendarHeight = $state<number | null>(null);
  /** En démo, la page ne peut pas agrandir la fenêtre du navigateur : le widget prend la hauteur voulue. */
  let demoHeight = $state<number | null>(null);
  let fitTarget: { height: number; min: number } | null = null;
  let fitting = false;
  let ignoreResizeUntil = 0;

  let lastInteraction = 0;
  let lastMinuteTick = Date.now();
  let syncTimer: ReturnType<typeof setTimeout> | undefined;
  let retries = 0;
  let resyncPending = false;
  let feedsSignature = '';
  let firstSync = true;

  const todayKey = $derived(dayKey(new Date(layoutNow)));
  const viewKey = $derived(dayKey(dateFromKey(todayKey, dayOffset)));
  const viewDate = $derived(dateFromKey(viewKey));
  const range = $derived(dayRange(viewDate));
  const isToday = $derived(dayOffset === 0);
  const items = $derived.by(() => {
    void dataVersion;
    return config ? store.itemsFor(config, range.start, range.end) : [];
  });
  const view = $derived(splitDay(items, range));
  const nowMinute = $derived(isToday ? minuteOfDay(layoutNow, range) : null);
  /** Plage horaire réglée qui remplit la hauteur du widget (9 h – 22 h par défaut). */
  const dayView = $derived({ start: (config?.dayStartHour ?? 9) * 60, end: (config?.dayEndHour ?? 22) * 60 });
  const nextItem = $derived(isToday ? nextUpcoming(view.timed, layoutNow) : null);
  const enabledFeeds = $derived(config?.feeds.filter((feed) => feed.enabled).length ?? 0);
  const total = $derived(view.timed.length + view.allDay.length);
  const extrasHeight = $derived(frameHeight + headerHeight + todoHeight + bottomHeight);
  const selected = $derived(
    expandedKey ? ([...view.allDay, ...view.timed].find((item) => itemId(item) === expandedKey) ?? null) : null,
  );

  function select(item: AgendaItem) {
    const id = itemId(item);
    expandedKey = expandedKey === id ? null : id;
  }

  function statusOf(item: AgendaItem): EventStatus {
    if (isToday) return statusAt(item, layoutNow);
    return dayOffset < 0 ? 'past' : 'upcoming';
  }

  function noteOf(item: AgendaItem, status: EventStatus): string | null {
    if (!isToday) return null;
    if (status === 'current') {
      const left = item.end - clockNow;
      return left > 0 ? `En cours · reste ${formatDuration(left)}` : 'Se termine';
    }
    if (item === nextItem) {
      const until = item.start - clockNow;
      return until > 0 ? `Dans ${formatDuration(until)} · ${item.feedName}` : `Maintenant · ${item.feedName}`;
    }
    return null;
  }

  // --- Synchronisation -----------------------------------------------------

  async function sync() {
    const current = config;
    if (!current) return;
    if (syncing) {
      resyncPending = true;
      return;
    }
    clearTimeout(syncTimer);
    syncing = true;
    try {
      await store.syncAll(current);
    } finally {
      syncing = false;
      lastSyncAt = Date.now();
      const latest = config ?? current;
      issues = store.issues(latest);
      dataVersion++;
      if (resyncPending) {
        resyncPending = false;
        syncTimer = setTimeout(sync, 0);
      } else {
        const failing = issues.length > 0 && retries < MAX_RETRIES;
        retries = failing ? retries + 1 : 0;
        syncTimer = setTimeout(sync, failing ? RETRY_DELAY : latest.refreshMinutes * MINUTE);
      }
      if (firstSync) {
        firstSync = false;
        void recenter(true);
      }
    }
  }

  function refreshNow() {
    retries = 0;
    void sync();
  }

  function applyConfig(next: AppConfig) {
    const signature = JSON.stringify(next.feeds);
    const feedsChanged = signature !== feedsSignature;
    const declinedChanged = config !== null && config.hideDeclined !== next.hideDeclined;
    const refreshChanged = config !== null && config.refreshMinutes !== next.refreshMinutes;
    const hoursChanged =
      config !== null && (config.dayStartHour !== next.dayStartHour || config.dayEndHour !== next.dayEndHour);
    feedsSignature = signature;
    config = next;
    if (hoursChanged) void recenter(true);
    if (feedsChanged) {
      refreshNow();
      return;
    }
    if (declinedChanged) dataVersion++;
    if (refreshChanged && !syncing) {
      clearTimeout(syncTimer);
      syncTimer = setTimeout(sync, next.refreshMinutes * MINUTE);
    }
  }

  // --- Taille de la fenêtre ------------------------------------------------------

  function storedCalendarHeight(): number | null {
    try {
      const value = Number(localStorage.getItem(CALENDAR_KEY));
      return Number.isFinite(value) && value >= MIN_CALENDAR ? value : null;
    } catch {
      return null;
    }
  }

  function storeCalendarHeight(value: number) {
    try {
      localStorage.setItem(CALENDAR_KEY, String(value));
    } catch {
      // Sans stockage, la hauteur sera recalculée au prochain lancement.
    }
  }

  /** Hauteur de l'agenda au lancement : celle de la dernière fois, sinon toute la place hors en-tête et pied. */
  function initialCalendarHeight(): number {
    const stored = storedCalendarHeight();
    if (stored !== null) return stored;
    const chrome = frameHeight + (headerEl?.offsetHeight ?? 0) + (bottomEl?.offsetHeight ?? 0);
    return Math.max(MIN_CALENDAR, Math.round(window.innerHeight - chrome));
  }

  /** Envoie la hauteur voulue à la fenêtre ; si plusieurs demandes se suivent, seule la dernière part. */
  async function fitWindow(height: number, min: number) {
    fitTarget = { height, min };
    if (fitting) return;
    fitting = true;
    ignoreResizeUntil = Infinity;
    while (fitTarget) {
      const next = fitTarget;
      fitTarget = null;
      try {
        const applied = await backend.fitHeight(next.height, next.min);
        if (backend.demo) demoHeight = applied;
      } catch {
        // La fenêtre garde sa taille : la liste défile dans la place disponible.
      }
    }
    fitting = false;
    ignoreResizeUntil = Date.now() + OWN_RESIZE_GRACE;
  }

  /** Fenêtre redimensionnée à la main : la différence revient à l'agenda, la liste garde sa place. */
  function onWindowResize() {
    if (backend.demo || calendarHeight === null || Date.now() < ignoreResizeUntil) return;
    const next = Math.max(MIN_CALENDAR, Math.round(window.innerHeight - extrasHeight));
    if (next === calendarHeight) return;
    calendarHeight = next;
    storeCalendarHeight(next);
  }

  // La liste à faire et le détail des erreurs s'ajoutent sous l'agenda : la fenêtre s'allonge
  // ou raccourcit d'autant, l'agenda garde sa hauteur.
  $effect(() => {
    if (calendarHeight === null || !todosReady || headerHeight === 0) return;
    const height = Math.round(calendarHeight + extrasHeight);
    const current = backend.demo ? demoHeight : window.innerHeight;
    if (current !== null && Math.abs(height - current) < 1) return;
    void fitWindow(height, Math.round(MIN_CALENDAR + extrasHeight));
  });

  // --- Temps -----------------------------------------------------------------

  function onMinute(now: number) {
    const gap = now - lastMinuteTick;
    lastMinuteTick = now;
    clockNow = now;
    const dayChanged = dayKey(new Date(now)) !== todayKey;
    // Minuit ou sortie de veille : on recale l'affichage tout de suite et on resynchronise.
    if (dayChanged || gap > 3 * MINUTE) {
      layoutNow = now;
      if (dayChanged) {
        dayOffset = 0;
        expandedKey = null;
      }
      refreshNow();
      void recenter();
    }
  }

  function onLayoutTick(now: number) {
    clockNow = now;
    layoutNow = now;
    if (dayOffset !== 0 && now - lastInteraction > IDLE_DELAY) {
      dayOffset = 0;
      expandedKey = null;
    }
    void recenter();
  }

  /** Revient sur la plage réglée (ou sur l'heure actuelle si elle en sort), sans gêner l'utilisateur. */
  async function recenter(force = false) {
    if (!force && Date.now() - lastInteraction < IDLE_DELAY) return;
    await tick();
    timeline?.scrollToMinute(defaultTopMinute(nowMinute, dayView));
  }

  // --- Actions -----------------------------------------------------------------

  function touch() {
    lastInteraction = Date.now();
  }

  function shiftDay(delta: number) {
    touch();
    dayOffset += delta;
    expandedKey = null;
    void recenter(true);
  }

  function onKey(event: KeyboardEvent) {
    touch();
    if (event.key === 'Escape') expandedKey = null;
  }

  function goToday() {
    shiftDay(-dayOffset);
  }

  async function togglePin() {
    if (!config) return;
    try {
      applyConfig(await backend.setAlwaysOnTop(!config.alwaysOnTop));
    } catch (e) {
      loadError = errorText(e);
    }
  }

  function onHeaderPointer(event: MouseEvent) {
    if (event.button !== 0) return;
    if ((event.target as HTMLElement).closest('button')) return;
    backend.startDragging();
  }

  function onGripPointer(event: MouseEvent) {
    if (event.button !== 0) return;
    event.preventDefault();
    backend.startResizing();
  }

  onMount(() => {
    let disposed = false;
    const cleanups: Array<() => void> = [
      startAlignedTicker(MINUTE, onMinute),
      startAlignedTicker(LAYOUT_PERIOD, onLayoutTick),
    ];
    const keep = (pending: Promise<() => void>) =>
      pending.then((off) => (disposed ? off() : cleanups.push(off))).catch(() => {});

    keep(backend.onConfigChanged(applyConfig));
    keep(backend.onRefreshRequested(refreshNow));
    keep(backend.rememberGeometry());
    if (widgetEl) frameHeight = widgetEl.offsetHeight - widgetEl.clientHeight;
    calendarHeight = initialCalendarHeight();
    backend
      .getConfig()
      .then(applyConfig)
      .catch((e) => (loadError = errorText(e)));

    return () => {
      disposed = true;
      clearTimeout(syncTimer);
      cleanups.forEach((off) => off());
    };
  });
</script>

<svelte:window onresize={onWindowResize} />

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div
  class="widget"
  bind:this={widgetEl}
  style:height={demoHeight !== null ? `${demoHeight}px` : undefined}
  style:--panel-alpha={config?.opacity ?? 0.96}
  onpointerdown={touch}
  onwheel={touch}
  onkeydown={onKey}
>
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <header class="header" bind:this={headerEl} bind:offsetHeight={headerHeight} onmousedown={onHeaderPointer}>
    <div class="heading">
      <div class="day" title={formatDayTitle(viewDate)}>{formatDayTitle(viewDate)}</div>
      <div class="meta">
        {#if backend.demo}<span class="badge">Démo</span>{/if}
        {#if syncing}
          Synchronisation…
        {:else if lastSyncAt}
          Synchro {formatSince(lastSyncAt, clockNow)}
        {:else}
          Chargement…
        {/if}
      </div>
    </div>
    <div class="actions">
      {#if !isToday}
        <button class="today" onclick={goToday}>Aujourd'hui</button>
      {/if}
      <button aria-label="Jour précédent" title="Jour précédent" onclick={() => shiftDay(-1)}>
        <Icon name="chevron-left" />
      </button>
      <button aria-label="Jour suivant" title="Jour suivant" onclick={() => shiftDay(1)}>
        <Icon name="chevron-right" />
      </button>
      <button aria-label="Actualiser" title="Actualiser maintenant" class:spinning={syncing} onclick={refreshNow}>
        <Icon name="refresh" />
      </button>
      <button
        aria-label="Toujours au premier plan"
        title={config?.alwaysOnTop ? 'Épinglé au premier plan' : 'Épingler au premier plan'}
        aria-pressed={config?.alwaysOnTop ?? false}
        class:active={config?.alwaysOnTop}
        onclick={togglePin}
      >
        <Icon name="pin" />
      </button>
      <button aria-label="Réglages" title="Réglages" onclick={() => backend.openSettings()}>
        <Icon name="settings" />
      </button>
    </div>
  </header>

  <div
    class="calendar"
    class:sized={calendarHeight !== null}
    style:height={calendarHeight !== null ? `${calendarHeight}px` : undefined}
  >
    {#if view.allDay.length}
      <div class="allday">
        {#each view.allDay as item (itemId(item))}
          <button
            class="chip"
            class:selected={expandedKey === itemId(item)}
            style:--feed={item.color}
            title="{item.title} · {item.feedName}"
            onclick={() => select(item)}
          >
            {item.title}
          </button>
        {/each}
      </div>
    {/if}

    <div class="body">
      {#if loadError}
        <p class="message error">{loadError}</p>
      {/if}
      {#if !config}
        <p class="message">Chargement…</p>
      {:else if config.feeds.length === 0}
        <div class="message">
          <p>Ajoute les liens iCal de tes agendas pour commencer.</p>
          <button class="primary" onclick={() => backend.openSettings()}>Ouvrir les réglages</button>
        </div>
      {:else}
        <Timeline
          bind:this={timeline}
          items={view.timed}
          {range}
          view={dayView}
          {nowMinute}
          clockLabel={formatClock(clockNow)}
          selectedId={expandedKey}
          {statusOf}
          {noteOf}
          onselect={select}
        />
        {#if total === 0 && !syncing}
          <p class="empty">Aucun rendez-vous {isToday ? "aujourd'hui" : 'ce jour-là'}.</p>
        {/if}
        {#if selected}
          <EventDetails
            item={selected}
            {range}
            note={selected.allDay ? null : noteOf(selected, statusOf(selected))}
            onclose={() => (expandedKey = null)}
            onjoin={(url) => backend.openUrl(url)}
          />
        {/if}
      {/if}
    </div>
  </div>

  <TodoList {backend} bind:height={todoHeight} bind:ready={todosReady} />

  <div class="bottom" bind:this={bottomEl} bind:offsetHeight={bottomHeight}>
    {#if showIssues && issues.length}
      <div class="issue-panel" role="status">
        {#each issues as issue (issue.feedId)}
          <p>
            <strong>{issue.name}</strong> : {issue.error}.
            {issue.fromCache ? 'Dernière copie locale affichée.' : 'Aucune copie locale.'}
          </p>
        {/each}
        <button class="link" onclick={() => backend.openSettings()}>Vérifier les liens dans les réglages</button>
      </div>
    {/if}

    <footer class="footer">
      <span class="count">
        {total} rendez-vous · {enabledFeeds} agenda{enabledFeeds > 1 ? 's' : ''}
      </span>
      {#if issues.length}
        <button class="issues" aria-expanded={showIssues} onclick={() => (showIssues = !showIssues)}>
          <Icon name="alert" size={13} />
          {issues.length} flux en erreur
        </button>
      {/if}
      <!-- svelte-ignore a11y_no_static_element_interactions -->
      <span class="grip" title="Redimensionner" onmousedown={onGripPointer}><Icon name="grip" size={12} /></span>
    </footer>
  </div>
</div>

<style>
  .widget {
    height: 100vh;
    box-sizing: border-box;
    display: flex;
    flex-direction: column;
    background: rgb(var(--bg-rgb) / var(--panel-alpha));
    border: 1px solid var(--line-strong);
    border-radius: 10px;
    overflow: hidden;
    color: var(--fg);
  }

  .header {
    flex: none;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    padding: 9px 8px 8px 12px;
    border-bottom: 1px solid var(--line);
    cursor: default;
    user-select: none;
  }
  .heading {
    min-width: 0;
  }
  .day {
    font-size: 14px;
    font-weight: 600;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .meta {
    display: flex;
    align-items: center;
    gap: 6px;
    font-size: 11px;
    color: var(--fg-3);
    white-space: nowrap;
  }
  .badge {
    padding: 0 6px;
    border-radius: 4px;
    background: color-mix(in srgb, var(--accent) 16%, transparent);
    color: var(--accent);
  }
  .actions {
    display: flex;
    align-items: center;
    flex: none;
  }
  .actions button {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 26px;
    height: 26px;
    padding: 0 4px;
    border: 0;
    border-radius: 6px;
    background: transparent;
    color: var(--fg-2);
    font: inherit;
    font-size: 11.5px;
    cursor: pointer;
  }
  .actions button:hover {
    background: var(--hover);
    color: var(--fg);
  }
  .actions button.active {
    color: var(--accent);
  }
  .actions .today {
    padding: 0 8px;
    color: var(--accent);
  }
  .spinning :global(svg) {
    animation: spin 1s linear infinite;
  }
  @keyframes spin {
    to {
      transform: rotate(360deg);
    }
  }

  /* L'agenda garde sa hauteur ; avant de la connaître, il prend la place libre. */
  .calendar {
    flex: 1 1 0;
    min-height: 0;
    display: flex;
    flex-direction: column;
  }
  .calendar.sized {
    flex: none;
  }
  .bottom {
    flex: none;
  }

  .allday {
    flex: none;
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    padding: 8px 12px;
    border-bottom: 1px solid var(--line);
  }
  .chip {
    max-width: 100%;
    padding: 2px 8px;
    border: 0;
    border-radius: 6px;
    font: inherit;
    font-size: 11.5px;
    background: color-mix(in srgb, var(--feed) 18%, transparent);
    color: var(--fg);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    cursor: pointer;
  }
  .chip:hover {
    background: color-mix(in srgb, var(--feed) 28%, transparent);
  }
  .chip.selected {
    outline: 2px solid var(--accent);
    outline-offset: -1px;
  }

  .body {
    position: relative;
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
  }
  .empty {
    position: absolute;
    top: 12px;
    left: 50%;
    transform: translateX(-50%);
    margin: 0;
    padding: 4px 10px;
    border-radius: 6px;
    background: var(--surface);
    color: var(--fg-2);
    font-size: 12px;
    white-space: nowrap;
    pointer-events: none;
    z-index: 4;
  }

  .message {
    margin: 12px;
    color: var(--fg-2);
    font-size: 12.5px;
  }
  .message p {
    margin: 0 0 10px;
  }
  .message.error {
    color: var(--danger);
  }
  .primary {
    padding: 6px 12px;
    border: 0;
    border-radius: 6px;
    background: var(--accent);
    color: var(--on-accent);
    font: inherit;
    cursor: pointer;
  }

  .footer {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 6px 4px 6px 12px;
    border-top: 1px solid var(--line);
    font-size: 11px;
    color: var(--fg-3);
  }
  .count {
    flex: 1;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .issues {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 0;
    border: 0;
    background: transparent;
    color: var(--warning);
    font: inherit;
    cursor: pointer;
    white-space: nowrap;
  }
  .issue-panel {
    padding: 8px 12px;
    border-top: 1px solid var(--line);
    font-size: 11.5px;
    color: var(--fg-2);
    background: color-mix(in srgb, var(--warning) 10%, transparent);
  }
  .issue-panel p {
    margin: 0 0 4px;
    overflow-wrap: anywhere;
  }
  .issue-panel strong {
    color: var(--fg);
  }
  .link {
    padding: 0;
    border: 0;
    background: transparent;
    color: var(--accent);
    font: inherit;
    cursor: pointer;
  }
  .grip {
    display: inline-flex;
    padding: 2px;
    color: var(--fg-3);
    cursor: nwse-resize;
  }
</style>
