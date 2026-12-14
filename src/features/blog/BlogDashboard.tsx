import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { confirmDialog } from "../../shared/ui/feedback";
import { Link, useNavigate } from "react-router-dom";
import { Loader2, Plus } from "lucide-react";
import { HeaderActionButton, PageHeaderActions } from "../../layouts/PageHeaderActions";
import { useAuth } from "../../contexts/AuthContext";
import { usePermissions } from "../../contexts/PermissionContext";
import { Modal } from "../../shared/ui/Modal";
import { PortalMenu } from "../../shared/ui/PortalMenu";
import { mediaUrl } from "./kit/lib/storyBlocks";
import {
  blogError,
  createAuthor,
  createCategory,
  deleteCategory,
  deletePost,
  listAuthors,
  listCategories,
  listPosts,
  renameCategory,
  updateAuthor,
  type BlogAuthor,
  type BlogCategory,
  type ListedPost,
} from "./blogApi";

type AuthorModalMode = "add" | "edit";

const emptyAuthorForm = () => ({
  name: "",
  phone: "",
  email: "",
  role: "author" as const,
});

const PAGE_SIZE = 10;

function initials(value: string): string {
  const parts = value.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "A";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

function PostRowActions({
  post,
  open,
  onToggle,
  onClose,
  onDelete,
  canEditPosts,
}: {
  post: ListedPost;
  open: boolean;
  onToggle: () => void;
  onClose: () => void;
  onDelete: () => void;
  canEditPosts: boolean;
}) {
  const buttonRef = useRef<HTMLButtonElement>(null);
  const itemClass = "block w-full px-3 py-2 text-left text-sm text-zinc-800 hover:bg-zinc-50";
  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        className="rounded-lg border border-zinc-300 px-2 py-1 text-zinc-700"
        aria-label={`Actions for ${post.title}`}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={(event) => {
          event.stopPropagation();
          onToggle();
        }}
      >
        ···
      </button>
      <PortalMenu open={open} anchorRef={buttonRef} onClose={onClose} width={144}>
        <Link className={itemClass} to={`/blog/view/${post.id}`} role="menuitem" onClick={onClose}>
          View
        </Link>
        {canEditPosts ? (
          <>
            <Link className={itemClass} to={`/blog/editor/${post.id}`} role="menuitem" onClick={onClose}>
              Edit
            </Link>
            <button type="button" className={`${itemClass} text-red-600 hover:bg-red-50`} role="menuitem" onClick={onDelete}>
              Delete
            </button>
          </>
        ) : null}
      </PortalMenu>
    </>
  );
}

function formatWhen(iso: string | null): string {
  if (!iso) return "—";
  const date = new Date(iso.includes("T") ? iso : iso.replace(" ", "T"));
  if (Number.isNaN(date.getTime())) return iso.slice(0, 10);
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

export function BlogDashboard() {
  const navigate = useNavigate();
  const { canEditTask, isFullAdmin } = usePermissions();
  const { employeeRole } = useAuth();
  const mayEditPosts = canEditTask("blog", "posts");
  const mayEditCategories = canEditTask("blog", "categories");
  // Partner authors get posts "edit" via role shortcut; only employees with Blog edit may manage authors.
  const mayManageAuthors =
    isFullAdmin || (employeeRole === "inferior_admin" && canEditTask("blog", "posts"));
  const [posts, setPosts] = useState<ListedPost[]>([]);
  const [categories, setCategories] = useState<BlogCategory[]>([]);
  const [status, setStatus] = useState("all");
  const [category, setCategory] = useState("all");
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(0);
  const [counts, setCounts] = useState({ all: 0, published: 0, draft: 0 });
  const [categoryName, setCategoryName] = useState("");
  const [renameId, setRenameId] = useState<number | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [menuId, setMenuId] = useState<number | null>(null);
  const [authors, setAuthors] = useState<BlogAuthor[]>([]);
  const [authorModalOpen, setAuthorModalOpen] = useState(false);
  const [authorModalMode, setAuthorModalMode] = useState<AuthorModalMode>("add");
  const [selectedAuthor, setSelectedAuthor] = useState<BlogAuthor | null>(null);
  const [authorForm, setAuthorForm] = useState(emptyAuthorForm);
  const [authorSubmitting, setAuthorSubmitting] = useState(false);
  const [error, setError] = useState("");
  const loadSeq = useRef(0);

  const loadAuthors = useCallback(async () => {
    if (!mayManageAuthors) {
      setAuthors([]);
      return;
    }
    try {
      setAuthors(await listAuthors());
    } catch {
      setAuthors([]);
    }
  }, [mayManageAuthors]);

  const load = useCallback(
    async (next: { status?: string; category?: string; query?: string; page?: number } = {}) => {
      const seq = ++loadSeq.current;
      const nextStatus = next.status ?? status;
      const nextCategory = next.category ?? category;
      const nextQuery = next.query ?? query;
      const nextPage = next.page ?? page;
      const [listed, cats, allRows, publishedRows, draftRows] = await Promise.all([
        listPosts({
          status: nextStatus,
          category: nextCategory === "all" ? undefined : nextCategory,
          search: nextQuery,
          page: nextPage,
          limit: PAGE_SIZE,
        }),
        listCategories(),
        listPosts({ status: "all", page: 1, limit: 1 }),
        listPosts({ status: "published", page: 1, limit: 1 }),
        listPosts({ status: "draft", page: 1, limit: 1 }),
      ]);
      if (seq !== loadSeq.current) return;
      setPosts(listed.posts);
      setTotal(listed.total);
      setTotalPages(listed.totalPages);
      setCategories(cats);
      setCounts({
        all: allRows.total,
        published: publishedRows.total,
        draft: draftRows.total,
      });
      void loadAuthors();
    },
    [status, category, query, page, loadAuthors]
  );

  useEffect(() => {
    load().catch((err: unknown) => setError(blogError(err)));
  }, [load]);

  async function refresh(next: { status?: string; category?: string; query?: string; page?: number } = {}) {
    try {
      await load(next);
    } catch (err) {
      setError(blogError(err));
    }
  }

  function applyFilters(event?: FormEvent) {
    event?.preventDefault();
    setQuery(search);
    setPage(1);
    setMenuId(null);
    void refresh({ query: search, page: 1 });
  }

  async function saveCategory(event: FormEvent) {
    event.preventDefault();
    const name = categoryName.trim();
    if (!name) {
      setError("Enter a category name.");
      return;
    }
    setError("");
    try {
      await createCategory(name);
      setCategoryName("");
      await refresh();
    } catch (err) {
      setError(blogError(err));
    }
  }

  async function saveRename(event: FormEvent) {
    event.preventDefault();
    if (renameId == null) return;
    const name = renameValue.trim();
    if (!name) {
      setError("Enter a category name.");
      return;
    }
    setError("");
    try {
      await renameCategory(renameId, name);
      setRenameId(null);
      await refresh();
    } catch (err) {
      setError(blogError(err));
    }
  }

  async function removeCategory(item: BlogCategory) {
    if (!(await confirmDialog({ title: `Delete “${item.name}”? Posts in it stay, without a category.`, tone: "danger" }))) return;
    setError("");
    try {
      await deleteCategory(item.id);
      if (category === item.name) {
        setCategory("all");
        setPage(1);
        await refresh({ category: "all", page: 1 });
      } else {
        await refresh();
      }
    } catch (err) {
      setError(blogError(err));
    }
  }

  async function removePost(post: ListedPost) {
    if (!(await confirmDialog({ title: `Delete “${post.title}”?`, tone: "danger" }))) return;
    setMenuId(null);
    setError("");
    try {
      await deletePost(post.id);
      const nextPage = posts.length === 1 && page > 1 ? page - 1 : page;
      setPage(nextPage);
      await refresh({ page: nextPage });
    } catch (err) {
      setError(blogError(err));
    }
  }

  function openAddAuthor() {
    setAuthorModalMode("add");
    setSelectedAuthor(null);
    setAuthorForm(emptyAuthorForm());
    setAuthorModalOpen(true);
  }

  function openEditAuthor(author: BlogAuthor) {
    setAuthorModalMode("edit");
    setSelectedAuthor(author);
    setAuthorForm({
      name: author.name || "",
      phone: author.phone || "",
      email: author.email || "",
      role: "author",
    });
    setAuthorModalOpen(true);
  }

  async function submitAuthor() {
    const name = authorForm.name.trim();
    const phone = authorForm.phone.trim();
    const email = authorForm.email.trim();
    if (!name) {
      setError("Name is required");
      return;
    }
    if (!phone && !email) {
      setError("Provide at least one of phone or email");
      return;
    }
    setAuthorSubmitting(true);
    setError("");
    try {
      if (authorModalMode === "add") {
        await createAuthor({
          name,
          phone: phone || null,
          email: email || null,
          status: "active",
        });
      } else if (selectedAuthor) {
        await updateAuthor(selectedAuthor.author_id, {
          name,
          phone: phone || null,
          email: email || null,
        });
      }
      setAuthorModalOpen(false);
      await loadAuthors();
    } catch (err) {
      setError(blogError(err));
    } finally {
      setAuthorSubmitting(false);
    }
  }

  const from = total === 0 ? 0 : (page - 1) * PAGE_SIZE + 1;
  const to = Math.min(page * PAGE_SIZE, total);
  const fieldClass =
    "h-10 rounded-lg border border-zinc-300 bg-white px-3 text-sm text-zinc-900 outline-none focus:border-zinc-900";

  return (
    <div className="min-w-0 space-y-4" onClick={() => setMenuId(null)}>
      <PageHeaderActions>
        {mayEditPosts ? (
          <HeaderActionButton label="New post" icon={Plus} onClick={() => navigate("/blog/editor")} />
        ) : null}
      </PageHeaderActions>

      <div>
        <h1 className="text-lg font-semibold text-zinc-900">Blog posts</h1>
        <p className="text-sm text-zinc-500">Write, publish, and organize stories. Every author sees the same list.</p>
      </div>

      {error ? <p className="text-sm text-red-600">{error}</p> : null}

      <section className="grid gap-3 sm:grid-cols-3">
        {[
          ["Total posts", counts.all],
          ["Published", counts.published],
          ["Drafts", counts.draft],
        ].map(([label, value]) => (
          <article key={String(label)} className="rounded-xl border border-zinc-200 bg-white px-4 py-3">
            <p className="text-sm text-zinc-500">{label}</p>
            <strong className="text-2xl text-zinc-900">{value}</strong>
          </article>
        ))}
      </section>

      <form className="flex flex-wrap gap-2" onSubmit={applyFilters}>
        <select
          aria-label="Category"
          className={fieldClass}
          value={category}
          onChange={(event) => {
            const next = event.target.value;
            setCategory(next);
            setPage(1);
            void refresh({ category: next, page: 1 });
          }}
        >
          <option value="all">All categories</option>
          {categories.map((item) => (
            <option key={item.id} value={item.name}>
              {item.name}
            </option>
          ))}
        </select>
        <select
          aria-label="Status"
          className={fieldClass}
          value={status}
          onChange={(event) => {
            const next = event.target.value;
            setStatus(next);
            setPage(1);
            void refresh({ status: next, page: 1 });
          }}
        >
          <option value="all">All statuses</option>
          <option value="published">Published</option>
          <option value="draft">Draft</option>
        </select>
        <input
          className={`${fieldClass} min-w-48 flex-1`}
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Search posts by title"
        />
        <button type="submit" className="h-10 rounded-lg bg-zinc-900 px-4 text-sm font-medium text-white">
          Search
        </button>
      </form>

      <section className="overflow-hidden rounded-xl border border-zinc-200 bg-white">
        <div className="overflow-x-auto">
          <table className="min-w-full text-sm">
            <thead className="bg-zinc-50 text-left text-zinc-500">
              <tr>
                <th className="px-4 py-3 font-medium">Title</th>
                <th className="px-4 py-3 font-medium">Category</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 font-medium">Author</th>
                <th className="px-4 py-3 font-medium">Published</th>
                <th className="px-4 py-3 font-medium">Actions</th>
              </tr>
            </thead>
            <tbody>
              {posts.map((post) => {
                const thumb = mediaUrl(post.thumbnail_url || undefined);
                const author = post.author_name || "—";
                return (
                  <tr key={post.id} className="border-t border-zinc-200">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        {thumb ? (
                          <img src={thumb} alt="" className="h-10 w-14 rounded object-cover" />
                        ) : (
                          <span className="h-10 w-14 rounded bg-zinc-100" />
                        )}
                        <div>
                          <strong className="block text-zinc-900">{post.title}</strong>
                          <p className="max-w-xs truncate text-zinc-500">{post.description || "—"}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-zinc-700">{post.category || "—"}</td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${
                          post.status === "published"
                            ? "bg-emerald-50 text-emerald-700"
                            : "bg-zinc-100 text-zinc-600"
                        }`}
                      >
                        {post.status === "published" ? "Published" : "Draft"}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <span className="flex h-8 w-8 items-center justify-center rounded-full bg-zinc-100 text-xs font-medium text-zinc-700">
                          {initials(author === "—" ? "A" : author)}
                        </span>
                        <div>
                          <strong className="block text-zinc-900">{author}</strong>
                          <p className="text-xs capitalize text-zinc-500">
                            {(post.author_role || "Author").replace(/_/g, " ")}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-zinc-600">{formatWhen(post.published_at)}</td>
                    <td className="px-4 py-3">
                      <PostRowActions
                        post={post}
                        open={menuId === post.id}
                        onToggle={() => setMenuId((current) => (current === post.id ? null : post.id))}
                        onClose={() => setMenuId(null)}
                        onDelete={() => void removePost(post)}
                        canEditPosts={mayEditPosts}
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {!posts.length ? <p className="px-4 py-8 text-sm text-zinc-500">No posts match these filters.</p> : null}
        <footer className="flex items-center justify-between border-t border-zinc-200 px-4 py-3 text-sm text-zinc-500">
          <p>
            Showing {from}–{to} of {total}
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              className="rounded-lg border border-zinc-300 px-3 py-1 disabled:opacity-40"
              disabled={page <= 1}
              onClick={() => {
                setPage(page - 1);
                void refresh({ page: page - 1 });
              }}
            >
              Previous
            </button>
            <button
              type="button"
              className="rounded-lg border border-zinc-300 px-3 py-1 disabled:opacity-40"
              disabled={page >= totalPages}
              onClick={() => {
                setPage(page + 1);
                void refresh({ page: page + 1 });
              }}
            >
              Next
            </button>
          </div>
        </footer>
      </section>

      <div className="grid gap-4 md:grid-cols-2">
        <section className="rounded-xl border border-zinc-200 bg-white p-4">
          <h2 className="text-sm font-semibold text-zinc-900">Categories</h2>
          {mayEditCategories ? (
            <form className="mt-3 flex gap-2" onSubmit={saveCategory}>
              <input
                className={`${fieldClass} flex-1`}
                value={categoryName}
                onChange={(event) => setCategoryName(event.target.value)}
                placeholder="New category"
              />
              <button type="submit" className="h-10 rounded-lg border border-zinc-300 px-4 text-sm text-zinc-800">
                Add
              </button>
            </form>
          ) : null}
          <ul className="mt-3 divide-y divide-zinc-100">
            {categories.map((item) => (
              <li key={item.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                {renameId === item.id ? (
                  <form className="flex flex-1 gap-2" onSubmit={saveRename}>
                    <input
                      className={`${fieldClass} flex-1`}
                      value={renameValue}
                      onChange={(event) => setRenameValue(event.target.value)}
                    />
                    <button type="submit" className="text-zinc-900">
                      Save
                    </button>
                  </form>
                ) : (
                  <span className="text-zinc-800">
                    {item.name} <span className="text-zinc-400">({item.post_count})</span>
                  </span>
                )}
                {mayEditCategories ? (
                  <span className="flex gap-3 text-zinc-500">
                    <button
                      type="button"
                      onClick={() => {
                        setRenameId(item.id);
                        setRenameValue(item.name);
                      }}
                    >
                      Rename
                    </button>
                    <button type="button" className="text-red-600" onClick={() => void removeCategory(item)}>
                      Delete
                    </button>
                  </span>
                ) : null}
              </li>
            ))}
          </ul>
        </section>

        <section className="rounded-xl border border-zinc-200 bg-white p-4">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-sm font-semibold text-zinc-900">Authors</h2>
            {mayManageAuthors ? (
              <button
                type="button"
                onClick={openAddAuthor}
                className="inline-flex h-9 items-center gap-1 rounded-lg border border-zinc-300 px-3 text-sm text-zinc-800"
              >
                <Plus className="h-4 w-4" />
                Add Author
              </button>
            ) : null}
          </div>
          <ul className="mt-3 divide-y divide-zinc-100">
            {(() => {
              const partnerAuthors = authors.filter((author) => author.source !== "employee");
              if (partnerAuthors.length === 0) {
                return <li className="py-2 text-sm text-zinc-500">No authors yet.</li>;
              }
              return partnerAuthors.map((author) => (
                <li key={author.author_id} className="flex items-center justify-between gap-3 py-2 text-sm">
                  <div className="min-w-0">
                    <p className="truncate text-zinc-800">{author.name}</p>
                    <p className="truncate text-xs text-zinc-400">
                      {[author.email, author.phone].filter(Boolean).join(" · ") || "Author"}
                    </p>
                  </div>
                  {mayManageAuthors ? (
                    <button
                      type="button"
                      className="shrink-0 text-zinc-500 hover:text-zinc-900"
                      onClick={() => openEditAuthor(author)}
                    >
                      Edit
                    </button>
                  ) : null}
                </li>
              ));
            })()}
          </ul>
        </section>
      </div>

      <Modal
        open={authorModalOpen}
        onClose={() => setAuthorModalOpen(false)}
        title={authorModalMode === "add" ? "Add Author" : "Edit Author"}
        maxWidthClassName="max-w-lg"
      >
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void submitAuthor();
          }}
          className="space-y-4"
        >
          <div>
            <label className="mb-1 block text-sm font-medium text-zinc-700">Name *</label>
            <input
              type="text"
              value={authorForm.name}
              onChange={(event) => setAuthorForm({ ...authorForm, name: event.target.value })}
              className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm focus:border-transparent focus:outline-none focus:ring-2 focus:ring-zinc-900"
              required
            />
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium text-zinc-700">Phone</label>
            <input
              type="tel"
              value={authorForm.phone}
              onChange={(event) => setAuthorForm({ ...authorForm, phone: event.target.value })}
              className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm focus:border-transparent focus:outline-none focus:ring-2 focus:ring-zinc-900"
              placeholder="e.g. 9876543210"
            />
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium text-zinc-700">Email</label>
            <input
              type="email"
              value={authorForm.email}
              onChange={(event) => setAuthorForm({ ...authorForm, email: event.target.value })}
              className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm focus:border-transparent focus:outline-none focus:ring-2 focus:ring-zinc-900"
              placeholder="name@example.com"
            />
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium text-zinc-700">Role *</label>
            <select
              value={authorForm.role}
              disabled
              className="w-full rounded-lg border border-zinc-300 bg-zinc-50 px-3 py-2 text-sm text-zinc-700"
            >
              <option value="author">Author</option>
            </select>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setAuthorModalOpen(false)}
              className="rounded-lg border border-zinc-300 px-4 py-2 text-sm text-zinc-700"
              disabled={authorSubmitting}
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={authorSubmitting}
              className="inline-flex items-center gap-2 rounded-lg bg-zinc-900 px-4 py-2 text-sm text-white disabled:opacity-60"
            >
              {authorSubmitting ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              {authorModalMode === "add" ? "Create" : "Save"}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
