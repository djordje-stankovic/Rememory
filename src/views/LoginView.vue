<script setup lang="ts">
import { ref, reactive } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import { useAuth } from '../composables/useAuth'

const router = useRouter()
const route = useRoute()
const { login, isLoggedIn } = useAuth()

// Redirect if already logged in
if (isLoggedIn.value) {
  router.replace('/')
}

const form = reactive({
  email: '',
  password: '',
})

const isLoading = ref(false)
const error = ref<string | null>(null)

const handleSubmit = async () => {
  if (isLoading.value) return

  error.value = null
  isLoading.value = true

  try {
    const result = await login(form.email, form.password)
    if (result.success) {
      // Redirect to intended destination or home
      const redirect = route.query.redirect as string || '/'
      router.push(redirect)
    } else {
      error.value = result.error || 'Login failed'
    }
  } catch (e) {
    error.value = 'An unexpected error occurred'
  } finally {
    isLoading.value = false
  }
}
</script>

<template>
  <div class="min-h-screen bg-theme-secondary flex items-center justify-center p-4">
    <div class="w-full max-w-sm">
      <!-- Logo/Title -->
      <div class="text-center mb-8">
        <router-link to="/" class="inline-block no-underline">
          <h1 class="text-3xl font-serif font-semibold text-theme-primary">rememory</h1>
        </router-link>
        <p class="text-sm text-theme-muted mt-2">Sign in to your account</p>
      </div>

      <!-- Login Form Card -->
      <div class="bg-theme-primary border border-theme rounded-2xl p-6 shadow-lg">
        <form @submit.prevent="handleSubmit" class="space-y-5">
          <!-- Error message -->
          <div v-if="error" class="p-3 text-sm bg-red-500/10 border border-red-500/30 text-red-400 rounded-xl">
            {{ error }}
          </div>

          <div>
            <label class="block text-sm font-medium text-theme-primary mb-2">Email</label>
            <input
              v-model="form.email"
              type="email"
              required
              autocomplete="email"
              placeholder="you@example.com"
              class="w-full px-4 py-2.5 text-sm border border-theme bg-theme-tertiary text-theme-primary placeholder:text-theme-muted rounded-xl focus:outline-none focus:ring-2 focus:ring-[var(--accent-bg)] focus:border-transparent transition-all"
            />
          </div>

          <div>
            <label class="block text-sm font-medium text-theme-primary mb-2">Password</label>
            <input
              v-model="form.password"
              type="password"
              required
              autocomplete="current-password"
              placeholder="Enter your password"
              class="w-full px-4 py-2.5 text-sm border border-theme bg-theme-tertiary text-theme-primary placeholder:text-theme-muted rounded-xl focus:outline-none focus:ring-2 focus:ring-[var(--accent-bg)] focus:border-transparent transition-all"
            />
          </div>

          <button
            type="submit"
            :disabled="isLoading"
            class="w-full px-4 py-2.5 text-sm font-medium bg-[var(--accent-bg)] text-[var(--accent-text)] rounded-xl hover:opacity-90 transition-opacity disabled:opacity-50"
          >
            {{ isLoading ? 'Signing in...' : 'Sign in' }}
          </button>
        </form>
      </div>

      <!-- Register link -->
      <div class="mt-6 text-center">
        <p class="text-sm text-theme-muted">
          Don't have an account?
          <router-link to="/register" class="text-[var(--accent-text)] hover:underline">
            Create one
          </router-link>
        </p>
      </div>

      <!-- Guest access -->
      <div class="mt-4 text-center">
        <router-link to="/" class="text-sm text-theme-muted hover:text-theme-primary transition-colors">
          Continue as guest
        </router-link>
      </div>
    </div>
  </div>
</template>
