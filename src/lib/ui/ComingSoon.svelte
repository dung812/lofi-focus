<script lang="ts">
  import { t } from '../i18n/index.svelte';
</script>

<p class="soon">{t('panel.comingSoon')}</p>

<style>
  .soon {
    color: var(--c-text-dim);
    font-size: var(--fs-md);
    padding: var(--s-4) 0;
  }
</style>
