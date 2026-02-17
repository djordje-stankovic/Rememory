<script setup lang="ts">
import type { User } from '../../types/user'
import { useExplorerStore } from '../../stores/explorerStore'
import { storeToRefs } from 'pinia'

defineProps<{
  isDark: boolean
  isLoggedIn: boolean
  currentUser: User | null
}>()

defineEmits<{
  addPerson: []
  contributeImage: []
  export: []
  import: []
  toggleTheme: []
  logout: []
  cleanupEmbeddings: []
  clearData: []
}>()

// Use store for menu state
const explorerStore = useExplorerStore()
const { showAppMenu, isExporting, isImporting } = storeToRefs(explorerStore)

const closeMenu = () => {
  showAppMenu.value = false
}
</script>

<template>
  <div class="absolute top-4 right-4 z-[1001]">
    <div class="relative">
      <!-- App title + menu toggle - modernized design -->
      <button
        @click="showAppMenu = !showAppMenu"
        class="menu-toggle-btn"
        :class="{ 'menu-open': showAppMenu }"
      >
        <span class="app-logo">rememory</span>
        <div class="menu-icon">
          <span class="menu-line" :class="{ 'open': showAppMenu }"></span>
          <span class="menu-line" :class="{ 'open': showAppMenu }"></span>
          <span class="menu-line" :class="{ 'open': showAppMenu }"></span>
        </div>
      </button>

      <!-- Dropdown menu - modernized -->
      <Transition name="menu-slide">
        <div v-if="showAppMenu" class="menu-dropdown">
          <!-- Quick Actions Section -->
          <div class="menu-section">
            <span class="section-label">Quick Actions</span>
            <button
              @click="$emit('addPerson'); closeMenu()"
              class="menu-item primary"
            >
              <svg class="menu-icon-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/>
                <circle cx="9" cy="7" r="4"/>
                <path d="M20 8v6M23 11h-6"/>
              </svg>
              <span>Add Person</span>
            </button>
            <button
              @click="$emit('contributeImage'); closeMenu()"
              class="menu-item primary"
            >
              <svg class="menu-icon-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <rect x="3" y="3" width="18" height="18" rx="2" ry="2"/>
                <circle cx="8.5" cy="8.5" r="1.5"/>
                <polyline points="21 15 16 10 5 21"/>
              </svg>
              <span>Add Photo</span>
            </button>
          </div>

          <!-- Tools Section -->
          <div class="menu-section">
            <span class="section-label">Tools</span>
            <router-link
              to="/profile-picture"
              class="menu-item"
              @click="closeMenu"
            >
              <svg class="menu-icon-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/>
                <circle cx="12" cy="7" r="4"/>
              </svg>
              <span>Profile Pictures</span>
            </router-link>
            <router-link
              to="/tag-faces"
              class="menu-item"
              @click="closeMenu"
            >
              <svg class="menu-icon-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M12 2a10 10 0 1 0 10 10A10 10 0 0 0 12 2z"/>
                <path d="M12 8a2 2 0 1 1-2 2 2 2 0 0 1 2-2"/>
                <path d="M16 14c0 1.66-1.79 3-4 3s-4-1.34-4-3"/>
              </svg>
              <span>Tag Faces</span>
            </router-link>
          </div>

          <!-- Data Section -->
          <div class="menu-section">
            <span class="section-label">Data</span>
            <button
              @click="$emit('export')"
              :disabled="isExporting"
              class="menu-item"
            >
              <svg class="menu-icon-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
                <polyline points="7 10 12 15 17 10"/>
                <line x1="12" y1="15" x2="12" y2="3"/>
              </svg>
              <span>{{ isExporting ? 'Exporting...' : 'Export Data' }}</span>
            </button>
            <button
              @click="$emit('import')"
              :disabled="isImporting"
              class="menu-item"
            >
              <svg class="menu-icon-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
                <polyline points="17 8 12 3 7 8"/>
                <line x1="12" y1="3" x2="12" y2="15"/>
              </svg>
              <span>{{ isImporting ? 'Importing...' : 'Import Data' }}</span>
            </button>
          </div>

          <!-- Preferences Section -->
          <div class="menu-section">
            <span class="section-label">Preferences</span>
            <button
              @click="$emit('toggleTheme')"
              class="menu-item"
            >
              <svg v-if="isDark" class="menu-icon-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <circle cx="12" cy="12" r="5"/>
                <line x1="12" y1="1" x2="12" y2="3"/>
                <line x1="12" y1="21" x2="12" y2="23"/>
                <line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/>
                <line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/>
                <line x1="1" y1="12" x2="3" y2="12"/>
                <line x1="21" y1="12" x2="23" y2="12"/>
                <line x1="4.22" y1="19.78" x2="5.64" y2="18.36"/>
                <line x1="18.36" y1="5.64" x2="19.78" y2="4.22"/>
              </svg>
              <svg v-else class="menu-icon-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>
              </svg>
              <span>{{ isDark ? 'Light Mode' : 'Dark Mode' }}</span>
            </button>
          </div>

          <!-- Account Section -->
          <div class="menu-section">
            <span class="section-label">Account</span>
            <template v-if="isLoggedIn">
              <div class="user-info">
                <div class="user-avatar">
                  {{ currentUser?.displayName?.charAt(0) || 'U' }}
                </div>
                <div class="user-details">
                  <span class="user-name">{{ currentUser?.displayName }}</span>
                  <span class="user-email">{{ currentUser?.email }}</span>
                </div>
              </div>
              <router-link
                to="/settings"
                @click="closeMenu"
                class="menu-item"
              >
                <svg class="menu-icon-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <circle cx="12" cy="12" r="3"/>
                  <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"/>
                </svg>
                <span>Settings</span>
              </router-link>
              <button
                @click="$emit('logout'); closeMenu()"
                class="menu-item danger"
              >
                <svg class="menu-icon-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/>
                  <polyline points="16 17 21 12 16 7"/>
                  <line x1="21" y1="12" x2="9" y2="12"/>
                </svg>
                <span>Sign Out</span>
              </button>
            </template>
            <router-link
              v-else
              to="/login"
              @click="closeMenu"
              class="menu-item primary"
            >
              <svg class="menu-icon-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4"/>
                <polyline points="10 17 15 12 10 7"/>
                <line x1="15" y1="12" x2="3" y2="12"/>
              </svg>
              <span>Sign In</span>
            </router-link>
          </div>

          <!-- Debug Section (collapsed) -->
          <details class="debug-section">
            <summary class="debug-toggle">
              <svg class="menu-icon-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>
              </svg>
              <span>Developer</span>
              <svg class="chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <polyline points="6 9 12 15 18 9"/>
              </svg>
            </summary>
            <div class="debug-content">
              <router-link to="/test-detection" class="menu-item small" @click="closeMenu">
                Test Detection
              </router-link>
              <router-link to="/embeddings-debug" class="menu-item small" @click="closeMenu">
                Embeddings Debug
              </router-link>
              <button @click="$emit('cleanupEmbeddings')" class="menu-item small">
                Cleanup Embeddings
              </button>
              <button @click="$emit('clearData')" class="menu-item small danger">
                Clear All Data
              </button>
            </div>
          </details>
        </div>
      </Transition>

      <!-- Click outside to close -->
      <div
        v-if="showAppMenu"
        class="fixed inset-0 z-[-1]"
        @click="closeMenu"
      ></div>
    </div>
  </div>
</template>

<style scoped>
/* Modern Menu Toggle Button */
.menu-toggle-btn {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 10px 16px;
  background: rgba(255, 255, 255, 0.95);
  backdrop-filter: blur(20px);
  border: 1px solid rgba(0, 0, 0, 0.08);
  border-radius: 16px;
  box-shadow: 0 4px 24px rgba(0, 0, 0, 0.08), 0 1px 2px rgba(0, 0, 0, 0.04);
  cursor: pointer;
  transition: all 0.2s ease;
}

.menu-toggle-btn:hover {
  background: rgba(255, 255, 255, 1);
  box-shadow: 0 8px 32px rgba(0, 0, 0, 0.12), 0 2px 4px rgba(0, 0, 0, 0.06);
  transform: translateY(-1px);
}

.menu-toggle-btn.menu-open {
  background: rgba(255, 255, 255, 1);
}

.app-logo {
  font-family: 'Libre Baskerville', serif;
  font-size: 18px;
  font-weight: 600;
  color: #1e293b;
  letter-spacing: -0.02em;
}

/* Hamburger Menu Icon */
.menu-icon {
  display: flex;
  flex-direction: column;
  gap: 4px;
  width: 18px;
  height: 14px;
  justify-content: center;
}

.menu-line {
  width: 100%;
  height: 2px;
  background: #64748b;
  border-radius: 1px;
  transition: all 0.3s ease;
}

.menu-line.open:nth-child(1) {
  transform: translateY(6px) rotate(45deg);
}

.menu-line.open:nth-child(2) {
  opacity: 0;
  transform: scaleX(0);
}

.menu-line.open:nth-child(3) {
  transform: translateY(-6px) rotate(-45deg);
}

/* Modern Dropdown Menu */
.menu-dropdown {
  position: absolute;
  right: 0;
  top: calc(100% + 8px);
  width: 280px;
  background: rgba(255, 255, 255, 0.98);
  backdrop-filter: blur(20px);
  border: 1px solid rgba(0, 0, 0, 0.06);
  border-radius: 20px;
  box-shadow: 0 20px 60px rgba(0, 0, 0, 0.15), 0 4px 16px rgba(0, 0, 0, 0.08);
  overflow: hidden;
  padding: 8px;
}

/* Menu Sections */
.menu-section {
  padding: 8px 0;
  border-bottom: 1px solid rgba(0, 0, 0, 0.06);
}

.menu-section:last-of-type {
  border-bottom: none;
}

.section-label {
  display: block;
  padding: 4px 12px 8px;
  font-size: 11px;
  font-weight: 600;
  color: #94a3b8;
  text-transform: uppercase;
  letter-spacing: 0.05em;
}

/* Menu Items */
.menu-item {
  display: flex;
  align-items: center;
  gap: 12px;
  width: 100%;
  padding: 10px 12px;
  border: none;
  background: transparent;
  border-radius: 12px;
  font-size: 14px;
  font-weight: 500;
  color: #334155;
  cursor: pointer;
  transition: all 0.15s ease;
  text-decoration: none;
  text-align: left;
}

.menu-item:hover {
  background: rgba(0, 0, 0, 0.04);
  color: #1e293b;
}

.menu-item.primary {
  color: #3b82f6;
}

.menu-item.primary:hover {
  background: rgba(59, 130, 246, 0.08);
  color: #2563eb;
}

.menu-item.danger {
  color: #ef4444;
}

.menu-item.danger:hover {
  background: rgba(239, 68, 68, 0.08);
  color: #dc2626;
}

.menu-item.small {
  padding: 8px 12px;
  font-size: 13px;
}

.menu-item:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.menu-icon-svg {
  width: 18px;
  height: 18px;
  flex-shrink: 0;
  stroke-width: 1.75;
}

/* User Info */
.user-info {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px;
  margin-bottom: 4px;
  background: rgba(0, 0, 0, 0.02);
  border-radius: 12px;
}

.user-avatar {
  width: 40px;
  height: 40px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: linear-gradient(135deg, #3b82f6 0%, #8b5cf6 100%);
  color: white;
  font-size: 16px;
  font-weight: 600;
  border-radius: 12px;
}

.user-details {
  display: flex;
  flex-direction: column;
  gap: 2px;
  overflow: hidden;
}

.user-name {
  font-size: 14px;
  font-weight: 600;
  color: #1e293b;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.user-email {
  font-size: 12px;
  color: #64748b;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

/* Debug Section */
.debug-section {
  padding: 8px 0;
  border-top: 1px solid rgba(0, 0, 0, 0.06);
}

.debug-toggle {
  display: flex;
  align-items: center;
  gap: 12px;
  width: 100%;
  padding: 10px 12px;
  border-radius: 12px;
  font-size: 13px;
  font-weight: 500;
  color: #64748b;
  cursor: pointer;
  list-style: none;
  transition: all 0.15s ease;
}

.debug-toggle:hover {
  background: rgba(0, 0, 0, 0.04);
  color: #475569;
}

.debug-toggle::-webkit-details-marker {
  display: none;
}

.debug-toggle .chevron {
  width: 16px;
  height: 16px;
  margin-left: auto;
  transition: transform 0.2s ease;
}

.debug-section[open] .chevron {
  transform: rotate(180deg);
}

.debug-content {
  padding: 4px 0 0 30px;
}

/* Animations */
.menu-slide-enter-active,
.menu-slide-leave-active {
  transition: all 0.25s cubic-bezier(0.4, 0, 0.2, 1);
}

.menu-slide-enter-from,
.menu-slide-leave-to {
  opacity: 0;
  transform: translateY(-8px) scale(0.96);
}

/* Dark Mode */
@media (prefers-color-scheme: dark) {
  .menu-toggle-btn {
    background: rgba(30, 41, 59, 0.95);
    border-color: rgba(255, 255, 255, 0.08);
    box-shadow: 0 4px 24px rgba(0, 0, 0, 0.3);
  }

  .menu-toggle-btn:hover {
    background: rgba(30, 41, 59, 1);
    box-shadow: 0 8px 32px rgba(0, 0, 0, 0.4);
  }

  .menu-toggle-btn.menu-open {
    background: rgba(30, 41, 59, 1);
  }

  .app-logo {
    color: #f1f5f9;
  }

  .menu-line {
    background: #94a3b8;
  }

  .menu-dropdown {
    background: rgba(30, 41, 59, 0.98);
    border-color: rgba(255, 255, 255, 0.08);
    box-shadow: 0 20px 60px rgba(0, 0, 0, 0.5);
  }

  .menu-section {
    border-color: rgba(255, 255, 255, 0.06);
  }

  .section-label {
    color: #64748b;
  }

  .menu-item {
    color: #e2e8f0;
  }

  .menu-item:hover {
    background: rgba(255, 255, 255, 0.06);
    color: #f8fafc;
  }

  .menu-item.primary {
    color: #60a5fa;
  }

  .menu-item.primary:hover {
    background: rgba(96, 165, 250, 0.12);
    color: #93c5fd;
  }

  .menu-item.danger {
    color: #f87171;
  }

  .menu-item.danger:hover {
    background: rgba(248, 113, 113, 0.12);
    color: #fca5a5;
  }

  .user-info {
    background: rgba(255, 255, 255, 0.04);
  }

  .user-name {
    color: #f1f5f9;
  }

  .user-email {
    color: #94a3b8;
  }

  .debug-section {
    border-color: rgba(255, 255, 255, 0.06);
  }

  .debug-toggle {
    color: #94a3b8;
  }

  .debug-toggle:hover {
    background: rgba(255, 255, 255, 0.06);
    color: #cbd5e1;
  }
}
</style>
