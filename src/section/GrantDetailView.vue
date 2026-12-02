<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import { getGrant, getModelVersion, type GrantView, type ModelVersionView } from '../api/domain';

const props = defineProps<{ grantId: string }>();
const router = useRouter();
const loading = ref(true);
const error = ref('');
const grant = ref<GrantView | null>(null);
const model = ref<ModelVersionView | null>(null);

const rightEntries = computed(() => {
  const rights = grant.value?.rights;
  if (!rights || typeof rights !== 'object') return [];
  return Object.entries(rights as Record<string, unknown>).map(([key, value]) => ({
    key,
    value,
    type: typeof value === 'boolean' ? 'boolean' : typeof value === 'number' ? 'number' : 'string',
  }));
});

const validityText = computed(() => {
  const v = grant.value?.validity;
  if (!v) return '未设置';
  const start = v.startsAt ? new Date(v.startsAt * 1000).toLocaleDateString('zh-CN') : '';
  if (v.kind === 'PERPETUAL') return `永久（自 ${start}）`;
  const end = v.serviceUntil ? new Date(v.serviceUntil * 1000).toLocaleDateString('zh-CN') : '';
  const grace = v.commercialGraceUntil ? new Date(v.commercialGraceUntil * 1000).toLocaleDateString('zh-CN') : '';
  return `${start} ~ ${end}（宽限至 ${grace}）`;
});

onMounted(async () => {
  try {
    grant.value = await getGrant(props.grantId);
    if (grant.value?.modelVersionId) {
      model.value = await getModelVersion(grant.value.modelVersionId);
    }
  } catch (e) {
    error.value = e instanceof Error ? e.message : '授权详情读取失败';
  } finally {
    loading.value = false;
  }
});
</script>

<template>
  <section class="license-grant-detail">
    <div class="license-back-bar">
      <button class="button-secondary" @click="router.push('/grants')">← 返回授权列表</button>
    </div>
    <p v-if="loading" class="license-hint">正在读取授权详情…</p>
    <p v-else-if="error" class="license-message danger">{{ error }}</p>
    <template v-else-if="grant">
      <h2>授权详情</h2>
      <p class="license-hint">grantId: {{ grant.grantId }}</p>

      <section class="panel">
        <h3>基本信息</h3>
        <dl class="license-detail-grid">
          <div><dt>客户</dt><dd>{{ grant.customerId }}</dd></div>
          <div><dt>产品</dt><dd>{{ grant.productId }}</dd></div>
          <div><dt>状态</dt><dd><span :class="grant.state === 'ENABLED' ? 'badge-success' : 'badge-warning'" class="badge">{{ grant.state === 'ENABLED' ? '生效' : grant.state === 'SUSPENDED' ? '已暂停' : '草稿' }}</span></dd></div>
          <div><dt>对象</dt><dd>{{ grant.subjectKind }}</dd></div>
          <div><dt>资格</dt><dd>{{ grant.eligibilityKind }}</dd></div>
          <div><dt>模式</dt><dd>{{ grant.mode }}</dd></div>
          <div><dt>修订</dt><dd>r{{ grant.grantRevision }} · v{{ grant.grantStateVersion }}</dd></div>
          <div><dt>有效期</dt><dd>{{ validityText }}</dd></div>
        </dl>
      </section>

      <section class="panel" v-if="rightEntries.length">
        <h3>商业权益</h3>
        <div class="license-rights-grid">
          <div v-for="entry in rightEntries" :key="entry.key" class="license-right-card">
            <span class="license-right-label">{{ entry.key }}</span>
            <template v-if="entry.type === 'boolean'">
              <span :class="entry.value ? 'badge-success' : 'badge-muted'" class="badge">{{ entry.value ? '启用' : '未启用' }}</span>
            </template>
            <template v-else>
              <span class="license-right-value">{{ entry.value }}</span>
            </template>
          </div>
        </div>
      </section>
      <section class="panel" v-else>
        <h3>商业权益</h3>
        <p class="license-hint">当前授权未冻结权益值。</p>
      </section>

      <section class="panel" v-if="grant.limiterPolicies?.length">
        <h3>限流策略</h3>
        <table class="license-table">
          <thead><tr><th>服务</th><th>资源</th><th>窗口</th></tr></thead>
          <tbody>
            <tr v-for="(lp, i) in grant.limiterPolicies" :key="i">
              <td>{{ lp.serviceCode }}</td>
              <td>{{ lp.resourceCode }}</td>
              <td>
                <span v-for="(l, j) in lp.limits" :key="j" class="license-limit-chip">
                  {{ l.count }} / {{ l.window }} {{ l.unit }}
                </span>
              </td>
            </tr>
          </tbody>
        </table>
      </section>
      <section class="panel" v-else>
        <h3>限流策略</h3>
        <p class="license-hint">当前授权未配置限流策略。</p>
      </section>
    </template>
  </section>
</template>

<style scoped>
.license-grant-detail { padding: 0 0 24px; }
.license-detail-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); gap: 12px; }
.license-detail-grid dt { font-size: 12px; color: var(--sure-text-secondary, #8899aa); margin-bottom: 4px; }
.license-detail-grid dd { font-size: 14px; font-weight: 500; }
.license-rights-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(180px, 1fr)); gap: 12px; }
.license-right-card { border: 1px solid var(--sure-border, #2a3a4a); border-radius: 8px; padding: 12px; display: flex; flex-direction: column; gap: 6px; }
.license-right-label { font-size: 12px; color: var(--sure-text-secondary, #8899aa); }
.license-right-value { font-size: 20px; font-weight: 600; }
.license-limit-chip { display: inline-block; background: var(--sure-bg-tertiary, #1a2a3a); border-radius: 4px; padding: 2px 8px; margin: 2px; font-size: 12px; }
.badge { display: inline-block; padding: 2px 10px; border-radius: 12px; font-size: 12px; font-weight: 500; }
.badge-success { background: var(--sure-success-bg, #1a3a2a); color: var(--sure-success, #4ade80); }
.badge-warning { background: var(--sure-warning-bg, #3a2a1a); color: var(--sure-warning, #fbbf24); }
.badge-muted { background: var(--sure-bg-tertiary, #1a2a3a); color: var(--sure-text-secondary, #8899aa); }
.license-table { width: 100%; border-collapse: collapse; }
.license-table th, .license-table td { padding: 8px 12px; text-align: left; border-bottom: 1px solid var(--sure-border, #2a3a4a); }
</style>
