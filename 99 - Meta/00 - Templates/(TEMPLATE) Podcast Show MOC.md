---
type: moc
tags: podcast-show
host: 
general_subject: 
episode_count: 
url: 
aliases:
  - "<% tp.file.title %>"
created: <% tp.date.now("YYYY-MM-DDTHH:mm") %>
---

# <% tp.file.title %>

> [!info]- Show Info
> **Host:** 
> **Genres:** 
> **Episodes published:** 

## Episodes

```dataview
LIST
FROM #source/podcast
WHERE contains(show, [[]])
SORT publish_date DESC
```

## Threads & Themes

