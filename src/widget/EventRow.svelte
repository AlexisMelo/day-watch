<script lang="ts">
  import { formatTimeRange } from '../lib/agenda';
  import Icon from '../lib/Icon.svelte';
  import type { AgendaItem, EventStatus } from '../lib/types';

  let {
    item,
    status,
    note,
    expanded,
    range,
    ontoggle,
    onjoin,
  }: {
    item: AgendaItem;
    status: EventStatus;
    note: string | null;
    expanded: boolean;
    range: { start: number; end: number };
    ontoggle: () => void;
    onjoin: (url: string) => void;
  } = $props();
</script>

<div class="event {status}" class:expanded style:--feed={item.color}>
  <button class="event-main" onclick={ontoggle} aria-expanded={expanded}>
    <span class="time">{formatTimeRange(item, range)}</span>
    <span class="body">
      <span class="title">
        {item.title}
        {#if item.meetingUrl}<span class="video" title="Lien visio"><Icon name="video" size={13} /></span>{/if}
      </span>
      {#if note}
        <span class="note">{note}</span>
      {:else}
        <span class="sub">{item.location ? `${item.feedName} · ${item.location}` : item.feedName}</span>
      {/if}
    </span>
  </button>
  {#if expanded}
    <div class="details">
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
    </div>
  {/if}
</div>

<style>
  .event {
    margin: 0 10px;
    border-left: 3px solid var(--feed);
  }
  .event-main {
    display: flex;
    gap: 10px;
    width: 100%;
    padding: 7px 8px;
    border: 0;
    background: transparent;
    color: inherit;
    font: inherit;
    text-align: left;
    cursor: pointer;
  }
  .event-main:hover {
    background: var(--hover);
  }
  .time {
    flex: none;
    min-width: 82px;
    font-size: 12px;
    color: var(--fg-2);
    font-variant-numeric: tabular-nums;
    padding-top: 1px;
  }
  .body {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
  }
  .title {
    color: var(--fg);
    overflow-wrap: anywhere;
  }
  .video {
    display: inline-flex;
    vertical-align: -2px;
    color: var(--accent);
  }
  .sub,
  .note {
    font-size: 11.5px;
    color: var(--fg-3);
    overflow-wrap: anywhere;
  }

  .past {
    border-left-color: color-mix(in srgb, var(--feed) 40%, transparent);
  }
  .past .time,
  .past .title {
    color: var(--fg-3);
  }

  .current {
    background: color-mix(in srgb, var(--feed) 16%, transparent);
  }
  .current .title {
    font-weight: 600;
  }
  .current .note,
  .upcoming .note {
    color: var(--fg-2);
    font-weight: 500;
  }

  .details {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 2px 10px 10px 100px;
    font-size: 12px;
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
    max-height: 160px;
    overflow: auto;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
    color: var(--fg-2);
  }
</style>
