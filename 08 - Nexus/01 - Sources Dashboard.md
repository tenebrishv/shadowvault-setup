---
cssclasses:
  - page-white
tags:
  - dashboard
---

# 📚 SOURCES

> *Sections follow the canonical `status` lifecycle: `inbox → processing → completed`. See `99 - Meta/01 - Documentation/METADATA.md`.*
>
> *The Creator and Published columns come from the shared view, which knows which field each source type uses. An episode has no creator, so its series is shown.*

> [!info]- These tables need Dataview → Enable JavaScript Queries
> The Creator/Published columns below render through the shared view at `99 - Meta/05 - Views/badge-table/`. If a section shows raw code instead of a table, turn on **Enable JavaScript Queries** in Dataview's settings.

---

## 🔴 Currently Reading / Consuming

```dataviewjs
dv.view("99 - Meta/05 - Views/badge-table", {
  pages: dv.pages('"01 - Sources"')
    .where(p => p.status === "processing" || p.status === "active")
    .sort(p => p.created, "desc"),
  columns: ["creator", "published", ["Link", p => p.url]],
})
```

---

## 🟡 Queue — Captured, Not Started

```dataviewjs
dv.view("99 - Meta/05 - Views/badge-table", {
  pages: dv.pages('"01 - Sources"')
    .where(p => p.status === "inbox")
    .sort(p => p.created, "asc"),
  columns: ["creator", "published", ["Captured", p => p.created]],
})
```

---

## 🟢 Completed — Literature Notes Created

```dataviewjs
dv.view("99 - Meta/05 - Views/badge-table", {
  pages: dv.pages('"01 - Sources"')
    .where(p => p.status === "completed")
    .sort(p => p.created, "desc")
    .limit(20),
  columns: ["creator", "published", ["Link", p => p.url]],
})
```

---

## 📊 By Source Type

```dataview
TABLE WITHOUT ID
  key AS "Type",
  length(rows) AS "Count"
FROM "01 - Sources"
FLATTEN file.tags AS Tag
WHERE startswith(Tag, "#source/")
GROUP BY Tag
SORT length(rows) DESC
```

---

## ⚠️ Unfiled — Status Missing or Unrecognized

> *Should always be empty. Anything here has a `status` outside the canonical enum — a typo, a hand-edit, or a query written against a stale vocabulary.*

```dataviewjs
dv.view("99 - Meta/05 - Views/badge-table", {
  pages: dv.pages('"01 - Sources"')
    .where(p => !["inbox", "processing", "active", "completed", "archived"].includes(p.status))
    .sort(p => p.created, "asc"),
  columns: [["Raw status", p => p.status], "creator", ["Captured", p => p.created]],
})
```
