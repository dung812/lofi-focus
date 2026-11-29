<script lang="ts">
  import Segmented from '../ui/Segmented.svelte';
  import { t } from '../i18n/index.svelte';
  import DetailsView from './DetailsView.svelte';
  import HistoryView from './HistoryView.svelte';
  import OverviewView from './OverviewView.svelte';

  type Tab = 'overview' | 'details' | 'history';
  let tab = $state<Tab>('overview');
</script>

<div class="tabs">
  <Segmented
    label={t('stats.tabs')}
    value={tab}
    options={[
      { value: 'overview', label: t('stats.tab.overview') },
      { value: 'details', label: t('stats.tab.details') },
      { value: 'history', label: t('stats.tab.history') },
    ]}
    onchange={(v) => (tab = v)}
  />
</div>

{#if tab === 'overview'}
  <OverviewView />
{:else if tab === 'details'}
  <DetailsView />
{:else}
  <HistoryView />
{/if}

<style>
  .tabs {
    display: grid;
    justify-items: center;
    padding-bottom: var(--s-4);
  }
</style>
