# Sticky Boards App

A lightweight sticky-notes web app with multiple boards, draggable and resizable notes, tags, colors, delete undo, and autosave via `localStorage`.

## Run locally

Because package managers are unavailable in this environment, this app is dependency-free and runs as static files.

1. Open terminal in this folder.
2. Run:

```bash
python3 -m http.server 4180
```

3. Open `http://localhost:4180` in your browser.

## Features

- Multi-board workspace: create, rename, delete, reorder
- Notes: create, edit, drag, resize, delete
- Color picker and comma-separated tags
- Delete undo toast (5 seconds)
- Autosave with local persistence
