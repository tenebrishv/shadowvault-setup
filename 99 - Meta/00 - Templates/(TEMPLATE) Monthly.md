<%*
const { start, end, previous, next, parent } = await tp.user.periodicNoteHelpers.resolvePeriod(tp, "monthly");
%>---
type: periodic
period: monthly
date: <% start.format("YYYY-MM-DD") %>
tags:
  - Monthly
aliases:
year: "[[<% parent %>]]"
---

# MONTHLY REVIEW
## <% start.format("MMMM YYYY") %>

***

### 🌟 Patterns & Themes

*What recurred this month? What surprised you?*

- 

***

### 🗒️ Notes Created This Month

```dataview
LIST
FROM ""
WHERE file.cday >= date("<% start.format("YYYY-MM-DD") %>")
AND file.cday < date("<% end.format("YYYY-MM-DD") %>")
AND type != "periodic"
SORT growth ASC
```

***

### 🗺️ MOCs Touched This Month

*Which Maps of Content grew or need updating?*

- 

***

### 🌲 Growth Stage Snapshot

```dataview
TABLE WITHOUT ID
  growth AS "Growth", length(rows) AS "Count"
FROM "03 - Permanent Notes"
GROUP BY growth
SORT growth ASC
```

***

### 🔭 Neglected Areas

*Topics or projects that haven't been touched in a while.*

- 

***

### 🗓️ Navigation

↑ Year: [[<% parent %>]]

← [[<% previous %>]] | [[<% next %>]] →
