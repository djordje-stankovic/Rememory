<script setup lang="ts">
import { useRouter } from 'vue-router'

const router = useRouter()

const navigateToApp = () => {
  router.push('/explore')
}
</script>

<template>
  <div class="min-h-screen bg-theme-primary text-theme-primary font-sans selection:bg-ink-300 dark:selection:bg-ink-600 selection:text-theme-primary">
    <!-- Hero Section -->
    <header class="relative overflow-hidden pt-32 pb-20 sm:pt-40 sm:pb-24">
      <div class="absolute inset-0 -z-10">
        <div class="absolute inset-0 bg-theme-primary"></div>
        <!-- Subtle decorative element -->
        <div class="absolute top-0 right-0 -translate-y-12 translate-x-12 blur-3xl opacity-10 transform-gpu">
          <div class="aspect-[1155/678] w-[72.1875rem] bg-gradient-to-tr from-ink-400 to-ink-300" style="clip-path: polygon(74.1% 44.1%, 100% 61.6%, 97.5% 26.9%, 85.5% 0.1%, 80.7% 2%, 72.5% 32.5%, 60.2% 62.4%, 52.4% 68.1%, 47.5% 58.3%, 45.2% 34.5%, 27.5% 76.7%, 0.1% 64.9%, 17.9% 100%, 27.6% 76.8%, 76.1% 97.7%, 74.1% 44.1%)"></div>
        </div>
      </div>

      <div class="mx-auto max-w-7xl px-6 lg:px-8 relative">
        <div class="mx-auto max-w-2xl text-center">
          <div class="inline-flex items-center px-3 py-1 text-sm font-medium text-theme-secondary border border-theme mb-8 bg-theme-secondary">
            <span>Introducing Rememory</span>
          </div>
          <h1 class="text-5xl font-bold tracking-tight text-theme-primary sm:text-7xl mb-8 font-serif">
            Preserve Your Family's Legacy
          </h1>
          <p class="mt-6 text-lg leading-8 text-theme-secondary font-serif">
            A secure, encyclopedia-style archive for your family's photographs, stories, and memories.
            Visualize relationships, track timelines, and keep your history alive.
          </p>
          <div class="mt-10 flex items-center justify-center gap-x-6">
            <button
              @click="navigateToApp"
              class="bg-[var(--accent-bg)] text-[var(--accent-text)] px-8 py-3.5 text-sm font-semibold shadow-sm hover:opacity-90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink-400 transition-all duration-200"
            >
              Start Your Archive
            </button>
            <a href="#features" class="text-sm font-semibold leading-6 text-theme-secondary hover:text-theme-primary transition-colors no-underline">
              Learn more <span aria-hidden="true">&rarr;</span>
            </a>
          </div>
        </div>

        <!-- Hero Visual/Mockup Placeholder -->
        <div class="mt-16 sm:mt-24 relative">
          <div class="w-full bg-theme-secondary p-2 border border-theme shadow-lg">
            <div class="bg-theme-tertiary overflow-hidden aspect-video relative flex items-center justify-center group">
              <!-- Placeholder content -->
              <div class="text-center p-8">
                <div class="w-24 h-24 mx-auto mb-4 border-2 border-theme flex items-center justify-center">
                  <svg xmlns="http://www.w3.org/2000/svg" class="w-12 h-12 text-theme-muted" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M12 4.354a4 4 0 110 5.292M15 21H3v-1a6 6 0 0112 0v1zm0 0h6v-1a6 6 0 00-9-5.197M13 7a4 4 0 11-8 0 4 4 0 018 0z" />
                  </svg>
                </div>
                <p class="text-theme-muted font-serif">Interactive Graph Visualization & Gallery</p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </header>

    <!-- Features Section -->
    <section id="features" class="py-24 sm:py-32 bg-theme-secondary border-y border-theme">
      <div class="mx-auto max-w-7xl px-6 lg:px-8">
        <div class="mx-auto max-w-2xl lg:text-center">
          <h2 class="text-base font-semibold leading-7 text-theme-muted uppercase tracking-wider">Features</h2>
          <p class="mt-2 text-3xl font-bold tracking-tight text-theme-primary sm:text-4xl font-serif">Everything you need to remember</p>
          <p class="mt-6 text-lg leading-8 text-theme-secondary font-serif">
            From scanning old photo albums to building comprehensive biographies, Rememory gives you the tools to organize generations of history.
          </p>
        </div>
        <div class="mx-auto mt-16 max-w-2xl sm:mt-20 lg:mt-24 lg:max-w-none">
          <dl class="grid max-w-xl grid-cols-1 gap-x-8 gap-y-16 lg:max-w-none lg:grid-cols-3">

            <!-- Feature 1 -->
            <div class="flex flex-col items-start p-6 transition-colors hover:bg-theme-tertiary border border-transparent hover:border-theme">
              <div class="p-2 border border-theme bg-theme-tertiary">
                <svg xmlns="http://www.w3.org/2000/svg" class="h-6 w-6 text-theme-primary" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 9a2 2 0 012-2h.93a2 2 0 001.664-.89l.812-1.22A2 2 0 0110.07 4h3.86a2 2 0 011.664.89l.812 1.22A2 2 0 0018.07 7H19a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V9z" />
                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 13a3 3 0 11-6 0 3 3 0 016 0z" />
                </svg>
              </div>
              <dt class="mt-4 font-semibold text-theme-primary font-serif text-lg">Smart Photos & Tagging</dt>
              <dd class="mt-2 leading-7 text-theme-secondary">
                Upload or scan photos. Our smart tagging system helps you identify people, places, and dates to keep everything organized.
              </dd>
            </div>

            <!-- Feature 2 -->
            <div class="flex flex-col items-start p-6 transition-colors hover:bg-theme-tertiary border border-transparent hover:border-theme">
              <div class="p-2 border border-theme bg-theme-tertiary">
                <svg xmlns="http://www.w3.org/2000/svg" class="h-6 w-6 text-theme-primary" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253" />
                </svg>
              </div>
              <dt class="mt-4 font-semibold text-theme-primary font-serif text-lg">Encyclopedia Profiles</dt>
              <dd class="mt-2 leading-7 text-theme-secondary">
                Create detailed profiles for every family member. Record biographies, anecdotes, and view a life timeline of events.
              </dd>
            </div>

            <!-- Feature 3 -->
            <div class="flex flex-col items-start p-6 transition-colors hover:bg-theme-tertiary border border-transparent hover:border-theme">
              <div class="p-2 border border-theme bg-theme-tertiary">
                <svg xmlns="http://www.w3.org/2000/svg" class="h-6 w-6 text-theme-primary" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z" />
                </svg>
              </div>
              <dt class="mt-4 font-semibold text-theme-primary font-serif text-lg">Relationship Graph</dt>
              <dd class="mt-2 leading-7 text-theme-secondary">
                Explore connections visually. See how friends and family are connected through an interactive relationship network.
              </dd>
            </div>

          </dl>
        </div>
      </div>
    </section>

    <!-- Privacy/Tech Section -->
    <section class="relative isolate overflow-hidden bg-theme-primary py-16 sm:py-24 lg:py-32">
      <div class="mx-auto max-w-7xl px-6 lg:px-8">
        <div class="mx-auto grid max-w-2xl grid-cols-1 gap-x-8 gap-y-16 lg:max-w-none lg:grid-cols-2">
          <div class="max-w-xl lg:max-w-lg">
            <h2 class="text-3xl font-bold tracking-tight text-theme-primary sm:text-4xl font-serif">Private & Local First</h2>
            <p class="mt-4 text-lg leading-8 text-theme-secondary font-serif">
              Your memories belong to you. Rememory runs entirely in your browser using local storage and on-device AI models.
            </p>
            <div class="mt-6 max-w-xl space-y-8 text-base leading-7 text-theme-secondary">
              <div class="relative pl-9">
                <dt class="inline font-semibold text-theme-primary">
                  <svg class="absolute left-1 top-1 h-5 w-5 text-theme-muted" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
                    <path fill-rule="evenodd" d="M10 1a4.5 4.5 0 00-4.5 4.5V9H5a2 2 0 00-2 2v6a2 2 0 002 2h10a2 2 0 002-2v-6a2 2 0 00-2-2h-.5V5.5A4.5 4.5 0 0010 1zm3 8V5.5a3 3 0 10-6 0V9h6z" clip-rule="evenodd" />
                  </svg>
                  Secure Storage.
                </dt>
                <dd class="inline"> Data is stored locally using Dexie.js (IndexedDB wrapper).</dd>
              </div>
              <div class="relative pl-9">
                <dt class="inline font-semibold text-theme-primary">
                  <svg class="absolute left-1 top-1 h-5 w-5 text-theme-muted" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
                    <path d="M10 2a6 6 0 00-6 6v3.586l-.707.707A1 1 0 004 14h12a1 1 0 00.707-1.707L16 11.586V8a6 6 0 00-6-6zM10 18a3 3 0 01-3-3h6a3 3 0 01-3 3z" />
                  </svg>
                  On-Device AI.
                </dt>
                <dd class="inline"> Face detection and smart features run on your hardware using ONNX Runtime.</dd>
              </div>
              <div class="relative pl-9">
                <dt class="inline font-semibold text-theme-primary">
                  <svg class="absolute left-1 top-1 h-5 w-5 text-theme-muted" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
                    <path fill-rule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7-4a1 1 0 11-2 0 1 1 0 012 0zM9 9a.75.75 0 000 1.5h.253a.25.25 0 01.244.304l-.459 2.066A1.75 1.75 0 0010.747 15H11a.75.75 0 000-1.5h-.253a.25.25 0 01-.244-.304l.459-2.066A1.75 1.75 0 009.253 9H9z" clip-rule="evenodd" />
                  </svg>
                  No Cloud Required.
                </dt>
                <dd class="inline"> Everything stays on your device. Export and backup whenever you want.</dd>
              </div>
            </div>
          </div>
          <div class="flex items-start justify-center lg:justify-end">
            <div class="w-full max-w-sm bg-theme-secondary border border-theme p-8 shadow-lg">
              <div class="space-y-4">
                <div class="h-2 w-20 bg-theme-tertiary"></div>
                <div class="h-2 w-full bg-theme-tertiary"></div>
                <div class="h-2 w-3/4 bg-theme-tertiary"></div>
                <div class="mt-8 flex gap-4">
                  <span class="inline-flex items-center px-2 py-1 text-xs font-medium text-theme-secondary border border-theme">Local DB Active</span>
                  <span class="inline-flex items-center px-2 py-1 text-xs font-medium text-theme-secondary border border-theme">Offline Ready</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>

    <!-- CTA Section -->
    <section class="bg-theme-secondary border-t border-theme py-16 sm:py-24">
      <div class="mx-auto max-w-7xl px-6 lg:px-8">
        <div class="mx-auto max-w-2xl text-center">
          <h2 class="text-3xl font-bold tracking-tight text-theme-primary sm:text-4xl font-serif">
            Begin preserving your family history today
          </h2>
          <p class="mx-auto mt-6 max-w-xl text-lg leading-8 text-theme-secondary font-serif">
            No account needed. Your data stays on your device. Start building your family archive in seconds.
          </p>
          <div class="mt-10 flex items-center justify-center gap-x-6">
            <button
              @click="navigateToApp"
              class="bg-[var(--accent-bg)] text-[var(--accent-text)] px-8 py-3.5 text-sm font-semibold shadow-sm hover:opacity-90 transition-all duration-200"
            >
              Open Rememory
            </button>
          </div>
        </div>
      </div>
    </section>

    <!-- Footer -->
    <footer class="bg-theme-tertiary border-t border-theme py-12">
      <div class="mx-auto max-w-7xl px-6 lg:px-8">
        <div class="flex flex-col items-center justify-between gap-6 sm:flex-row">
          <div class="flex items-center gap-3">
            <span class="font-serif text-lg font-semibold text-theme-primary">Rememory</span>
            <span class="text-sm text-theme-muted">&copy; 2026</span>
          </div>
          <div class="flex gap-x-6 text-sm font-medium text-theme-secondary">
            <a href="#" class="hover:text-theme-primary transition-colors no-underline">Privacy</a>
            <a href="#" class="hover:text-theme-primary transition-colors no-underline">Terms</a>
            <a href="https://github.com/AStokart/rememory" class="hover:text-theme-primary transition-colors no-underline">GitHub</a>
          </div>
        </div>
      </div>
    </footer>
  </div>
</template>
