import { createApp } from 'vue'
import { createPinia } from 'pinia'
import { createRouter, createWebHistory } from 'vue-router'
import './style.css'
import App from './App.vue'
import { i18n } from './i18n'

// Auth
import { useAuth } from './composables/useAuth'
import { seedDefaultAdmin } from './db/index'
import { seedStankovicLifeEvents } from './db/seedLifeEvents'

// Expose seed function on window for console access
;(window as any).seedLifeEvents = seedStankovicLifeEvents

// Lazy-loaded views for code splitting
const RelationshipExplorer = () => import('./views/RelationshipExplorer.vue')
const UploadView = () => import('./views/UploadView.vue')
const PhotoDetailView = () => import('./views/PhotoDetailView.vue')
const ProfilePictureView = () => import('./views/ProfilePictureView.vue')
const TagFacesView = () => import('./views/TagFacesView.vue')
const TestDetectionView = () => import('./views/TestDetectionView.vue')
const EmbeddingsDebugView = () => import('./views/EmbeddingsDebugView.vue')
const DebugDataView = () => import('./views/DebugDataView.vue')
const DocumentListView = () => import('./views/DocumentListView.vue')
const DocumentDetailView = () => import('./views/DocumentDetailView.vue')
const AddPersonView = () => import('./views/AddPersonView.vue')
const LoginView = () => import('./views/LoginView.vue')
const RegisterView = () => import('./views/RegisterView.vue')
const SettingsView = () => import('./views/SettingsView.vue')
const SimpleTreeBuilder = () => import('./views/SimpleTreeBuilder.vue')

const routes = [
  // Main view is the relationship explorer with search-focused landing
  { path: '/', name: 'home', component: RelationshipExplorer },
  // Keep /explore as alias for backwards compatibility
  { path: '/explore', redirect: '/' },
  { path: '/upload', name: 'upload', component: UploadView, meta: { requiresAuth: true } },
  { path: '/photo/:id', name: 'photo-detail', component: PhotoDetailView },
  { path: '/profile-picture', name: 'profile-picture', component: ProfilePictureView, meta: { requiresAuth: true } },
  { path: '/tag-faces', name: 'tag-faces', component: TagFacesView, meta: { requiresAuth: true } },
  { path: '/test-detection', name: 'test-detection', component: TestDetectionView },
  { path: '/embeddings-debug', name: 'embeddings-debug', component: EmbeddingsDebugView },
  { path: '/debug-data', name: 'debug-data', component: DebugDataView, meta: { isLanding: true } },
  // Document routes
  { path: '/documents', name: 'documents', component: DocumentListView },
  { path: '/document/:id', name: 'document-detail', component: DocumentDetailView },
  // Add person wizard
  { path: '/add-person', name: 'add-person', component: AddPersonView, meta: { requiresAuth: true } },
  // Simple tree builder (new drag-and-drop interface)
  { path: '/builder', name: 'builder', component: SimpleTreeBuilder, meta: { requiresAuth: true } },
  // Auth routes
  { path: '/login', name: 'login', component: LoginView, meta: { guestOnly: true } },
  { path: '/register', name: 'register', component: RegisterView, meta: { guestOnly: true } },
  { path: '/settings', name: 'settings', component: SettingsView, meta: { requiresAuth: true, isLanding: true } },
  // Legacy routes redirect to home
  { path: '/relationships', redirect: '/explore' },
  { path: '/people', redirect: '/explore' },
  { path: '/gallery', redirect: '/explore' },
  { path: '/person/:id', redirect: '/explore' },
]

const router = createRouter({
  history: createWebHistory(),
  routes,
})

// Navigation guards
router.beforeEach(async (to, _from, next) => {
  const { isLoggedIn, isInitialized, initialize } = useAuth()

  // Ensure auth is initialized
  if (!isInitialized.value) {
    await initialize()
  }

  // Check if route requires authentication
  if (to.meta.requiresAuth && !isLoggedIn.value) {
    next({ name: 'login', query: { redirect: to.fullPath } })
    return
  }

  // Check if route is for guests only (login/register)
  if (to.meta.guestOnly && isLoggedIn.value) {
    next({ name: 'home' })
    return
  }

  next()
})

const pinia = createPinia()
const app = createApp(App)

app.use(pinia)
app.use(i18n)
app.use(router)

// Seed default admin and mount app
seedDefaultAdmin().then(() => {
  app.mount('#app')
})
