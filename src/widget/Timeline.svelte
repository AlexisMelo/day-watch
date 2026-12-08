<script lang="ts">
  import { formatTimeRange, itemId } from '../lib/agenda';
  import { DAY_MINUTES, layoutDay, type ViewRange } from '../lib/timeline';
  import type { AgendaItem, EventStatus } from '../lib/types';

  let {
    items,
    range,
    view,
    nowMinute,
    clockLabel,
    selectedId,
    statusOf,
    noteOf,
    onselect,
  }: {
    items: AgendaItem[];
    range: { start: number; end: number };
    /** Plage réglée (en minutes) qui remplit la hauteur visible. */
    view: ViewRange;
    /** Position de la barre « maintenant », ou null pour un autre jour qu'aujourd'hui. */
    nowMinute: number | null;
    clockLabel: string;
    selectedId: string | null;
    statusOf: (item: AgendaItem) => EventStatus;
    noteOf: (item: AgendaItem, status: EventStatus) => string | null;
    onselect: (item: AgendaItem) => void;
  } = $props();

  /** La plage réglée remplit la hauteur visible, sans descendre sous ce seuil par heure. */
  const MIN_HOUR_PX = 20;
  /** Hauteur minimale d'un rendez-vous : de quoi lire une ligne de titre. */
  const MIN_BLOCK_PX = 16;
  const GAP_PX = 1;
  const PAD_PX = 1;
  const LINE_PX = 13;
  const HOURS = Array.from({ length: 23 }, (_, i) => i + 1);
  /** L'heure d'une ligne est masquée quand la barre « maintenant » est trop près pour la laisser lisible. */
  const NOW_LABEL_CLEARANCE = 20;

  let scroller = $state<HTMLElement>();
  let viewportHeight = $state(0);
  /** Minute affichée en haut, gardée quand la fenêtre change de taille. */
  // svelte-ignore state_referenced_locally
  let topMinute = view.start;

  const hourPx = $derived(Math.max(MIN_HOUR_PX, viewportHeight / ((view.end - view.start) / 60)));
  const minutePx = $derived(hourPx / 60);
  const blocks = $derived(layoutDay(items, range, MIN_BLOCK_PX / minutePx));

  // Tant que la hauteur visible n'est pas connue, la journée est trop courte pour défiler :
  // on ne touche pas au défilement, sinon la position retenue serait faussée.
  const measured = $derived(viewportHeight > 0);

  $effect(() => {
    const px = minutePx;
    if (scroller && measured) scroller.scrollTop = topMinute * px;
  });

  function rememberTop() {
    if (scroller && measured) topMinute = scroller.scrollTop / minutePx;
  }

  export function scrollToMinute(minute: number) {
    topMinute = minute;
    if (scroller && measured) scroller.scrollTop = minute * minutePx;
  }

  const hourLabel = (hour: number) => `${String(hour).padStart(2, '0')}:00`;
</script>

<div class="scroller" bind:this={scroller} bind:clientHeight={viewportHeight} onscroll={rememberTop}>
  <div class="canvas" style:height="{DAY_MINUTES * minutePx}px">
    {#each HOURS as hour (hour)}
      {@const nearNow = nowMinute !== null && Math.abs(hour * 60 - nowMinute) < NOW_LABEL_CLEARANCE}
      <div class="hour" style:top="{hour * hourPx}px"><span class:hidden={nearNow}>{hourLabel(hour)}</span></div>
    {/each}

    {#each blocks as block (itemId(block.item))}
      {@const item = block.item}
      {@const status = statusOf(item)}
      {@const time = formatTimeRange(item, range)}
      {@const height = Math.max(block.height * minutePx, MIN_BLOCK_PX) - GAP_PX}
      {@const lines = Math.max(1, Math.floor((height - 2 * PAD_PX) / LINE_PX))}
      {@const meta = [time, noteOf(item, status)].filter((line) => line !== null)}
      {@const metaShown = Math.min(meta.length, lines - 1)}
      <button
        class="block {status}"
        class:selected={selectedId === itemId(item)}
        style:--feed={item.color}
        style:--col={block.column}
        style:--span={block.span}
        style:--cols={block.columns}
        style:--lines={lines - metaShown}
        style:top="{block.top * minutePx}px"
        style:height="{height}px"
        title="{time} · {item.title}"
        aria-expanded={selectedId === itemId(item)}
        onclick={() => onselect(item)}
      >
        <span class="title">{item.title}</span>
        {#each meta.slice(0, metaShown) as line (line)}
          <span class="meta">{line}</span>
        {/each}
      </button>
    {/each}

    {#if nowMinute !== null}
      <div class="now" style:top="{nowMinute * minutePx}px"><span>{clockLabel}</span></div>
    {/if}
  </div>
</div>

<style>
  .scroller {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    overscroll-behavior: contain;
  }
  .canvas {
    --gutter: 42px;
    --edge: 8px;
    position: relative;
  }

  .hour {
    position: absolute;
    left: calc(var(--gutter) - 4px);
    right: 0;
    height: 0;
    border-top: 1px solid var(--line);
  }
  .hour span {
    position: absolute;
    right: 100%;
    top: 0;
    transform: translateY(-50%);
    padding-right: 6px;
    font-size: 10.5px;
    color: var(--fg-3);
    font-variant-numeric: tabular-nums;
    user-select: none;
  }
  .hour span.hidden {
    visibility: hidden;
  }

  .block {
    position: absolute;
    left: calc(var(--gutter) + (100% - var(--gutter) - var(--edge)) * var(--col) / var(--cols));
    width: calc((100% - var(--gutter) - var(--edge)) * var(--span) / var(--cols) - 2px);
    display: flex;
    flex-direction: column;
    padding: 1px 5px;
    overflow: hidden;
    border: 0;
    border-left: 3px solid var(--feed);
    border-radius: 4px;
    background: color-mix(in srgb, var(--feed) 26%, rgb(var(--bg-rgb)));
    color: var(--fg);
    font: inherit;
    font-size: 11px;
    line-height: 13px;
    text-align: left;
    cursor: pointer;
    z-index: 1;
  }
  .block:hover {
    background: color-mix(in srgb, var(--feed) 36%, rgb(var(--bg-rgb)));
    z-index: 2;
  }
  .block.selected {
    outline: 2px solid var(--accent);
    outline-offset: -1px;
    z-index: 2;
  }
  .title {
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: var(--lines);
    line-clamp: var(--lines);
    overflow: hidden;
    overflow-wrap: anywhere;
    font-weight: 500;
  }
  .meta {
    flex: none;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    color: var(--fg-2);
    font-variant-numeric: tabular-nums;
  }

  .past {
    border-left-color: color-mix(in srgb, var(--feed) 45%, transparent);
    background: color-mix(in srgb, var(--feed) 12%, rgb(var(--bg-rgb)));
  }
  .past .title,
  .past .meta {
    color: var(--fg-3);
  }
  .current {
    background: color-mix(in srgb, var(--feed) 40%, rgb(var(--bg-rgb)));
  }
  .current .title {
    font-weight: 700;
  }

  .now {
    position: absolute;
    left: 0;
    right: 0;
    height: 0;
    z-index: 3;
    pointer-events: none;
  }
  .now::after {
    content: '';
    position: absolute;
    left: calc(var(--gutter) - 4px);
    right: 0;
    top: -1px;
    height: 2px;
    background: var(--danger);
  }
  .now span {
    position: absolute;
    left: 0;
    width: calc(var(--gutter) - 4px);
    top: 0;
    transform: translateY(-50%);
    padding-right: 4px;
    text-align: right;
    font-size: 10.5px;
    font-weight: 600;
    color: var(--danger);
    background: rgb(var(--bg-rgb));
    font-variant-numeric: tabular-nums;
  }
</style>
