const STORAGE_KEY = "sticky-board-app-v2";

const smartFolders = [
  { id: "all", label: "All Notes" },
  { id: "recent", label: "Created Last 30 Days" },
  { id: "pinned", label: "Pinned Notes" },
];

const createInitialState = () => {
  const id = crypto.randomUUID();
  return {
    boards: [{ id, title: "My First Board", notes: [] }],
    activeBoardId: id,
    filters: { smartFolder: "all", tag: null },
  };
};

const state = loadState();
let pendingDelete = null;
let dragState = null;
let resizeState = null;

const boardListEl = document.getElementById("board-list");
const boardTitleInputEl = document.getElementById("board-title-input");
const deleteBoardBtn = document.getElementById("delete-board-btn");
const addBoardBtn = document.getElementById("add-board-btn");
const addNoteBtn = document.getElementById("add-note-btn");
const smartFolderListEl = document.getElementById("smart-folder-list");
const tagListEl = document.getElementById("tag-list");
const canvasEl = document.getElementById("canvas");
const templateEl = document.getElementById("note-template");
const toastEl = document.getElementById("toast");
const toastMessageEl = document.getElementById("toast-message");
const undoBtn = document.getElementById("undo-btn");

function loadState() {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (!raw) return createInitialState();
  try {
    const parsed = JSON.parse(raw);
    if (!parsed.boards?.length) return createInitialState();
    parsed.filters = parsed.filters || { smartFolder: "all", tag: null };
    parsed.boards.forEach((board) => {
      board.notes.forEach((note) => {
        note.title ??= "Untitled";
        note.content ??= "";
        note.tags ??= [];
        note.pinned ??= false;
        note.createdAt ??= new Date().toISOString();
      });
    });
    return parsed;
  } catch {
    return createInitialState();
  }
}

function saveState() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function getActiveBoard() {
  return state.boards.find((board) => board.id === state.activeBoardId) || state.boards[0];
}

function getAllNotes() {
  return state.boards.flatMap((board) => board.notes);
}

function normalizeTag(tag) {
  return tag.trim().replace(/^#/, "").toLowerCase();
}

function extractTagsFromContent(html) {
  const text = html.replace(/<[^>]*>/g, " ");
  const matches = text.match(/#[a-zA-Z0-9_-]+/g) || [];
  return [...new Set(matches.map((item) => normalizeTag(item)).filter(Boolean))];
}

function getVisibleNotes() {
  const board = getActiveBoard();
  if (!board) return [];
  let notes = [...board.notes];
  if (state.filters.smartFolder === "recent") {
    const cutoff = Date.now() - 1000 * 60 * 60 * 24 * 30;
    notes = notes.filter((note) => new Date(note.createdAt).getTime() >= cutoff);
  } else if (state.filters.smartFolder === "pinned") {
    notes = notes.filter((note) => note.pinned);
  }
  if (state.filters.tag) notes = notes.filter((note) => note.tags.includes(state.filters.tag));
  notes.sort((a, b) => Number(b.pinned) - Number(a.pinned));
  return notes;
}

function render() {
  renderBoards();
  renderBoardToolbar();
  renderSmartFolders();
  renderTags();
  renderNotes();
}

function renderBoards() {
  boardListEl.innerHTML = "";
  state.boards.forEach((board, index) => {
    const li = document.createElement("li");
    li.className = `board-item ${board.id === state.activeBoardId ? "active" : ""}`;

    const openButton = document.createElement("button");
    openButton.className = "board-name";
    openButton.textContent = board.title;
    openButton.addEventListener("click", () => {
      state.activeBoardId = board.id;
      saveState();
      render();
    });

    const upButton = document.createElement("button");
    upButton.className = "board-move";
    upButton.textContent = "↑";
    upButton.disabled = index === 0;
    upButton.addEventListener("click", () => moveBoard(index, index - 1));

    const downButton = document.createElement("button");
    downButton.className = "board-move";
    downButton.textContent = "↓";
    downButton.disabled = index === state.boards.length - 1;
    downButton.addEventListener("click", () => moveBoard(index, index + 1));

    li.append(openButton, upButton, downButton);
    boardListEl.appendChild(li);
  });
}

function renderSmartFolders() {
  smartFolderListEl.innerHTML = "";
  smartFolders.forEach((folder) => {
    const li = document.createElement("li");
    const button = document.createElement("button");
    button.textContent = folder.label;
    button.className = state.filters.smartFolder === folder.id ? "active" : "";
    button.addEventListener("click", () => {
      state.filters.smartFolder = folder.id;
      saveState();
      renderNotes();
      renderSmartFolders();
    });
    li.appendChild(button);
    smartFolderListEl.appendChild(li);
  });
}

function renderTags() {
  const allTags = [...new Set(getAllNotes().flatMap((note) => note.tags))].sort();
  tagListEl.innerHTML = "";

  const allItem = document.createElement("li");
  const allButton = document.createElement("button");
  allButton.textContent = "All Tags";
  allButton.className = state.filters.tag === null ? "active" : "";
  allButton.addEventListener("click", () => {
    state.filters.tag = null;
    saveState();
    renderTags();
    renderNotes();
  });
  allItem.appendChild(allButton);
  tagListEl.appendChild(allItem);

  allTags.forEach((tag) => {
    const li = document.createElement("li");
    const button = document.createElement("button");
    button.textContent = `#${tag}`;
    button.className = state.filters.tag === tag ? "active" : "";
    button.addEventListener("click", () => {
      state.filters.tag = tag;
      saveState();
      renderTags();
      renderNotes();
    });
    li.appendChild(button);
    tagListEl.appendChild(li);
  });
}

function renderBoardToolbar() {
  const board = getActiveBoard();
  boardTitleInputEl.value = board?.title || "";
  deleteBoardBtn.disabled = state.boards.length === 1;
}

function renderNotes() {
  canvasEl.innerHTML = "";
  const visibleNotes = getVisibleNotes();
  visibleNotes.forEach((note) => {
    const frag = templateEl.content.cloneNode(true);
    const noteEl = frag.querySelector(".note");
    const headerEl = frag.querySelector(".note-header");
    const colorEl = frag.querySelector(".note-color");
    const deleteEl = frag.querySelector(".note-delete");
    const resizeEl = frag.querySelector(".resize-handle");
    const titleEl = frag.querySelector(".note-title");
    const contentEl = frag.querySelector(".note-content");
    const pinEl = frag.querySelector(".note-pin");
    const toolbarEl = frag.querySelector(".note-toolbar");

    noteEl.dataset.noteId = note.id;
    noteEl.style.left = `${note.x}px`;
    noteEl.style.top = `${note.y}px`;
    noteEl.style.width = `${note.width}px`;
    noteEl.style.height = `${note.height}px`;
    noteEl.style.background = note.color;

    colorEl.value = note.color;
    titleEl.value = note.title;
    contentEl.innerHTML = note.content;
    pinEl.classList.toggle("pinned", note.pinned);
    pinEl.textContent = note.pinned ? "Pinned" : "Pin";

    titleEl.addEventListener("input", () => {
      note.title = titleEl.value.trim() || "Untitled";
      saveState();
    });

    contentEl.addEventListener("input", () => {
      note.content = contentEl.innerHTML;
      note.tags = extractTagsFromContent(note.content);
      saveState();
      renderTags();
    });

    contentEl.addEventListener("click", (event) => {
      const linkEl = event.target.closest("[data-note-link-id]");
      if (!linkEl) return;
      const linkedId = linkEl.dataset.noteLinkId;
      const linked = findNoteById(linkedId);
      if (!linked) return;
      state.activeBoardId = linked.board.id;
      state.filters.tag = null;
      state.filters.smartFolder = "all";
      saveState();
      render();
    });

    colorEl.addEventListener("change", () => {
      note.color = colorEl.value;
      noteEl.style.background = note.color;
      saveState();
    });

    pinEl.addEventListener("click", () => {
      note.pinned = !note.pinned;
      saveState();
      renderNotes();
    });

    deleteEl.addEventListener("click", () => deleteNote(note.id));

    headerEl.addEventListener("pointerdown", (event) => {
      if (event.target.closest("button,select,input,.note-toolbar,.note-content")) return;
      dragState = { note, startX: event.clientX, startY: event.clientY, origX: note.x, origY: note.y };
      noteEl.setPointerCapture(event.pointerId);
    });

    resizeEl.addEventListener("pointerdown", (event) => {
      resizeState = { note, startX: event.clientX, startY: event.clientY, origW: note.width, origH: note.height };
      resizeEl.setPointerCapture(event.pointerId);
      event.stopPropagation();
    });

    toolbarEl.querySelectorAll("button").forEach((button) => {
      button.addEventListener("click", () => applyEditorAction(button.dataset.cmd, note, contentEl));
    });

    canvasEl.appendChild(frag);
  });
}

function applyEditorAction(command, note, contentEl) {
  contentEl.focus();
  if (command === "h1") document.execCommand("formatBlock", false, "h1");
  else if (command === "h2") document.execCommand("formatBlock", false, "h2");
  else if (command === "ul") document.execCommand("insertUnorderedList");
  else if (command === "ol") document.execCommand("insertOrderedList");
  else if (command === "checklist") {
    document.execCommand("insertHTML", false, '<ul class="checklist"><li><input type="checkbox"> Todo item</li></ul>');
  } else if (command === "table") {
    const rows = Number(prompt("Rows?", "2")) || 2;
    const cols = Number(prompt("Columns?", "2")) || 2;
    let html = "<table><tbody>";
    for (let r = 0; r < rows; r += 1) {
      html += "<tr>";
      for (let c = 0; c < cols; c += 1) html += "<td> </td>";
      html += "</tr>";
    }
    html += "</tbody></table>";
    document.execCommand("insertHTML", false, html);
  } else if (command === "collapse") {
    document.execCommand(
      "insertHTML",
      false,
      "<details><summary>Section title</summary><p>Collapsible content</p></details>",
    );
  } else if (command === "link-note") {
    const notes = getAllNotes();
    const options = notes.map((item, idx) => `${idx + 1}. ${item.title}`).join("\n");
    const selected = Number(prompt(`Link to which note?\n${options}`, "1")) - 1;
    if (notes[selected]) {
      document.execCommand(
        "insertHTML",
        false,
        `<a href="#" data-note-link-id="${notes[selected].id}">@${notes[selected].title}</a>`,
      );
    }
  } else {
    document.execCommand(command);
  }
  note.content = contentEl.innerHTML;
  note.tags = extractTagsFromContent(note.content);
  saveState();
  renderTags();
}

function moveBoard(from, to) {
  const [item] = state.boards.splice(from, 1);
  state.boards.splice(to, 0, item);
  saveState();
  render();
}

function addBoard() {
  const id = crypto.randomUUID();
  state.boards.push({ id, title: `Board ${state.boards.length + 1}`, notes: [] });
  state.activeBoardId = id;
  saveState();
  render();
}

function deleteBoard() {
  const idx = state.boards.findIndex((item) => item.id === state.activeBoardId);
  if (idx < 0 || state.boards.length === 1) return;
  state.boards.splice(idx, 1);
  state.activeBoardId = state.boards[Math.max(0, idx - 1)].id;
  saveState();
  render();
}

function renameBoard(title) {
  const board = getActiveBoard();
  if (!board) return;
  board.title = title.trim() || "Untitled Board";
  saveState();
  renderBoards();
}

function addNote() {
  const board = getActiveBoard();
  if (!board) return;
  board.notes.push({
    id: crypto.randomUUID(),
    title: `Note ${board.notes.length + 1}`,
    content: "<p></p>",
    tags: [],
    pinned: false,
    color: "#fff59d",
    x: 24 + board.notes.length * 12,
    y: 24 + board.notes.length * 12,
    width: 300,
    height: 240,
    createdAt: new Date().toISOString(),
  });
  saveState();
  render();
}

function deleteNote(noteId) {
  const board = getActiveBoard();
  if (!board) return;
  const idx = board.notes.findIndex((note) => note.id === noteId);
  if (idx < 0) return;
  const [deleted] = board.notes.splice(idx, 1);
  pendingDelete = { type: "note", boardId: board.id, note: deleted, index: idx };
  saveState();
  render();
  showToast("Note deleted");
}

function findNoteById(noteId) {
  for (const board of state.boards) {
    const note = board.notes.find((item) => item.id === noteId);
    if (note) return { board, note };
  }
  return null;
}

function showToast(message) {
  toastMessageEl.textContent = message;
  toastEl.classList.remove("hidden");
  clearTimeout(showToast.timer);
  showToast.timer = setTimeout(() => {
    pendingDelete = null;
    toastEl.classList.add("hidden");
  }, 5000);
}

function undoDelete() {
  if (!pendingDelete || pendingDelete.type !== "note") return;
  const board = state.boards.find((item) => item.id === pendingDelete.boardId);
  if (!board) return;
  board.notes.splice(pendingDelete.index, 0, pendingDelete.note);
  pendingDelete = null;
  toastEl.classList.add("hidden");
  saveState();
  render();
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

addBoardBtn.addEventListener("click", addBoard);
deleteBoardBtn.addEventListener("click", deleteBoard);
addNoteBtn.addEventListener("click", addNote);
undoBtn.addEventListener("click", undoDelete);
boardTitleInputEl.addEventListener("input", () => renameBoard(boardTitleInputEl.value));

window.addEventListener("pointermove", (event) => {
  if (dragState) {
    const maxX = Math.max(0, canvasEl.clientWidth - dragState.note.width);
    const maxY = Math.max(0, canvasEl.clientHeight - dragState.note.height);
    dragState.note.x = clamp(dragState.origX + (event.clientX - dragState.startX), 0, maxX);
    dragState.note.y = clamp(dragState.origY + (event.clientY - dragState.startY), 0, maxY);
    saveState();
    renderNotes();
  }
  if (resizeState) {
    resizeState.note.width = clamp(resizeState.origW + (event.clientX - resizeState.startX), 220, 620);
    resizeState.note.height = clamp(resizeState.origH + (event.clientY - resizeState.startY), 180, 620);
    saveState();
    renderNotes();
  }
});

window.addEventListener("pointerup", () => {
  dragState = null;
  resizeState = null;
});

render();
