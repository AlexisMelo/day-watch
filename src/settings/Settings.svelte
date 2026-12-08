<script lang="ts">
  import { onMount } from 'svelte';
  import { errorText, type Backend } from '../lib/backend';
  import { parseFeed } from '../lib/ical';
  import Icon from '../lib/Icon.svelte';
  import type { AppConfig, FeedConfig } from '../lib/types';
  import FeedEditor, { type TestState } from './FeedEditor.svelte';

  let { backend }: { backend: Backend } = $props();

  const PALETTE = ['#7F77DD', '#1D9E75', '#D85A30', '#D4537E', '#BA7517', '#378ADD', '#639922', '#E24B4A'];
  const REFRESH_CHOICES = [5, 10, 15, 30, 60];
  const START_HOURS = Array.from({ length: 24 }, (_, hour) => hour);
  const END_HOURS = Array.from({ length: 24 }, (_, hour) => hour + 1);

  let draft = $state<AppConfig | null>(null);
  let savedJson = $state('');
  let saving = $state(false);
  let message = $state<{ kind: 'ok' | 'error'; text: string } | null>(null);
  let tests = $state<Record<string, TestState>>({});

  const dirty = $derived(draft !== null && JSON.stringify(draft) !== savedJson);

  function load(config: AppConfig) {
    draft = structuredClone(config);
    savedJson = JSON.stringify(config);
  }

  function onExternalChange(config: AppConfig) {
    if (!draft || !dirty) {
      load(config);
      return;
    }
    // Modifications en cours : on ne reprend que l'épinglage, changé depuis le widget ou l'icône.
    draft.alwaysOnTop = config.alwaysOnTop;
    const saved = JSON.parse(savedJson) as AppConfig;
    saved.alwaysOnTop = config.alwaysOnTop;
    savedJson = JSON.stringify(saved);
  }

  function addFeed() {
    if (!draft) return;
    const used = new Set(draft.feeds.map((feed) => feed.color.toUpperCase()));
    const color = PALETTE.find((c) => !used.has(c)) ?? PALETTE[draft.feeds.length % PALETTE.length];
    draft.feeds.push({ id: crypto.randomUUID(), name: '', url: '', color, enabled: true });
  }

  function removeFeed(id: string) {
    if (!draft) return;
    draft.feeds = draft.feeds.filter((feed) => feed.id !== id);
    delete tests[id];
  }

  async function testFeed(feed: FeedConfig) {
    tests[feed.id] = { kind: 'pending', text: 'Test en cours…' };
    try {
      const body = await backend.testFeed(feed.url);
      const parsed = parseFeed(body);
      const count = parsed.items.length;
      if (!feed.name.trim() && parsed.calendarName) feed.name = parsed.calendarName;
      tests[feed.id] = { kind: 'ok', text: `Lien valide · ${count} événement${count > 1 ? 's' : ''}` };
    } catch (e) {
      tests[feed.id] = { kind: 'error', text: errorText(e) };
    }
  }

  async function save() {
    if (!draft) return;
    saving = true;
    message = null;
    try {
      load(await backend.saveConfig($state.snapshot(draft)));
      message = { kind: 'ok', text: 'Réglages enregistrés' };
    } catch (e) {
      message = { kind: 'error', text: errorText(e) };
    } finally {
      saving = false;
    }
  }

  function close() {
    void backend.closeWindow();
  }

  onMount(() => {
    let off: (() => void) | undefined;
    let disposed = false;
    backend
      .onConfigChanged(onExternalChange)
      .then((unlisten) => (disposed ? unlisten() : (off = unlisten)))
      .catch(() => {});
    backend
      .getConfig()
      .then(load)
      .catch((e) => (message = { kind: 'error', text: errorText(e) }));
    return () => {
      disposed = true;
      off?.();
    };
  });
</script>

<main>
  <header>
    <h1><Icon name="calendar" size={20} /> Réglages</h1>
    {#if backend.demo}<span class="badge">Mode démo : rien n'est enregistré sur le disque</span>{/if}
  </header>

  {#if draft}
    <section>
      <div class="section-head">
        <h2>Agendas</h2>
        <button class="secondary" onclick={addFeed}><Icon name="plus" size={15} /> Ajouter un agenda</button>
      </div>
      {#if draft.feeds.length === 0}
        <p class="hint">Aucun agenda pour l'instant. Ajoute le lien iCal secret de chacun de tes agendas.</p>
      {/if}
      <div class="feeds">
        {#each draft.feeds as feed, index (feed.id)}
          <FeedEditor
            bind:feed={draft.feeds[index]}
            palette={PALETTE}
            test={tests[feed.id]}
            ontest={() => testFeed(draft!.feeds[index])}
            onremove={() => removeFeed(feed.id)}
          />
        {/each}
      </div>

      <details>
        <summary>Où trouver le lien iCal de chaque agenda ?</summary>
        <div class="help">
          <p><strong>Gmail / Google Agenda</strong> (sur ordinateur, calendar.google.com) : ⚙️ Paramètres → dans la colonne de gauche, clique sur l'agenda → <em>Intégrer l'agenda</em> → copie <em>Adresse secrète au format iCal</em>. Pour un agenda partagé avec toi, cette adresse n'apparaît que si tu as les droits nécessaires.</p>
          <p><strong>Outlook.com / Hotmail</strong> (outlook.live.com) : ⚙️ Paramètres → Calendrier → <em>Calendriers partagés</em> → <em>Publier un calendrier</em> → choisis l'agenda et <em>Peut afficher tous les détails</em> → Publier → copie le lien <em>ICS</em>.</p>
          <p>Ces liens donnent accès en lecture à tes rendez-vous : ils restent uniquement sur ce PC, dans le fichier de réglages de Day watch. En cas de fuite, réinitialise-les depuis Google ou Outlook.</p>
        </div>
      </details>
    </section>

    <section>
      <h2>Affichage</h2>
      <label class="field">
        <span>Actualiser les agendas toutes les</span>
        <select bind:value={draft.refreshMinutes}>
          {#each REFRESH_CHOICES as minutes (minutes)}
            <option value={minutes}>{minutes} min</option>
          {/each}
        </select>
      </label>
      <div class="field">
        <span id="day-range-label">Plage horaire affichée</span>
        <span class="hours" role="group" aria-labelledby="day-range-label">
          de
          <select aria-label="Heure de début" bind:value={draft.dayStartHour}>
            {#each START_HOURS as hour (hour)}
              <option value={hour} disabled={hour >= draft.dayEndHour}>{hour} h</option>
            {/each}
          </select>
          à
          <select aria-label="Heure de fin" bind:value={draft.dayEndHour}>
            {#each END_HOURS as hour (hour)}
              <option value={hour} disabled={hour <= draft.dayStartHour}>{hour} h</option>
            {/each}
          </select>
        </span>
      </div>
      <p class="note">Cette plage remplit la hauteur du widget ; fais défiler pour voir le reste de la journée.</p>
      <label class="field">
        <span>Opacité du fond</span>
        <span class="range">
          <input
            type="range"
            min="30"
            max="100"
            step="5"
            value={Math.round(draft.opacity * 100)}
            oninput={(e) => (draft!.opacity = Number(e.currentTarget.value) / 100)}
          />
          <output>{Math.round(draft.opacity * 100)} %</output>
        </span>
      </label>
      <label class="check">
        <input type="checkbox" bind:checked={draft.alwaysOnTop} />
        <span>Toujours au premier plan</span>
      </label>
      <label class="check">
        <input type="checkbox" bind:checked={draft.hideDeclined} />
        <span>Masquer les invitations que j'ai refusées</span>
      </label>
      <label class="check">
        <input type="checkbox" bind:checked={draft.autostart} />
        <span>Lancer Day watch au démarrage de Windows <small>(version installée uniquement)</small></span>
      </label>
    </section>
  {:else if !message}
    <p class="hint">Chargement…</p>
  {/if}

  <footer>
    {#if message}
      <p class="message {message.kind}" role="status">{message.text}</p>
    {:else if dirty}
      <p class="message">Modifications non enregistrées</p>
    {:else}
      <span></span>
    {/if}
    <div class="buttons">
      <button class="secondary" onclick={close}>{dirty ? 'Fermer sans enregistrer' : 'Fermer'}</button>
      <button class="primary" onclick={save} disabled={!draft || saving || !dirty}>
        {saving ? 'Enregistrement…' : 'Enregistrer'}
      </button>
    </div>
  </footer>
</main>

<style>
  :global(body.settings-body) {
    margin: 0;
    background: rgb(var(--bg-rgb));
    color: var(--fg);
  }
  main {
    display: flex;
    flex-direction: column;
    min-height: 100vh;
  }
  header {
    display: flex;
    align-items: center;
    gap: 12px;
    flex-wrap: wrap;
    padding: 18px 20px 6px;
  }
  h1 {
    display: flex;
    align-items: center;
    gap: 8px;
    margin: 0;
    font-size: 20px;
    font-weight: 600;
  }
  h2 {
    margin: 0;
    font-size: 15px;
    font-weight: 600;
  }
  .badge {
    padding: 2px 8px;
    border-radius: 6px;
    font-size: 12px;
    background: color-mix(in srgb, var(--accent) 16%, transparent);
    color: var(--accent);
  }
  section {
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 14px 20px;
  }
  .section-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }
  .feeds {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
  .hint {
    margin: 0;
    color: var(--fg-2);
  }
  details {
    border: 1px solid var(--line-strong);
    border-radius: 8px;
    padding: 8px 12px;
  }
  summary {
    cursor: pointer;
    color: var(--accent);
  }
  .help p {
    margin: 8px 0 0;
    color: var(--fg-2);
    line-height: 1.5;
  }
  .help strong {
    color: var(--fg);
  }
  .field {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
  }
  .hours {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    color: var(--fg-2);
  }
  .note {
    margin: -6px 0 0;
    font-size: 12px;
    color: var(--fg-3);
  }
  .range {
    display: inline-flex;
    align-items: center;
    gap: 8px;
  }
  output {
    min-width: 42px;
    text-align: right;
    font-variant-numeric: tabular-nums;
  }
  select {
    height: 30px;
    padding: 0 6px;
    border: 1px solid var(--line-strong);
    border-radius: 6px;
    background: var(--surface);
    color: var(--fg);
    font: inherit;
  }
  .check {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  small {
    color: var(--fg-3);
  }
  footer {
    position: sticky;
    bottom: 0;
    margin-top: auto;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 12px 20px;
    border-top: 1px solid var(--line);
    background: rgb(var(--bg-rgb));
  }
  .message {
    margin: 0;
    font-size: 12.5px;
    color: var(--fg-2);
  }
  .message.ok {
    color: var(--success);
  }
  .message.error {
    color: var(--danger);
  }
  .buttons {
    display: flex;
    gap: 8px;
    flex: none;
  }
  button {
    font: inherit;
    cursor: pointer;
  }
  .secondary,
  .primary {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    height: 32px;
    padding: 0 14px;
    border-radius: 6px;
  }
  .secondary {
    border: 1px solid var(--line-strong);
    background: transparent;
    color: var(--fg);
  }
  .secondary:hover {
    background: var(--hover);
  }
  .primary {
    border: 0;
    background: var(--accent);
    color: var(--on-accent);
  }
  .primary:disabled {
    opacity: 0.5;
    cursor: default;
  }
</style>
