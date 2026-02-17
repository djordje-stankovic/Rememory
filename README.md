# Rememory

A digital family encyclopedia for preserving and organizing family photographs, stories, and memories. Upload photos, tag people with automatic face detection, build family trees, and create a permanent archive for future generations.

## Features

### Photo Management
- **Upload & Organize**: Import photos from your device
- **Face Detection**: Automatic face detection using UltraFace AI model
- **Face Recognition**: Match faces across photos using ArcFace embeddings
- **Manual Tagging**: Draw rectangles to tag people in photos
- **Smart Search**: Serbian-friendly search (ć/č → c, š → s, etc.)

### Family Tree
- **Interactive Graph**: Explore relationships with D3.js visualization
- **Multiple Views**: Tree view, map view, and gallery view
- **Relationship Types**: Parent, child, spouse, sibling, godparent connections
- **Family Groups**: Organize people by family name

### Person Profiles
- **Profile Pictures**: Set from tagged faces
- **Basic Info**: Name, birth/death dates, locations
- **Photo Gallery**: All photos featuring this person
- **Relationship Links**: Navigate to connected family members

### Document Archive
- **Multiple Types**: Letters, certificates, stories, notes, records
- **File Upload**: Images and PDFs
- **Person Links**: Connect documents to people
- **Date Support**: Approximate dates and year-only options

## Quick Start

### Prerequisites
- Node.js 18+
- npm or yarn

### Installation

```bash
# Clone the repository
git clone https://github.com/djordje-stankovic/Rememory.git
cd Rememory

# Install dependencies
npm install

# Start development server
npm run dev
```

The app will be available at `http://localhost:5173`

### Build for Production

```bash
npm run build
npm run preview
```

## Usage

1. **First Launch**: You'll see a clean search interface
2. **Add People**: Use the menu (▾) → "Add Person" to create family members
3. **Create Family**: When adding a person, specify their birth family name
4. **Upload Photos**: Use "Contribute Image" to add photos with face detection
5. **Tag Faces**: Assign detected faces to people in your family
6. **Build Relationships**: Connect people as parents, children, spouses
7. **Explore**: Use the family tree, map view, or gallery to navigate

### Import/Export

- **Export**: Menu → "Export Data" downloads your entire archive as JSON
- **Import**: Menu → "Import Data" restores from a backup file
- All data is stored locally in your browser (IndexedDB)

## Tech Stack

- **Frontend**: Vue 3 + TypeScript
- **Build**: Vite
- **Styling**: Tailwind CSS
- **Visualization**: D3.js (family tree), Leaflet (maps)
- **Storage**: IndexedDB via Dexie.js
- **AI Models**:
  - UltraFace-RFB-320 (face detection)
  - ArcFace (face recognition/embeddings)
  - ONNX Runtime Web

## Project Structure

```
src/
├── components/       # Vue components
│   ├── contribute/   # Image upload flow
│   ├── gallery/      # Photo gallery
│   ├── layout/       # Header, navigation
│   ├── person/       # Person forms and panels
│   └── tree/         # Family tree components
├── composables/      # Vue composables (shared logic)
├── db/               # Database layer
│   └── repositories/ # Data access
├── services/         # Face detection service
├── types/            # TypeScript types
├── utils/            # Utility functions
└── views/            # Page components
```

## Contributing

Contributions are welcome! Please see [BACKLOG.md](./BACKLOG.md) for planned features and ideas.

1. Fork the repository
2. Create a feature branch (`git checkout -b feature/amazing-feature`)
3. Commit your changes (`git commit -m 'Add amazing feature'`)
4. Push to the branch (`git push origin feature/amazing-feature`)
5. Open a Pull Request

## Privacy

All data stays on your device. No server, no cloud storage, no tracking. Your family memories are yours alone.

## License

MIT License - see LICENSE file for details.
