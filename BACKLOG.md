# Rememory - Ideas & Roadmap

This document tracks features, ideas, and plans for Rememory. **Family members are encouraged to add ideas!**

---

## What's Working Now

### Photo Management
- [x] Upload photos from your device (drag-and-drop or file selection)
- [x] Automatic face detection (UltraFace-RFB-320 model)
- [x] Face recognition (ArcFace 512-dim embeddings, configurable threshold)
- [x] Manual face tagging (draw rectangle around person)
- [x] Image rotation before saving
- [x] Photo thumbnails with dates
- [x] Timeline slider for date-based navigation

### People & Families
- [x] Add people with names, dates, locations, bio, gender
- [x] Profile pictures from tagged faces
- [x] Family entities (name, founder, origin, description)
- [x] Organize people by family association
- [x] Search people (works with Serbian characters: ć, č, š, ž, đ)
- [x] Search by "Last First" or "First Last" format
- [x] Add person directly from search when no matches found
- [x] Person detail panel (side panel with photos, relationships)

### Family Tree
- [x] Interactive D3.js tree visualization
- [x] Relationship types: parent, child, spouse, godparent, friend
- [x] Click to view person details
- [x] Zoom, pan, and node dragging
- [x] Map view with Leaflet (geocoding via Nominatim)
- [x] Gallery view (browse all photos with timeline)
- [x] Switch between family trees

### Documents
- [x] Upload letters, certificates, records
- [x] Link documents to multiple people
- [x] Support for images and PDFs with thumbnails
- [x] Document types: letter, certificate, story, note, record, newspaper, other
- [x] Search documents by title/content
- [x] Filter by person, family, type, or date

### Data & Settings
- [x] Export everything as JSON backup (with optional embeddings)
- [x] Import from backup (with ID remapping)
- [x] All data stored locally in IndexedDB (100% private)
- [x] Dark/light theme toggle with persistence
- [x] Database versioning and migrations (v8)

---

## Coming Soon

### Better Person Profiles
- [ ] Rich biography editor with AI assistant
- [ ] Life timeline visualization (birth → school → marriage → etc.)
- [ ] Anecdotes UI (data fields exist, needs UI)
- [ ] Audio recordings attached to photos

### Improved Photo Experience
- [ ] Batch upload multiple photos at once
- [ ] Event tagging ("all these photos are from wedding 1985")
- [ ] Better date picker for historical photos (decade/era selection)
- [ ] Photo albums/collections

### Search & Discovery
- [ ] Search photos by date range
- [ ] Search people based on the geographical location (where they used to live)
- [ ] Filter people by location on map
- [ ] Natural language search: "photos of grandma at the beach"

---

## Future Ideas

### Mobile & Scanning
- [ ] Mobile-friendly design (PWA)
- [ ] Camera scanning of physical photo albums
- [ ] AI to separate multiple photos from album page scan

### Collaboration
- [ ] Invite family members to contribute
- [ ] Comments on photos and stories
- [ ] Voting on disputed facts
- [ ] Activity feed ("Uncle added new photos")

### AI Features
- [ ] Auto-generate person timelines from photos
- [ ] Suggest relationships based on photos
- [ ] "How much do I look like grandpa at same age?"
- [ ] Auto-transcribe handwritten letters

### Export & Sharing
- [ ] Generate family book (PDF)
- [ ] Print-ready photo layouts
- [ ] Export to GEDCOM (genealogy format)
- [ ] Share specific albums with non-members

### Advanced Features
- [ ] Video clips support
- [ ] Voice recordings with photos
- [ ] 3D recreation of rooms from old photos
- [ ] VR tour of family history
- [ ] Notifications: "Today is the anniversary of..."

---

## 💡 Your Ideas

**Add your feature requests here!** Think about:
- What stories do you want to preserve?
- What's hard to do with the current app?
- What would make you use this more often?

### Suggestions

<!--
Add your ideas below like this:
- **Idea name** - Brief description (Your Name)

Example:
- **Birthday reminders** - Get notified when it's someone's birthday (Ana)
-->

---

## Design Principles

- **Authenticity**: Only real photos - uploads from device or scans of physical albums
- **Privacy**: All data stays on your device, no cloud, no tracking
- **Encyclopedia Feel**: Build a permanent archive that feels authoritative for future generations
- **Minimalist Style**: Wikipedia/Britannica aesthetic - clean, no flashy colors

---

## For Developers

### Tech Stack
- Vue 3 + TypeScript + Vite
- IndexedDB via Dexie.js (no server)
- D3.js for tree visualization
- Leaflet for maps
- ONNX Runtime Web for AI models

### AI Models
- **Face Detection**: UltraFace-RFB-320 (320x240 input)
- **Face Recognition**: ArcFace (512-dimensional embeddings)

### Database Tables
`persons` · `photos` · `tags` · `faceEmbeddings` · `documents` · `families` · `relationships`

---

## Version History

**v0.1 - MVP (Current)**
- Photo upload with drag-and-drop
- Face detection (UltraFace) and recognition (ArcFace)
- Manual and automatic face tagging
- Family tree visualization with D3.js
- Map view with Leaflet/Nominatim geocoding
- Gallery view with timeline navigation
- Document archive with multiple types
- Full import/export with ID remapping
- Serbian character search support
- Dark/light theme
- 7 database tables with migrations
