<template>
  <div class="login-page">
    <div class="login-page__glow login-page__glow--a"></div>
    <div class="login-page__glow login-page__glow--b"></div>

    <button class="login-page__theme" :title="ui.isDark ? '切换到浅色' : '切换到深色'" @click="ui.toggleTheme()">
      <AppIcon :name="ui.isDark ? 'sun' : 'moon'" :size="17" />
    </button>

    <div class="login-card">
      <div class="login-card__brand">
        <div class="login-card__logo">
          <AppIcon name="server" :size="20" />
        </div>
        <div>
          <h1 class="login-card__title">TS3 控制台</h1>
          <p class="login-card__subtitle">TeamSpeak 3 服务器管理面板</p>
        </div>
      </div>

      <form class="login-card__form" novalidate @submit.prevent="submit">
        <FormField label="用户名" :error="errors.username" required>
          <input
            v-model="form.username"
            class="input"
            :class="{ 'input--error': errors.username }"
            type="text"
            name="username"
            autocomplete="username"
            placeholder="请输入管理员用户名"
            maxlength="64"
            :disabled="auth.loading"
            autofocus
          />
        </FormField>

        <FormField label="密码" :error="errors.password" required>
          <div class="pw-wrap">
            <input
              v-model="form.password"
              class="input"
              :class="{ 'input--error': errors.password }"
              :type="showPassword ? 'text' : 'password'"
              name="password"
              autocomplete="current-password"
              placeholder="请输入密码"
              maxlength="128"
              :disabled="auth.loading"
            />
            <button
              type="button"
              class="pw-toggle"
              :aria-label="showPassword ? '隐藏密码' : '显示密码'"
              @click="showPassword = !showPassword"
            >
              <AppIcon :name="showPassword ? 'close' : 'shield'" :size="15" />
            </button>
          </div>
        </FormField>

        <div v-if="formError" class="login-card__error">
          <AppIcon name="warning" :size="15" />
          <span>{{ formError }}</span>
        </div>

        <button class="btn btn--primary btn--block login-card__submit" type="submit" :disabled="auth.loading">
          <AppIcon v-if="!auth.loading" name="login" :size="16" />
          <span>{{ auth.loading ? '登录中…' : '登录控制台' }}</span>
        </button>

        <div class="login-card__foot">
          <AppIcon name="shield" :size="13" />
          <span>JWT 鉴权 · CSRF 双提交校验 · 登录失败 5 次/分钟限流</span>
        </div>
      </form>
    </div>
  </div>
</template>

<script setup>
import { computed, reactive, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAuthStore } from '../stores/auth.js'
import { useUiStore } from '../stores/ui.js'
import FormField from '../components/FormField.vue'
import AppIcon from '../components/AppIcon.vue'

const auth = useAuthStore()
const ui = useUiStore()
const router = useRouter()
const route = useRoute()

const form = reactive({ username: '', password: '' })
const touched = reactive({ username: false, password: false })
const showPassword = ref(false)
const formError = ref('')

const errors = computed(() => {
  const e = { username: '', password: '' }
  if (touched.username) {
    if (!form.username.trim()) e.username = '请输入用户名'
    else if (form.username.length > 64) e.username = '用户名过长'
  }
  if (touched.password) {
    if (!form.password) e.password = '请输入密码'
    else if (form.password.length > 128) e.password = '密码过长'
  }
  return e
})

const canSubmit = computed(() => form.username.trim().length > 0 && form.password.length > 0)

async function submit() {
  touched.username = true
  touched.password = true
  formError.value = ''
  if (!canSubmit.value) return

  try {
    await auth.login(form.username, form.password)
    ui.toast(`欢迎回来，${auth.username}`, 'success')
    const redirect = typeof route.query.redirect === 'string' ? route.query.redirect : '/'
    // 只接受站内相对路径，避免开放重定向
    const safe = redirect.startsWith('/') && !redirect.startsWith('//') ? redirect : '/'
    router.replace(safe)
  } catch (err) {
    formError.value = err.message || '登录失败，请检查用户名和密码'
    form.password = ''
    touched.password = false
  }
}
</script>

<style scoped>
.login-page {
  position: relative;
  min-height: 100vh;
  display: grid;
  place-items: center;
  padding: var(--space-5);
  background: var(--color-bg);
  overflow: hidden;
}

.login-page__glow {
  position: absolute;
  border-radius: 50%;
  filter: blur(110px);
  opacity: 0.5;
  pointer-events: none;
}

.login-page__glow--a {
  width: 460px;
  height: 460px;
  top: -140px;
  left: -100px;
  background: var(--color-primary);
  opacity: 0.22;
}

.login-page__glow--b {
  width: 380px;
  height: 380px;
  bottom: -120px;
  right: -80px;
  background: var(--color-info);
  opacity: 0.14;
}

.login-page__theme {
  position: absolute;
  top: var(--space-5);
  right: var(--space-5);
  width: 36px;
  height: 36px;
  display: grid;
  place-items: center;
  border-radius: var(--radius-sm);
  border: 1px solid var(--color-border);
  background: var(--color-surface);
  color: var(--color-text-soft);
  z-index: 2;
  transition: background var(--transition-fast), color var(--transition-fast);
}

.login-page__theme:hover {
  background: var(--color-surface-2);
  color: var(--color-text);
}

.login-card {
  position: relative;
  z-index: 1;
  width: 100%;
  max-width: 400px;
  padding: var(--space-7) var(--space-6) var(--space-6);
  background: var(--color-surface);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-lg);
}

.login-card__brand {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  margin-bottom: var(--space-6);
}

.login-card__logo {
  width: 42px;
  height: 42px;
  flex-shrink: 0;
  display: grid;
  place-items: center;
  border-radius: var(--radius-md);
  background: linear-gradient(135deg, var(--color-primary), var(--color-primary-strong));
  color: var(--color-primary-text);
}

.login-card__title {
  font-size: 19px;
  font-weight: 660;
  letter-spacing: -0.3px;
}

.login-card__subtitle {
  margin-top: 2px;
  font-size: 12px;
  color: var(--color-text-muted);
}

.login-card__form {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
}

.pw-wrap {
  position: relative;
}

.pw-wrap .input {
  padding-right: 38px;
}

.pw-toggle {
  position: absolute;
  top: 50%;
  right: 6px;
  transform: translateY(-50%);
  width: 28px;
  height: 28px;
  display: grid;
  place-items: center;
  border-radius: var(--radius-sm);
  color: var(--color-text-muted);
  transition: background var(--transition-fast), color var(--transition-fast);
}

.pw-toggle:hover {
  background: var(--color-surface-2);
  color: var(--color-text-soft);
}

.login-card__error {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 8px 11px;
  border-radius: var(--radius-sm);
  background: var(--color-danger-soft);
  color: var(--color-danger);
  font-size: 12.5px;
  line-height: 1.5;
}

.login-card__submit {
  height: 40px;
  margin-top: var(--space-1);
}

.login-card__foot {
  display: flex;
  align-items: center;
  gap: 5px;
  margin-top: var(--space-1);
  font-size: 11px;
  color: var(--color-text-muted);
  line-height: 1.5;
}

@media (max-width: 480px) {
  .login-card {
    padding: var(--space-6) var(--space-4) var(--space-5);
  }
}
</style>
