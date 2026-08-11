"use client";

import type { FormEvent, ReactNode } from "react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import {
  BookOpen,
  ClipboardList,
  ExternalLink,
  FileText,
  Folder,
  LayoutGrid,
  Lightbulb,
  Link2,
  List,
  MoreHorizontal,
  Presentation,
  Sheet,
  Star,
  X,
} from "lucide-react";
import {
  LIBRARY_COLOR_PALETTE,
  LIBRARY_RESOURCE_TYPES,
  LIBRARY_RESOURCE_TYPE_LABELS,
  LIBRARY_SECTION_ICONS,
  detectLibraryResourceType,
  type LibraryResourceType,
  type LibrarySectionIcon,
} from "@/lib/library";

type LibrarySection = {
  id: string;
  name: string;
  description: string | null;
  color: string | null;
  icon: string | null;
  position: number;
  updatedAt: string;
  createdBy: { id: string; login: string };
  _count: { resources: number };
};

type LibraryResource = {
  id: string;
  sectionId: string;
  title: string;
  description: string | null;
  url: string;
  type: string;
  isImportant: boolean;
  position: number;
  updatedAt: string;
  createdBy: { id: string; login: string };
  section: { id: string; name: string; color: string | null; icon: string | null };
  isFavorite: boolean;
};

type LibraryPanelProps = {
  isAdmin: boolean;
};

function cx(...parts: Array<string | false | null | undefined>) {
  return parts.filter(Boolean).join(" ");
}

function formatDate(value: string): string {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("ru-RU", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function pluralRu(n: number, one: string, few: string, many: string): string {
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) return one;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few;
  return many;
}

const fieldLabelClass = "mb-1 block text-xs font-medium text-slate-500";
const fieldInputClass =
  "w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-300 focus:bg-white focus:outline-none focus:ring-2 focus:ring-slate-900/8";
const fieldSelectClass =
  "w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 focus:border-slate-300 focus:bg-white focus:outline-none focus:ring-2 focus:ring-slate-900/8";
const modalOverlayClass =
  "fixed inset-0 z-[104] flex items-center justify-center bg-slate-900/20 p-4 backdrop-blur-[1px]";
const modalPanelClass =
  "max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-[20px] border border-slate-200/80 bg-white p-5 shadow-xl shadow-slate-300/25";
const modalTitleClass = "text-lg font-semibold tracking-tight text-slate-900";
const modalFooterClass =
  "mt-5 flex flex-wrap justify-end gap-2 border-t border-slate-100 pt-3.5";
const modalErrorClass =
  "rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700";
const btnPrimaryClass =
  "inline-flex items-center justify-center rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-slate-800 disabled:pointer-events-none disabled:opacity-50 sm:px-3.5 sm:py-2 sm:text-sm";
const btnSecondaryClass =
  "inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 shadow-sm transition hover:border-slate-300 hover:bg-slate-50 disabled:pointer-events-none disabled:opacity-50";
const btnGhostClass =
  "inline-flex items-center justify-center rounded-lg px-3 py-1.5 text-sm font-medium text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 disabled:pointer-events-none disabled:opacity-50";

function SectionIcon({
  icon,
  className,
}: {
  icon: string | null | undefined;
  className?: string;
}) {
  const props = { className: className ?? "size-5", strokeWidth: 1.75 as const };
  switch (icon) {
    case "folder":
      return <Folder {...props} />;
    case "file":
      return <FileText {...props} />;
    case "link":
      return <Link2 {...props} />;
    case "clipboard":
      return <ClipboardList {...props} />;
    case "lightbulb":
      return <Lightbulb {...props} />;
    default:
      return <BookOpen {...props} />;
  }
}

function ResourceTypeIcon({ type }: { type: string }) {
  const props = { className: "size-4", strokeWidth: 1.75 as const };
  switch (type) {
    case "instruction":
      return <ClipboardList {...props} />;
    case "document":
      return <FileText {...props} />;
    case "folder":
      return <Folder {...props} />;
    case "spreadsheet":
      return <Sheet {...props} />;
    case "presentation":
      return <Presentation {...props} />;
    default:
      return <Link2 {...props} />;
  }
}

function resourceMatchesQuery(resource: LibraryResource, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return [resource.title, resource.description, resource.url]
    .map((v) => (v ?? "").toLowerCase())
    .join("\n")
    .includes(q);
}

function ResourceCard({
  resource,
  isAdmin,
  layout,
  onToggleFavorite,
  onEdit,
  onDelete,
  onMoveUp,
  onMoveDown,
  canMoveUp,
  canMoveDown,
}: {
  resource: LibraryResource;
  isAdmin: boolean;
  layout: "cards" | "list";
  onToggleFavorite: () => void;
  onEdit: () => void;
  onDelete: () => void;
  onMoveUp?: () => void;
  onMoveDown?: () => void;
  canMoveUp?: boolean;
  canMoveDown?: boolean;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const typeLabel =
    LIBRARY_RESOURCE_TYPE_LABELS[resource.type as LibraryResourceType] ??
    resource.type;

  return (
    <div
      className={cx(
        "relative rounded-xl border border-slate-200/80 bg-white shadow-sm",
        layout === "list" ? "flex flex-col gap-2 p-3 sm:flex-row sm:items-center" : "p-3.5",
      )}
    >
      <div className="flex min-w-0 flex-1 gap-3">
        <div className="inline-flex size-9 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-600">
          <ResourceTypeIcon type={resource.type} />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <h3 className="min-w-0 truncate text-sm font-semibold text-slate-900">
              {resource.title}
            </h3>
            {resource.isImportant ? (
              <span className="rounded-full border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-[10px] font-medium text-amber-800">
                Важное
              </span>
            ) : null}
          </div>
          {resource.description?.trim() ? (
            <p className="mt-0.5 line-clamp-2 text-xs text-slate-500">
              {resource.description}
            </p>
          ) : null}
          <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-slate-400">
            <span>{typeLabel}</span>
            <span>{formatDate(resource.updatedAt)}</span>
            <span>{resource.createdBy.login}</span>
          </div>
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-1.5">
        <button
          type="button"
          className={cx(
            "inline-flex size-8 items-center justify-center rounded-lg transition",
            resource.isFavorite
              ? "text-amber-500 hover:bg-amber-50"
              : "text-slate-400 hover:bg-slate-50 hover:text-slate-600",
          )}
          aria-label={
            resource.isFavorite ? "Убрать из избранного" : "В избранное"
          }
          onClick={onToggleFavorite}
        >
          <Star
            className="size-4"
            strokeWidth={1.75}
            fill={resource.isFavorite ? "currentColor" : "none"}
          />
        </button>
        <a
          href={resource.url}
          target="_blank"
          rel="noopener noreferrer"
          className={btnSecondaryClass}
        >
          <ExternalLink className="mr-1 size-3.5" />
          Открыть
        </a>
        {isAdmin ? (
          <div className="relative">
            <button
              type="button"
              className="inline-flex size-8 items-center justify-center rounded-lg text-slate-400 transition hover:bg-slate-50 hover:text-slate-700"
              aria-label="Меню материала"
              onClick={() => setMenuOpen((o) => !o)}
            >
              <MoreHorizontal className="size-4" />
            </button>
            {menuOpen ? (
              <div className="absolute right-0 z-20 mt-1 w-36 overflow-hidden rounded-lg border border-slate-200 bg-white py-1 shadow-lg">
                <button
                  type="button"
                  className="flex w-full px-3 py-1.5 text-left text-xs text-slate-700 hover:bg-slate-50"
                  onClick={() => {
                    setMenuOpen(false);
                    onEdit();
                  }}
                >
                  Редактировать
                </button>
                {canMoveUp && onMoveUp ? (
                  <button
                    type="button"
                    className="flex w-full px-3 py-1.5 text-left text-xs text-slate-700 hover:bg-slate-50"
                    onClick={() => {
                      setMenuOpen(false);
                      onMoveUp();
                    }}
                  >
                    Выше
                  </button>
                ) : null}
                {canMoveDown && onMoveDown ? (
                  <button
                    type="button"
                    className="flex w-full px-3 py-1.5 text-left text-xs text-slate-700 hover:bg-slate-50"
                    onClick={() => {
                      setMenuOpen(false);
                      onMoveDown();
                    }}
                  >
                    Ниже
                  </button>
                ) : null}
                <button
                  type="button"
                  className="flex w-full px-3 py-1.5 text-left text-xs text-red-700 hover:bg-red-50"
                  onClick={() => {
                    setMenuOpen(false);
                    onDelete();
                  }}
                >
                  Удалить
                </button>
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}

export default function LibraryPanel({ isAdmin }: LibraryPanelProps) {
  const [sections, setSections] = useState<LibrarySection[]>([]);
  const [resources, setResources] = useState<LibraryResource[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState<"" | LibraryResourceType>("");
  const [selectedSectionId, setSelectedSectionId] = useState<string | null>(null);
  const [sectionView, setSectionView] = useState<"cards" | "list">("cards");
  const [sectionSearch, setSectionSearch] = useState("");

  const [isSectionFormOpen, setIsSectionFormOpen] = useState(false);
  const [editingSection, setEditingSection] = useState<LibrarySection | null>(null);
  const [sectionName, setSectionName] = useState("");
  const [sectionDescription, setSectionDescription] = useState("");
  const [sectionColor, setSectionColor] = useState<string>(LIBRARY_COLOR_PALETTE[0]);
  const [sectionIcon, setSectionIcon] = useState<LibrarySectionIcon>("book");
  const [sectionFormError, setSectionFormError] = useState<string | null>(null);
  const [isSectionSaving, setIsSectionSaving] = useState(false);

  const [isResourceFormOpen, setIsResourceFormOpen] = useState(false);
  const [editingResource, setEditingResource] = useState<LibraryResource | null>(null);
  const [resourceTitle, setResourceTitle] = useState("");
  const [resourceDescription, setResourceDescription] = useState("");
  const [resourceUrl, setResourceUrl] = useState("");
  const [resourceSectionId, setResourceSectionId] = useState("");
  const [resourceType, setResourceType] = useState<LibraryResourceType>("link");
  const [resourceImportant, setResourceImportant] = useState(false);
  const [resourceFormError, setResourceFormError] = useState<string | null>(null);
  const [isResourceSaving, setIsResourceSaving] = useState(false);
  const [typeTouched, setTypeTouched] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [sectionsRes, resourcesRes] = await Promise.all([
        fetch("/api/library/sections"),
        fetch("/api/library/resources"),
      ]);
      if (!sectionsRes.ok || !resourcesRes.ok) {
        setError("Не удалось загрузить библиотеку");
        setSections([]);
        setResources([]);
        return;
      }
      const sectionsData = (await sectionsRes.json()) as {
        sections?: LibrarySection[];
      };
      const resourcesData = (await resourcesRes.json()) as {
        resources?: LibraryResource[];
      };
      setSections(sectionsData.sections ?? []);
      setResources(resourcesData.resources ?? []);
    } catch {
      setError("Не удалось загрузить библиотеку");
      setSections([]);
      setResources([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const filteredHomeResources = useMemo(() => {
    return resources.filter((r) => {
      if (typeFilter && r.type !== typeFilter) return false;
      return resourceMatchesQuery(r, searchQuery);
    });
  }, [resources, typeFilter, searchQuery]);

  const importantResources = useMemo(
    () => filteredHomeResources.filter((r) => r.isImportant),
    [filteredHomeResources],
  );

  const favoriteResources = useMemo(
    () => filteredHomeResources.filter((r) => r.isFavorite),
    [filteredHomeResources],
  );

  const selectedSection = useMemo(
    () => sections.find((s) => s.id === selectedSectionId) ?? null,
    [sections, selectedSectionId],
  );

  const sectionResources = useMemo(() => {
    if (!selectedSectionId) return [];
    return resources
      .filter((r) => r.sectionId === selectedSectionId)
      .filter((r) => resourceMatchesQuery(r, sectionSearch));
  }, [resources, selectedSectionId, sectionSearch]);

  function openSectionForm(section?: LibrarySection) {
    setEditingSection(section ?? null);
    setSectionName(section?.name ?? "");
    setSectionDescription(section?.description ?? "");
    setSectionColor(section?.color ?? LIBRARY_COLOR_PALETTE[0]);
    setSectionIcon(
      (section?.icon as LibrarySectionIcon) || "book",
    );
    setSectionFormError(null);
    setIsSectionFormOpen(true);
  }

  function openResourceForm(resource?: LibraryResource) {
    setEditingResource(resource ?? null);
    setResourceTitle(resource?.title ?? "");
    setResourceDescription(resource?.description ?? "");
    setResourceUrl(resource?.url ?? "");
    setResourceSectionId(
      resource?.sectionId ?? selectedSectionId ?? sections[0]?.id ?? "",
    );
    setResourceType(
      (resource?.type as LibraryResourceType) || "link",
    );
    setResourceImportant(resource?.isImportant ?? false);
    setTypeTouched(Boolean(resource));
    setResourceFormError(null);
    setIsResourceFormOpen(true);
  }

  async function handleSaveSection(event: FormEvent) {
    event.preventDefault();
    setIsSectionSaving(true);
    setSectionFormError(null);
    try {
      const response = await fetch(
        editingSection
          ? `/api/library/sections/${editingSection.id}`
          : "/api/library/sections",
        {
          method: editingSection ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: sectionName,
            description: sectionDescription,
            color: sectionColor,
            icon: sectionIcon,
          }),
        },
      );
      const payload = (await response.json().catch(() => null)) as {
        error?: string;
      } | null;
      if (!response.ok) {
        setSectionFormError(payload?.error ?? "Не удалось сохранить раздел");
        return;
      }
      setIsSectionFormOpen(false);
      await loadAll();
    } catch {
      setSectionFormError("Не удалось сохранить раздел");
    } finally {
      setIsSectionSaving(false);
    }
  }

  async function handleDeleteSection(section: LibrarySection) {
    if (
      !window.confirm(
        `Удалить раздел «${section.name}» и все материалы в нём?`,
      )
    ) {
      return;
    }
    const response = await fetch(`/api/library/sections/${section.id}`, {
      method: "DELETE",
    });
    if (response.ok) {
      if (selectedSectionId === section.id) setSelectedSectionId(null);
      await loadAll();
    }
  }

  async function reorderSections(orderedIds: string[]) {
    const response = await fetch("/api/library/sections/reorder", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sectionIds: orderedIds }),
    });
    if (response.ok) await loadAll();
  }

  function moveSection(sectionId: string, direction: -1 | 1) {
    const ids = sections.map((s) => s.id);
    const index = ids.indexOf(sectionId);
    const target = index + direction;
    if (index < 0 || target < 0 || target >= ids.length) return;
    const next = [...ids];
    const [item] = next.splice(index, 1);
    next.splice(target, 0, item);
    void reorderSections(next);
  }

  async function reorderResources(sectionId: string, orderedIds: string[]) {
    const response = await fetch("/api/library/resources/reorder", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sectionId, resourceIds: orderedIds }),
    });
    if (response.ok) await loadAll();
  }

  function moveResource(resource: LibraryResource, direction: -1 | 1) {
    const siblings = resources
      .filter((r) => r.sectionId === resource.sectionId)
      .sort((a, b) => a.position - b.position || a.title.localeCompare(b.title));
    const ids = siblings.map((r) => r.id);
    const index = ids.indexOf(resource.id);
    const target = index + direction;
    if (index < 0 || target < 0 || target >= ids.length) return;
    const next = [...ids];
    const [item] = next.splice(index, 1);
    next.splice(target, 0, item);
    void reorderResources(resource.sectionId, next);
  }

  async function handleSaveResource(event: FormEvent) {
    event.preventDefault();
    setIsResourceSaving(true);
    setResourceFormError(null);
    try {
      const response = await fetch(
        editingResource
          ? `/api/library/resources/${editingResource.id}`
          : "/api/library/resources",
        {
          method: editingResource ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title: resourceTitle,
            description: resourceDescription,
            url: resourceUrl,
            sectionId: resourceSectionId,
            type: resourceType,
            isImportant: resourceImportant,
          }),
        },
      );
      const payload = (await response.json().catch(() => null)) as {
        error?: string;
      } | null;
      if (!response.ok) {
        setResourceFormError(payload?.error ?? "Не удалось сохранить материал");
        return;
      }
      setIsResourceFormOpen(false);
      await loadAll();
    } catch {
      setResourceFormError("Не удалось сохранить материал");
    } finally {
      setIsResourceSaving(false);
    }
  }

  async function handleDeleteResource(resource: LibraryResource) {
    if (!window.confirm(`Удалить материал «${resource.title}»?`)) return;
    const response = await fetch(`/api/library/resources/${resource.id}`, {
      method: "DELETE",
    });
    if (response.ok) await loadAll();
  }

  async function toggleFavorite(resource: LibraryResource) {
    const response = await fetch(
      `/api/library/resources/${resource.id}/favorite`,
      { method: resource.isFavorite ? "DELETE" : "POST" },
    );
    if (!response.ok) return;
    setResources((prev) =>
      prev.map((r) =>
        r.id === resource.id ? { ...r, isFavorite: !r.isFavorite } : r,
      ),
    );
  }

  function onResourceUrlChange(value: string) {
    setResourceUrl(value);
    if (!typeTouched) {
      try {
        setResourceType(detectLibraryResourceType(value));
      } catch {
        /* ignore */
      }
    }
  }

  function renderResourceBlock(
    title: string,
    items: LibraryResource[],
  ): ReactNode {
    if (items.length === 0) return null;
    return (
      <section className="space-y-2">
        <h3 className="text-sm font-semibold text-slate-800">{title}</h3>
        <div className="grid grid-cols-1 gap-2 lg:grid-cols-2">
          {items.map((resource) => (
            <ResourceCard
              key={resource.id}
              resource={resource}
              isAdmin={isAdmin}
              layout="cards"
              onToggleFavorite={() => void toggleFavorite(resource)}
              onEdit={() => openResourceForm(resource)}
              onDelete={() => void handleDeleteResource(resource)}
            />
          ))}
        </div>
      </section>
    );
  }

  if (selectedSection) {
    return (
      <div className="space-y-3">
        <div className="overflow-hidden rounded-xl border border-slate-200/70 bg-white shadow-sm">
          <div className="flex flex-col gap-3 px-3 py-3 sm:px-3.5">
            <button
              type="button"
              className={btnGhostClass}
              onClick={() => {
                setSelectedSectionId(null);
                setSectionSearch("");
              }}
            >
              ← Назад к библиотеке
            </button>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span
                    className="inline-flex size-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600"
                    style={{
                      backgroundColor: `${selectedSection.color ?? "#F3F4F6"}88`,
                    }}
                  >
                    <SectionIcon icon={selectedSection.icon} />
                  </span>
                  <h2 className="text-lg font-semibold tracking-tight text-slate-900">
                    {selectedSection.name}
                  </h2>
                </div>
                <p className="mt-1 text-sm text-slate-600">
                  {selectedSection.description?.trim() || "Без описания"}
                </p>
              </div>
              {isAdmin ? (
                <button
                  type="button"
                  className={btnPrimaryClass}
                  onClick={() => openResourceForm()}
                >
                  Добавить материал
                </button>
              ) : null}
            </div>
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <input
                type="search"
                className={cx(fieldInputClass, "sm:flex-1")}
                placeholder="Поиск в разделе…"
                value={sectionSearch}
                onChange={(e) => setSectionSearch(e.target.value)}
              />
              <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5">
                <button
                  type="button"
                  className={cx(
                    "inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-medium",
                    sectionView === "cards"
                      ? "bg-white text-slate-900 shadow-sm"
                      : "text-slate-500",
                  )}
                  onClick={() => setSectionView("cards")}
                >
                  <LayoutGrid className="size-3.5" />
                  Карточки
                </button>
                <button
                  type="button"
                  className={cx(
                    "inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-medium",
                    sectionView === "list"
                      ? "bg-white text-slate-900 shadow-sm"
                      : "text-slate-500",
                  )}
                  onClick={() => setSectionView("list")}
                >
                  <List className="size-3.5" />
                  Список
                </button>
              </div>
            </div>
          </div>
        </div>

        {sectionResources.length === 0 ? (
          <p className="rounded-xl border border-dashed border-slate-300 bg-white px-4 py-8 text-center text-sm text-slate-500">
            В этом разделе пока нет материалов.
          </p>
        ) : (
          <div
            className={cx(
              sectionView === "cards"
                ? "grid grid-cols-1 gap-2 lg:grid-cols-2"
                : "space-y-2",
            )}
          >
            {sectionResources.map((resource) => {
              const siblings = resources
                .filter((r) => r.sectionId === resource.sectionId)
                .sort(
                  (a, b) =>
                    a.position - b.position || a.title.localeCompare(b.title),
                );
              const siblingIndex = siblings.findIndex((r) => r.id === resource.id);
              return (
                <ResourceCard
                  key={resource.id}
                  resource={resource}
                  isAdmin={isAdmin}
                  layout={sectionView}
                  onToggleFavorite={() => void toggleFavorite(resource)}
                  onEdit={() => openResourceForm(resource)}
                  onDelete={() => void handleDeleteResource(resource)}
                  onMoveUp={() => moveResource(resource, -1)}
                  onMoveDown={() => moveResource(resource, 1)}
                  canMoveUp={siblingIndex > 0}
                  canMoveDown={
                    siblingIndex >= 0 && siblingIndex < siblings.length - 1
                  }
                />
              );
            })}
          </div>
        )}

        {isResourceFormOpen
          ? createPortal(renderResourceForm(), document.body)
          : null}
      </div>
    );
  }

  function renderResourceForm() {
    return (
      <div
        className={modalOverlayClass}
        role="dialog"
        aria-modal="true"
        onClick={() => !isResourceSaving && setIsResourceFormOpen(false)}
      >
        <div className={modalPanelClass} onClick={(e) => e.stopPropagation()}>
          <div className="flex items-start justify-between gap-2">
            <h2 className={modalTitleClass}>
              {editingResource ? "Редактировать материал" : "Новый материал"}
            </h2>
            <button
              type="button"
              className={btnGhostClass}
              onClick={() => setIsResourceFormOpen(false)}
            >
              <X className="size-4" />
            </button>
          </div>
          <form
            onSubmit={(e) => void handleSaveResource(e)}
            className="mt-4 space-y-3"
          >
            <div>
              <label className={fieldLabelClass} htmlFor="lib-res-title">
                Название
              </label>
              <input
                id="lib-res-title"
                className={fieldInputClass}
                value={resourceTitle}
                onChange={(e) => setResourceTitle(e.target.value)}
                required
              />
            </div>
            <div>
              <label className={fieldLabelClass} htmlFor="lib-res-desc">
                Описание
              </label>
              <textarea
                id="lib-res-desc"
                className={fieldInputClass}
                rows={2}
                value={resourceDescription}
                onChange={(e) => setResourceDescription(e.target.value)}
              />
            </div>
            <div>
              <label className={fieldLabelClass} htmlFor="lib-res-url">
                URL
              </label>
              <input
                id="lib-res-url"
                className={fieldInputClass}
                value={resourceUrl}
                onChange={(e) => onResourceUrlChange(e.target.value)}
                placeholder="https://"
                required
              />
            </div>
            <div>
              <label className={fieldLabelClass} htmlFor="lib-res-section">
                Раздел
              </label>
              <select
                id="lib-res-section"
                className={fieldSelectClass}
                value={resourceSectionId}
                onChange={(e) => setResourceSectionId(e.target.value)}
                required
              >
                <option value="" disabled>
                  Выберите раздел
                </option>
                {sections.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={fieldLabelClass} htmlFor="lib-res-type">
                Тип
              </label>
              <select
                id="lib-res-type"
                className={fieldSelectClass}
                value={resourceType}
                onChange={(e) => {
                  setTypeTouched(true);
                  setResourceType(e.target.value as LibraryResourceType);
                }}
              >
                {LIBRARY_RESOURCE_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {LIBRARY_RESOURCE_TYPE_LABELS[type]}
                  </option>
                ))}
              </select>
            </div>
            <label className="flex items-center gap-2 text-sm text-slate-700">
              <input
                type="checkbox"
                className="size-3.5 rounded border-slate-300"
                checked={resourceImportant}
                onChange={(e) => setResourceImportant(e.target.checked)}
              />
              Важное
            </label>
            {resourceFormError ? (
              <p className={modalErrorClass}>{resourceFormError}</p>
            ) : null}
            <div className={modalFooterClass}>
              <button
                type="button"
                className={btnGhostClass}
                disabled={isResourceSaving}
                onClick={() => setIsResourceFormOpen(false)}
              >
                Отмена
              </button>
              <button
                type="submit"
                className={btnPrimaryClass}
                disabled={isResourceSaving || sections.length === 0}
              >
                {isResourceSaving ? "Сохранение…" : "Сохранить"}
              </button>
            </div>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="overflow-hidden rounded-xl border border-slate-200/70 bg-white shadow-sm">
        <div className="flex flex-col gap-3 px-3 py-3 sm:px-3.5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <h2 className="text-base font-semibold tracking-tight text-slate-900">
                Библиотека
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Инструкции, документы и быстрые ссылки команды
              </p>
            </div>
            {isAdmin ? (
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  className={btnSecondaryClass}
                  onClick={() => openSectionForm()}
                >
                  Новый раздел
                </button>
                <button
                  type="button"
                  className={btnPrimaryClass}
                  disabled={sections.length === 0}
                  onClick={() => openResourceForm()}
                >
                  Добавить материал
                </button>
              </div>
            ) : null}
          </div>
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              type="search"
              className={cx(fieldInputClass, "sm:flex-1")}
              placeholder="Поиск по библиотеке…"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
            <select
              className={cx(fieldSelectClass, "sm:w-48")}
              value={typeFilter}
              onChange={(e) =>
                setTypeFilter(
                  e.target.value === ""
                    ? ""
                    : (e.target.value as LibraryResourceType),
                )
              }
            >
              <option value="">Все типы</option>
              {LIBRARY_RESOURCE_TYPES.map((type) => (
                <option key={type} value={type}>
                  {LIBRARY_RESOURCE_TYPE_LABELS[type]}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {error ? (
        <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          {error}
        </p>
      ) : null}

      {loading ? (
        <p className="px-2 py-8 text-center text-sm text-slate-500">Загрузка…</p>
      ) : (
        <>
          {renderResourceBlock("Важное", importantResources)}
          {renderResourceBlock("Моё избранное", favoriteResources)}

          <section className="space-y-2">
            <h3 className="text-sm font-semibold text-slate-800">Разделы</h3>
            {sections.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-300 bg-white px-4 py-10 text-center">
                <BookOpen className="mx-auto size-8 text-slate-300" strokeWidth={1.5} />
                <p className="mt-3 text-sm text-slate-600">
                  Пока нет разделов библиотеки.
                </p>
                {isAdmin ? (
                  <button
                    type="button"
                    className={cx(btnPrimaryClass, "mt-4")}
                    onClick={() => openSectionForm()}
                  >
                    Новый раздел
                  </button>
                ) : null}
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
                {sections.map((section) => (
                  <div key={section.id} className="group relative">
                    <button
                      type="button"
                      className="w-full text-left"
                      onClick={() => setSelectedSectionId(section.id)}
                    >
                      <div
                        className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm transition group-hover:border-slate-300 group-hover:shadow-md"
                        style={{
                          backgroundColor: `${section.color ?? "#F3F4F6"}44`,
                        }}
                      >
                        <div
                          className="mb-3 inline-flex size-10 items-center justify-center rounded-xl border border-white/70 bg-white/85 text-slate-600 shadow-sm"
                          aria-hidden
                        >
                          <SectionIcon icon={section.icon} />
                        </div>
                        <h4 className="line-clamp-2 text-base font-semibold text-slate-900">
                          {section.name}
                        </h4>
                        <p className="mt-1 line-clamp-2 min-h-[2.5rem] text-sm text-slate-600">
                          {section.description?.trim() || "Без описания"}
                        </p>
                        <div className="mt-2 space-y-0.5 text-[11px] text-slate-500">
                          <div>
                            {section._count.resources}{" "}
                            {pluralRu(
                              section._count.resources,
                              "материал",
                              "материала",
                              "материалов",
                            )}
                          </div>
                          <div>Обновлён: {formatDate(section.updatedAt)}</div>
                        </div>
                      </div>
                    </button>
                    {isAdmin ? (
                      <div className="absolute right-2 top-2">
                        <AdminSectionMenu
                          onEdit={() => openSectionForm(section)}
                          onDelete={() => void handleDeleteSection(section)}
                          onMoveUp={() => moveSection(section.id, -1)}
                          onMoveDown={() => moveSection(section.id, 1)}
                          canMoveUp={sections[0]?.id !== section.id}
                          canMoveDown={
                            sections[sections.length - 1]?.id !== section.id
                          }
                        />
                      </div>
                    ) : null}
                  </div>
                ))}
              </div>
            )}
          </section>
        </>
      )}

      {isSectionFormOpen
        ? createPortal(
            <div
              className={modalOverlayClass}
              role="dialog"
              aria-modal="true"
              onClick={() => !isSectionSaving && setIsSectionFormOpen(false)}
            >
              <div
                className={modalPanelClass}
                onClick={(e) => e.stopPropagation()}
              >
                <h2 className={modalTitleClass}>
                  {editingSection ? "Редактировать раздел" : "Новый раздел"}
                </h2>
                <form
                  onSubmit={(e) => void handleSaveSection(e)}
                  className="mt-4 space-y-3"
                >
                  <div>
                    <label className={fieldLabelClass} htmlFor="lib-sec-name">
                      Название
                    </label>
                    <input
                      id="lib-sec-name"
                      className={fieldInputClass}
                      value={sectionName}
                      onChange={(e) => setSectionName(e.target.value)}
                      required
                    />
                  </div>
                  <div>
                    <label className={fieldLabelClass} htmlFor="lib-sec-desc">
                      Описание
                    </label>
                    <textarea
                      id="lib-sec-desc"
                      className={fieldInputClass}
                      rows={2}
                      value={sectionDescription}
                      onChange={(e) => setSectionDescription(e.target.value)}
                    />
                  </div>
                  <div>
                    <div className={fieldLabelClass}>Цвет</div>
                    <div className="flex flex-wrap gap-2">
                      {LIBRARY_COLOR_PALETTE.map((color) => (
                        <button
                          key={color}
                          type="button"
                          className={cx(
                            "size-8 rounded-full border-2 transition",
                            sectionColor === color
                              ? "border-slate-800"
                              : "border-transparent",
                          )}
                          style={{ backgroundColor: color }}
                          aria-label={`Цвет ${color}`}
                          onClick={() => setSectionColor(color)}
                        />
                      ))}
                    </div>
                  </div>
                  <div>
                    <div className={fieldLabelClass}>Иконка</div>
                    <div className="flex flex-wrap gap-2">
                      {LIBRARY_SECTION_ICONS.map((icon) => (
                        <button
                          key={icon}
                          type="button"
                          className={cx(
                            "inline-flex size-9 items-center justify-center rounded-lg border transition",
                            sectionIcon === icon
                              ? "border-slate-800 bg-slate-900 text-white"
                              : "border-slate-200 bg-white text-slate-600",
                          )}
                          aria-label={icon}
                          onClick={() => setSectionIcon(icon)}
                        >
                          <SectionIcon icon={icon} className="size-4" />
                        </button>
                      ))}
                    </div>
                  </div>
                  {sectionFormError ? (
                    <p className={modalErrorClass}>{sectionFormError}</p>
                  ) : null}
                  <div className={modalFooterClass}>
                    <button
                      type="button"
                      className={btnGhostClass}
                      disabled={isSectionSaving}
                      onClick={() => setIsSectionFormOpen(false)}
                    >
                      Отмена
                    </button>
                    <button
                      type="submit"
                      className={btnPrimaryClass}
                      disabled={isSectionSaving}
                    >
                      {isSectionSaving ? "Сохранение…" : "Сохранить"}
                    </button>
                  </div>
                </form>
              </div>
            </div>,
            document.body,
          )
        : null}

      {isResourceFormOpen
        ? createPortal(renderResourceForm(), document.body)
        : null}
    </div>
  );
}

function AdminSectionMenu({
  onEdit,
  onDelete,
  onMoveUp,
  onMoveDown,
  canMoveUp,
  canMoveDown,
}: {
  onEdit: () => void;
  onDelete: () => void;
  onMoveUp: () => void;
  onMoveDown: () => void;
  canMoveUp: boolean;
  canMoveDown: boolean;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="relative">
      <button
        type="button"
        className="inline-flex size-8 items-center justify-center rounded-lg border border-slate-200/80 bg-white/90 text-slate-500 shadow-sm transition hover:text-slate-800"
        aria-label="Меню раздела"
        onClick={(e) => {
          e.stopPropagation();
          setOpen((o) => !o);
        }}
      >
        <MoreHorizontal className="size-4" />
      </button>
      {open ? (
        <div
          className="absolute right-0 z-20 mt-1 w-40 overflow-hidden rounded-lg border border-slate-200 bg-white py-1 shadow-lg"
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            className="flex w-full px-3 py-1.5 text-left text-xs text-slate-700 hover:bg-slate-50"
            onClick={() => {
              setOpen(false);
              onEdit();
            }}
          >
            Редактировать
          </button>
          {canMoveUp ? (
            <button
              type="button"
              className="flex w-full px-3 py-1.5 text-left text-xs text-slate-700 hover:bg-slate-50"
              onClick={() => {
                setOpen(false);
                onMoveUp();
              }}
            >
              Выше
            </button>
          ) : null}
          {canMoveDown ? (
            <button
              type="button"
              className="flex w-full px-3 py-1.5 text-left text-xs text-slate-700 hover:bg-slate-50"
              onClick={() => {
                setOpen(false);
                onMoveDown();
              }}
            >
              Ниже
            </button>
          ) : null}
          <button
            type="button"
            className="flex w-full px-3 py-1.5 text-left text-xs text-red-700 hover:bg-red-50"
            onClick={() => {
              setOpen(false);
              onDelete();
            }}
          >
            Удалить
          </button>
        </div>
      ) : null}
    </div>
  );
}
