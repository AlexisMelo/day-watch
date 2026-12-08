<script lang="ts" module>
  export type IconName =
    | 'chevron-left'
    | 'chevron-right'
    | 'pin'
    | 'refresh'
    | 'settings'
    | 'video'
    | 'alert'
    | 'map-pin'
    | 'trash'
    | 'plus'
    | 'eye'
    | 'eye-off'
    | 'grip'
    | 'calendar'
    | 'close';
</script>

<script lang="ts">
  let { name, size = 16 }: { name: IconName; size?: number } = $props();
</script>

<svg
  width={size}
  height={size}
  viewBox="0 0 24 24"
  fill="none"
  stroke="currentColor"
  stroke-width="2"
  stroke-linecap="round"
  stroke-linejoin="round"
  aria-hidden="true"
>
  {#if name === 'chevron-left'}
    <path d="M15 6l-6 6 6 6" />
  {:else if name === 'chevron-right'}
    <path d="M9 6l6 6-6 6" />
  {:else if name === 'pin'}
    <path d="M9 4h6l-1 6 3 3v1H7v-1l3-3z" /><path d="M12 14v6" />
  {:else if name === 'refresh'}
    <path d="M4 12a8 8 0 0 1 13.7-5.6L20 9" /><path d="M20 4v5h-5" />
    <path d="M20 12a8 8 0 0 1-13.7 5.6L4 15" /><path d="M4 20v-5h5" />
  {:else if name === 'settings'}
    <path d="M4 7h9" /><path d="M17 7h3" /><circle cx="15" cy="7" r="2" />
    <path d="M4 17h3" /><path d="M11 17h9" /><circle cx="9" cy="17" r="2" />
  {:else if name === 'video'}
    <rect x="3" y="7" width="12" height="10" rx="2" /><path d="M15 10l5-3v10l-5-3z" />
  {:else if name === 'alert'}
    <path d="M12 4l9 16H3z" /><path d="M12 10v4" /><path d="M12 17.5v.01" />
  {:else if name === 'map-pin'}
    <path d="M12 21s-6-5.5-6-10a6 6 0 0 1 12 0c0 4.5-6 10-6 10z" /><circle cx="12" cy="11" r="2" />
  {:else if name === 'trash'}
    <path d="M4 7h16" /><path d="M10 11v6" /><path d="M14 11v6" />
    <path d="M6 7l1 13h10l1-13" /><path d="M9 7V4h6v3" />
  {:else if name === 'plus'}
    <path d="M12 5v14" /><path d="M5 12h14" />
  {:else if name === 'eye'}
    <path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z" /><circle cx="12" cy="12" r="3" />
  {:else if name === 'eye-off'}
    <path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z" /><circle cx="12" cy="12" r="3" /><path d="M3 3l18 18" />
  {:else if name === 'grip'}
    <path d="M20 14l-6 6" /><path d="M20 8L8 20" />
  {:else if name === 'calendar'}
    <rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18" /><path d="M8 3v4" /><path d="M16 3v4" />
  {:else if name === 'close'}
    <path d="M6 6l12 12" /><path d="M18 6L6 18" />
  {/if}
</svg>
