// Family Audiobook List — no build step, talks to the storage Worker directly.
//
// The Worker is public and unauthenticated: there is nothing to log into and
// nothing to set up on a new device. See worker/README.md for what that means
// and how the URL below is produced.
const API_URL = 'https://book-app-storage.REPLACE-ME.workers.dev/api/REPLACE_WITH_32_HEX_PATH/books';

const STATUS_LABELS = {
  'suggested': 'Suggested',
  'age-checked': 'Age-checked',
  'agreed': 'Agreed',
  'listened': 'Listened',
  'already-read': 'Already read',
  'uncertain': 'Uncertain',
};
const STATUS_ORDER = ['suggested', 'age-checked', 'agreed', 'listened', 'uncertain', 'already-read'];

let books = [];
let currentRevision = null;
let activeFilter = 'all';
let editingId = null;

const el = (id) => document.getElementById(id);
const listEl = el('list');
const emptyStateEl = el('emptyState');
const statusBanner = el('statusBanner');

function showBanner(message, isError = false) {
  statusBanner.textContent = message;
  statusBanner.hidden = false;
  statusBanner.style.background = isError ? '#f8d7da' : '#fff3cd';
  statusBanner.style.color = isError ? '#5c1a12' : '#5c4a12';
}
function hideBanner() {
  statusBanner.hidden = true;
}

// --- Data loading ---
async function loadBooks() {
  const res = await fetch(API_URL, { cache: 'no-store' });
  if (!res.ok) {
    throw new Error(`Could not load the list (the server said ${res.status}).`);
  }
  const payload = await res.json();
  currentRevision = payload.revision;
  books = Array.isArray(payload.books) ? payload.books : [];
}

async function saveBooks() {
  const res = await fetch(API_URL, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ revision: currentRevision, books }),
  });

  // Someone else saved since we loaded — take their version rather than
  // overwrite it, and let the editor redo just their change.
  if (res.status === 409) {
    showBanner('The list changed elsewhere — reloading the latest version. Please redo your change.', true);
    await loadBooks();
    render();
    throw new Error('conflict');
  }
  if (!res.ok) {
    const body = await res.text();
    showBanner(`Save failed (the server said ${res.status}). ${body.slice(0, 140)}`, true);
    throw new Error('save failed');
  }
  const payload = await res.json();
  currentRevision = payload.revision;
  hideBanner();
}

// --- Rendering ---
function render() {
  const filtered = activeFilter === 'all' ? books : books.filter((b) => b.status === activeFilter);
  const sorted = [...filtered].sort((a, b) => {
    const orderDiff = STATUS_ORDER.indexOf(a.status) - STATUS_ORDER.indexOf(b.status);
    if (orderDiff !== 0) return orderDiff;
    return a.title.localeCompare(b.title);
  });

  listEl.innerHTML = '';
  emptyStateEl.hidden = sorted.length > 0;

  for (const book of sorted) {
    const card = document.createElement('div');
    card.className = 'book-card';
    card.tabIndex = 0;
    card.addEventListener('click', () => openEditDialog(book.id));

    const ratingText = book.ageRating && book.ageRating.rating
      ? `${book.ageRating.rating}${book.ageRating.source ? ` — ${book.ageRating.source}` : ''}`
      : '';

    card.innerHTML = `
      <div class="book-card-top">
        <div>
          <div class="book-title"></div>
          <div class="book-author"></div>
        </div>
        <span class="status-pill ${book.status}"></span>
      </div>
      ${ratingText ? `<div class="book-meta"></div>` : ''}
      ${book.note ? `<div class="book-note"></div>` : ''}
    `;
    card.querySelector('.book-title').textContent = book.title;
    card.querySelector('.book-author').textContent = book.author || '';
    card.querySelector('.status-pill').textContent = STATUS_LABELS[book.status] || book.status;
    if (ratingText) card.querySelector('.book-meta').textContent = ratingText;
    if (book.note) card.querySelector('.book-note').textContent = book.note;

    listEl.appendChild(card);
  }
}

// --- Add / edit dialog ---
const bookDialog = el('bookDialog');
const bookForm = el('bookForm');

function openAddDialog() {
  editingId = null;
  el('bookDialogTitle').textContent = 'Add a book';
  el('deleteBookBtn').hidden = true;
  bookForm.reset();
  el('fieldStatus').value = 'suggested';
  bookDialog.showModal();
}

function openEditDialog(id) {
  const book = books.find((b) => b.id === id);
  if (!book) return;
  editingId = id;
  el('bookDialogTitle').textContent = 'Edit book';
  el('deleteBookBtn').hidden = false;
  el('fieldTitle').value = book.title || '';
  el('fieldAuthor').value = book.author || '';
  el('fieldStatus').value = book.status || 'suggested';
  el('fieldAgeRating').value = (book.ageRating && book.ageRating.rating) || '';
  el('fieldAgeSource').value = (book.ageRating && book.ageRating.source) || '';
  el('fieldNote').value = book.note || '';
  bookDialog.showModal();
}

function slugify(title) {
  return title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '') || 'book';
}

el('addBtn').addEventListener('click', openAddDialog);
el('cancelBookBtn').addEventListener('click', () => bookDialog.close());

bookForm.addEventListener('submit', async (e) => {
  const now = new Date().toISOString();
  const title = el('fieldTitle').value.trim();
  if (!title) return;

  const fields = {
    title,
    author: el('fieldAuthor').value.trim(),
    status: el('fieldStatus').value,
    ageRating: {
      rating: el('fieldAgeRating').value.trim(),
      source: el('fieldAgeSource').value.trim(),
    },
    note: el('fieldNote').value.trim(),
    updatedAt: now,
  };

  const saveBtn = el('saveBookBtn');
  saveBtn.disabled = true;
  try {
    if (editingId) {
      const idx = books.findIndex((b) => b.id === editingId);
      if (idx !== -1) books[idx] = { ...books[idx], ...fields };
      await saveBooks();
    } else {
      let id = slugify(title);
      const existingIds = new Set(books.map((b) => b.id));
      if (existingIds.has(id)) id = `${id}-${Date.now().toString(36)}`;
      books.push({ id, ...fields, addedAt: now });
      await saveBooks();
    }
    render();
  } catch (err) {
    // banner already shown by saveBooks; keep dialog open so nothing is lost
    return;
  } finally {
    saveBtn.disabled = false;
  }
});

el('deleteBookBtn').addEventListener('click', async () => {
  if (!editingId) return;
  const book = books.find((b) => b.id === editingId);
  if (!book) return;
  if (!confirm(`Remove "${book.title}" from the list?`)) return;

  const prevBooks = books;
  books = books.filter((b) => b.id !== editingId);
  try {
    await saveBooks();
    bookDialog.close();
    render();
  } catch (err) {
    books = prevBooks;
  }
});

// --- Filter bar ---
document.getElementById('filterBar').addEventListener('click', (e) => {
  const chip = e.target.closest('.chip');
  if (!chip) return;
  document.querySelectorAll('.chip').forEach((c) => c.classList.remove('active'));
  chip.classList.add('active');
  activeFilter = chip.dataset.filter;
  render();
});

// --- Refresh ---
el('refreshBtn').addEventListener('click', () => init());

// --- Init ---
async function init() {
  if (API_URL.includes('REPLACE')) {
    showBanner('This build has no storage Worker yet — see worker/README.md.', true);
    return;
  }
  try {
    hideBanner();
    await loadBooks();
    render();
  } catch (err) {
    showBanner(err.message || 'Something went wrong loading the list.', true);
  }
}

init();
