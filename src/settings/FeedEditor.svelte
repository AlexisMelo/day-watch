<script lang="ts">
  import Icon from '../lib/Icon.svelte';
  import type { FeedConfig } from '../lib/types';

  export type TestState = { kind: 'pending' | 'ok' | 'error'; text: string };

  let {
    feed = $bindable(),
    palette,
    test,
    ontest,
    onremove,
  }: {
    feed: FeedConfig;
    palette: string[];
    test: TestState | undefined;
    ontest: () => void;
    onremove: () => void;
  } = $props();

  let showUrl = $state(false);
  let confirming = $state(false);

  function remove() {
    if (confirming) onremove();
    else {
      confirming = true;
      setTimeout(() => (confirming = false), 4000);
    }
  }
</script>

<div class="feed" class:disabled={!feed.enabled} style:--feed={feed.color}>
  <div class="row">
    <input
      type="checkbox"
      bind:checked={feed.enabled}
      aria-label="Afficher cet agenda"
      title={feed.enabled ? 'Affiché dans le widget' : 'Masqué du widget'}
    />
    <span class="dot"></span>
    <input class="name" bind:value={feed.name} placeholder="Nom (ex. Gmail perso)" maxlength="80" />
    <button class="remove" class:confirming onclick={remove} aria-label="Supprimer cet agenda" title="Supprimer">
      {#if confirming}Supprimer ?{:else}<Icon name="trash" size={15} />{/if}
    </button>
  </div>

  <div class="row">
    <input
      class="url"
      class:masked={!showUrl}
      bind:value={feed.url}
      placeholder="https://calendar.google.com/calendar/ical/…/basic.ics"
      autocomplete="off"
      spellcheck="false"
      aria-label="Lien iCal secret"
    />
    <button
      class="icon"
      onclick={() => (showUrl = !showUrl)}
      aria-label={showUrl ? 'Masquer le lien' : 'Afficher le lien'}
      title={showUrl ? 'Masquer le lien' : 'Afficher le lien'}
    >
      <Icon name={showUrl ? 'eye-off' : 'eye'} size={15} />
    </button>
    <button class="test-button" onclick={ontest} disabled={!feed.url.trim() || test?.kind === 'pending'}>Tester</button>
  </div>

  <div class="row colors" role="radiogroup" aria-label="Couleur">
    {#each palette as color (color)}
      <button
        class="swatch"
        class:selected={feed.color.toLowerCase() === color.toLowerCase()}
        style:background={color}
        role="radio"
        aria-checked={feed.color.toLowerCase() === color.toLowerCase()}
        aria-label="Couleur {color}"
        onclick={() => (feed.color = color)}
      ></button>
    {/each}
    <input type="color" bind:value={feed.color} aria-label="Autre couleur" title="Autre couleur" />
  </div>

  {#if test}
    <p class="test {test.kind}">{test.text}</p>
  {/if}
</div>

<style>
  .feed {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 10px 12px;
    border: 1px solid var(--line-strong);
    border-left: 4px solid var(--feed);
    border-radius: 0 8px 8px 0;
    background: var(--surface);
  }
  .feed.disabled {
    border-left-color: var(--line-strong);
  }
  .row {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .dot {
    width: 10px;
    height: 10px;
    border-radius: 50%;
    background: var(--feed);
    flex: none;
  }
  input:not([type]),
  .name,
  .url {
    flex: 1;
    min-width: 0;
    height: 30px;
    padding: 0 8px;
    border: 1px solid var(--line-strong);
    border-radius: 6px;
    background: transparent;
    color: var(--fg);
    font: inherit;
  }
  .name {
    font-weight: 600;
  }
  .url {
    font-family: Consolas, 'Cascadia Mono', monospace;
    font-size: 12px;
  }
  .url.masked {
    -webkit-text-security: disc;
  }
  button {
    font: inherit;
    cursor: pointer;
  }
  .icon,
  .remove {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 30px;
    height: 30px;
    padding: 0 6px;
    border: 0;
    border-radius: 6px;
    background: transparent;
    color: var(--fg-2);
  }
  .icon:hover,
  .remove:hover {
    background: var(--hover);
  }
  .remove.confirming {
    color: var(--danger);
    font-size: 12px;
  }
  .test-button {
    height: 30px;
    padding: 0 12px;
    border: 1px solid var(--line-strong);
    border-radius: 6px;
    background: transparent;
    color: var(--fg);
  }
  .test-button:disabled {
    color: var(--fg-3);
    cursor: default;
  }
  .colors {
    gap: 6px;
  }
  .swatch {
    width: 18px;
    height: 18px;
    padding: 0;
    border: 2px solid transparent;
    border-radius: 50%;
  }
  .swatch.selected {
    outline: 2px solid var(--fg);
    outline-offset: 1px;
  }
  input[type='color'] {
    width: 26px;
    height: 22px;
    padding: 0;
    border: 0;
    background: transparent;
    cursor: pointer;
  }
  .test {
    margin: 0;
    font-size: 12px;
  }
  .test.pending {
    color: var(--fg-3);
  }
  .test.ok {
    color: var(--success);
  }
  .test.error {
    color: var(--danger);
  }
</style>
