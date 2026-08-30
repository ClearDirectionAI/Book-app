// Family Audiobook List — no build step, talks to a Cloudflare Worker API.

const API_URL = 'https://book-app-api.cleardirectionai-books.workers.dev/api/68440c445698532f8b3242b6b474c82a/books';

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
  let res;
  try {
    res = await fetch(API_URL);
  } catch (err) {
    throw new Error('Could not load the list — check your connection and try refreshing.');
  }
  if (!res.ok) {
    throw new Error(`Could not load the list (server said ${res.status}).`);
  }
  const parsed = await res.json();
  books = Array.isArray(parsed.books) ? parsed.books : [];
}

async function saveBooks() {
  let res;
  try {
    res = await fetch(API_URL, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ books }),
    });
  } catch (err) {
    showBanner('Save failed — could not reach the server. Check your connection and try again.', true);
    throw err;
  }

  if (!res.ok) {
    const body = await res.text();
    showBanner(`Save failed (server said ${res.status}). ${body.slice(0, 140)}`, true);
    throw new Error('save failed');
  }
  hideBanner();
}

// --- Rendering ---
function render() {
  const filtered = activeFilter === 'all' ? books : books.filter((b) => b.status === activeFilter);
  const sorted = [...filtered].sort((a, b) => {
    const orderDiff = STATUS_ORDER.indexOf(a.status) - STATUS_ORDER.indexOf(b.status);
    if (orderDiff !== 0) return orderDiff;
    return (a.title || '').localeCompare(b.title || '');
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
    card.querySelector('.book-title').textContent = book.title || '(untitled)';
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
  // A <dialog method="dialog"> form closes itself as soon as the submit
  // event finishes dispatching, without waiting for this async handler —
  // so without this, the dialog closes instantly regardless of validation
  // or whether the save below actually succeeds.
  e.preventDefault();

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

  const prevBooks = books;
  if (editingId) {
    books = books.map((b) => (b.id === editingId ? { ...b, ...fields } : b));
  } else {
    let id = slugify(title);
    const existingIds = new Set(books.map((b) => b.id));
    if (existingIds.has(id)) id = `${id}-${Date.now().toString(36)}`;
    books = [...books, { id, ...fields, addedAt: now }];
  }

  const saveBtn = el('saveBookBtn');
  saveBtn.disabled = true;
  try {
    await saveBooks();
    bookDialog.close();
    render();
  } catch (err) {
    // banner already shown by saveBooks; revert the optimistic change and
    // keep the dialog open so nothing the user typed is lost
    books = prevBooks;
  } finally {
    saveBtn.disabled = false;
  }
});

el('deleteBookBtn').addEventListener('click', async () => {
  if (!editingId) return;
  const book = books.find((b) => b.id === editingId);
  if (!book) return;
  if (!confirm(`Remove "${book.title || '(untitled)'}" from the list?`)) return;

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
  try {
    hideBanner();
    await loadBooks();
    render();
  } catch (err) {
    showBanner(err.message || 'Something went wrong loading the list.', true);
  }
}

init();
