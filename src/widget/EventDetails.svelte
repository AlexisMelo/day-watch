<script lang="ts">
  import { formatTimeRange } from '../lib/agenda';
  import Icon from '../lib/Icon.svelte';
  import type { AgendaItem } from '../lib/types';

  let {
    item,
    range,
    note,
    onclose,
    onjoin,
  }: {
    item: AgendaItem;
    range: { start: number; end: number };
    note: string | null;
    onclose: () => void;
    onjoin: (url: string) => void;
  } = $props();
</script>

<section class="details" style:--feed={item.color} aria-label="Détails du rendez-vous">
  <div class="head">
    <h2 class="title">{item.title}</h2>
    <button class="close" aria-label="Fermer" title="Fermer" onclick={onclose}>
      <Icon name="close" size={14} />
    </button>
  </div>
  <div class="when">
    {item.allDay ? 'Journée entière' : formatTimeRange(item, range)}{#if note}<span class="note"> · {note}</span>{/if}
  </div>
  <div class="line">{item.feedName}</div>
  {#if item.location}
    <div class="line"><Icon name="map-pin" size={13} /> {item.location}</div>
  {/if}
  {#if item.meetingUrl}
    <button class="join" onclick={() => onjoin(item.meetingUrl!)}>
      <Icon name="video" size={14} /> Rejoindre la visio
    </button>
  {/if}
  {#if item.description}
    <p class="description">{item.description}</p>
  {/if}
</section>

<style>
  .details {
    position: absolute;
    left: 0;
    right: 0;
    bottom: 0;
    max-height: 65%;
    overflow-y: auto;
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 10px 12px 12px;
    border-top: 3px solid var(--feed);
    background: var(--surface);
    box-shadow: 0 -6px 16px rgb(0 0 0 / 0.18);
    font-size: 12px;
    color: var(--fg-2);
    z-index: 5;
  }
  .head {
    display: flex;
    align-items: flex-start;
    gap: 8px;
  }
  .title {
    flex: 1;
    margin: 0;
    font-size: 13.5px;
    font-weight: 600;
    color: var(--fg);
    overflow-wrap: anywhere;
  }
  .close {
    display: inline-flex;
    flex: none;
    padding: 4px;
    border: 0;
    border-radius: 6px;
    background: transparent;
    color: var(--fg-2);
    cursor: pointer;
  }
  .close:hover {
    background: var(--hover);
    color: var(--fg);
  }
  .when {
    color: var(--fg);
    font-variant-numeric: tabular-nums;
  }
  .note {
    color: var(--fg-2);
  }
  .line {
    display: flex;
    align-items: center;
    gap: 4px;
    overflow-wrap: anywhere;
  }
  .join {
    align-self: flex-start;
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 4px 10px;
    border: 1px solid var(--accent);
    border-radius: 6px;
    background: transparent;
    color: var(--accent);
    font: inherit;
    cursor: pointer;
  }
  .join:hover {
    background: color-mix(in srgb, var(--accent) 12%, transparent);
  }
  .description {
    margin: 0;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
</style>
