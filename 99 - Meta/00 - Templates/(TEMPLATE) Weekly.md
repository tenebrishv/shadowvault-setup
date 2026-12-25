<%*
const { start, end, previous, next, parent } = await tp.user.periodicNoteHelpers.resolvePeriod(tp, "weekly");
%>---
type: periodic
period: weekly
date: <% start.format("YYYY-MM-DD") %>
tags:
  - Weekly
aliases:
month: "[[<% parent %>]]"
---

# WEEKLY REVIEW
## Week <% start.format("WW, GGGG") %>

***

### 🌟 Highlights

*What stood out this week?*

- 

***

### 🗒️ Notes Created This Week

```dataview
LIST
FROM ""
WHERE file.cday >= date("<% start.format("YYYY-MM-DD") %>")
AND file.cday < date("<% end.format("YYYY-MM-DD") %>")
AND type != "periodic"
SORT file.ctime ASC
```

***

### 📅 Daily Notes This Week

```dataview
LIST
FROM "06 - Daily"
WHERE file.cday >= date("<% start.format("YYYY-MM-DD") %>")
AND file.cday < date("<% end.format("YYYY-MM-DD") %>")
SORT file.cday ASC
```

***

### 🌱 Open Threads

*Projects, seedlings, or reviews still needing attention.*

- 

***

### 🔭 Plan for Next Week

*What deserves focus next?*

- 

***

### 🗓️ Navigation

↑ Month: [[<% parent %>]]

← [[<% previous %>]] | [[<% next %>]] →
