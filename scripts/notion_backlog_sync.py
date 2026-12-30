#!/usr/bin/env python3
"""Hält die Notion-Datenbank "Backlog" gleich wie die GitHub-Issues (siehe docs/SYNC.md).

GitHub → Notion: jedes Issue ist eine Zeile (Nr., Titel, Typ = Labels, Phase = Milestone, Status, Link, Beschreibung).
Notion → GitHub: eine Zeile mit Titel, aber ohne Nr. wird als Issue angelegt und bekommt danach Nr. und Link.

Nur Python-Standardbibliothek. Umgebung: NOTION_TOKEN, NOTION_BACKLOG_DB, GITHUB_TOKEN, GITHUB_REPOSITORY.
`--dry-run` zeigt nur, was passieren würde.
"""
import json
import os
import sys
import time
import urllib.error
import urllib.request

NOTION_VERSION = "2022-06-28"
DRY = "--dry-run" in sys.argv
REPO = os.environ.get("GITHUB_REPOSITORY", "JosuaBebie/drum-notebook")
DB = os.environ.get("NOTION_BACKLOG_DB", "")
TEXT_MAX = 2000  # Notion: höchstens 2000 Zeichen pro Textstück


def call(url, method="GET", body=None, headers=None):
    data = json.dumps(body).encode() if body is not None else None
    for attempt in range(5):
        req = urllib.request.Request(url, data=data, method=method, headers=headers or {})
        try:
            with urllib.request.urlopen(req) as res:
                raw = res.read()
                return json.loads(raw) if raw else None
        except urllib.error.HTTPError as e:
            if e.code in (429, 502, 503) and attempt < 4:  # Ratenlimit / kurz nicht erreichbar
                time.sleep(float(e.headers.get("Retry-After", 2 ** attempt)))
                continue
            sys.exit(f"{method} {url} → {e.code}: {e.read().decode()[:500]}")


def gh(path, method="GET", body=None):
    return call(f"https://api.github.com/repos/{REPO}{path}", method, body, {
        "Authorization": f"Bearer {os.environ['GITHUB_TOKEN']}",
        "Accept": "application/vnd.github+json",
        "Content-Type": "application/json",
    })


def notion(path, method="GET", body=None):
    time.sleep(0.35)  # Notion erlaubt ~3 Anfragen pro Sekunde
    return call(f"https://api.notion.com/v1{path}", method, body, {
        "Authorization": f"Bearer {os.environ['NOTION_TOKEN']}",
        "Notion-Version": NOTION_VERSION,
        "Content-Type": "application/json",
    })


def github_issues():
    issues, page = [], 1
    while True:
        batch = gh(f"/issues?state=all&per_page=100&page={page}")
        issues += [i for i in batch if "pull_request" not in i]
        if len(batch) < 100:
            return issues
        page += 1


def notion_rows():
    rows, cursor = [], None
    while True:
        body = {"page_size": 100, **({"start_cursor": cursor} if cursor else {})}
        res = notion(f"/databases/{DB}/query", "POST", body)
        rows += res["results"]
        if not res.get("has_more"):
            return rows
        cursor = res["next_cursor"]


def plain(prop):
    """Text aus einer Titel- oder Text-Eigenschaft."""
    return "".join(t["plain_text"] for t in prop.get(prop["type"]) or [])


def read_row(row):
    p = row["properties"]
    return {
        "Titel": plain(p["Titel"]),
        "Nr.": p["Nr."]["number"],
        "Typ": sorted(o["name"] for o in p["Typ"]["multi_select"]),
        "Phase": (p["Phase"]["select"] or {}).get("name"),
        "Status": (p["Status"]["select"] or {}).get("name"),
        "GitHub": p["GitHub"]["url"],
        "Beschreibung": plain(p["Beschreibung"]),
    }


def wanted(issue):
    return {
        "Titel": issue["title"],
        "Nr.": issue["number"],
        "Typ": sorted(l["name"] for l in issue["labels"]),
        "Phase": (issue.get("milestone") or {}).get("title"),
        "Status": "erledigt" if issue["state"] == "closed" else "offen",
        "GitHub": issue["html_url"],
        "Beschreibung": (issue.get("body") or "")[:TEXT_MAX],
    }


def to_notion(v):
    text = lambda s: [{"text": {"content": s}}] if s else []
    return {
        "Titel": {"title": text(v["Titel"])},
        "Nr.": {"number": v["Nr."]},
        "Typ": {"multi_select": [{"name": n} for n in v["Typ"]]},
        "Phase": {"select": {"name": v["Phase"]} if v["Phase"] else None},
        "Status": {"select": {"name": v["Status"]}},
        "GitHub": {"url": v["GitHub"]},
        "Beschreibung": {"rich_text": text(v["Beschreibung"])},
    }


def create_issues_from_notion(rows, milestones):
    """Zeilen mit Titel, aber ohne Nr. → neues Issue. Gibt die neuen Issues zurück."""
    created = []
    for row in rows:
        v = read_row(row)
        if v["Nr."] is not None or not v["Titel"].strip():
            continue
        body = {"title": v["Titel"].strip(), "labels": v["Typ"] or ["backlog"],
                "body": (v["Beschreibung"] + "\n\n" if v["Beschreibung"] else "") + "_Aus Notion angelegt._"}
        if v["Phase"] in milestones:
            body["milestone"] = milestones[v["Phase"]]
        print(f"Notion → GitHub: neues Issue „{body['title']}“")
        if DRY:
            continue
        issue = gh("/issues", "POST", body)
        notion(f"/pages/{row['id']}", "PATCH", {"properties": to_notion(wanted(issue))})
        created.append(issue["number"])
    return created


def main():
    if not os.environ.get("NOTION_TOKEN"):
        print("::warning::Secret NOTION_TOKEN fehlt – Abgleich übersprungen (siehe docs/SYNC.md).")
        return
    for var in ("NOTION_BACKLOG_DB", "GITHUB_TOKEN"):
        if not os.environ.get(var):
            sys.exit(f"{var} fehlt")
    milestones = {m["title"]: m["number"] for m in gh("/milestones?state=all&per_page=100")}
    rows = notion_rows()
    created = create_issues_from_notion(rows, milestones)

    by_nr = {}
    for row in rows:
        nr = row["properties"]["Nr."]["number"]
        if nr is not None:
            by_nr[int(nr)] = row

    changed = 0
    for issue in github_issues():
        if issue["number"] in created:
            continue
        v = wanted(issue)
        row = by_nr.get(issue["number"])
        if row is None:
            print(f"GitHub → Notion: neu #{issue['number']} {issue['title']}")
            if not DRY:
                notion("/pages", "POST", {"parent": {"database_id": DB}, "properties": to_notion(v)})
            changed += 1
        elif read_row(row) != v:
            print(f"GitHub → Notion: geändert #{issue['number']} {issue['title']}")
            if not DRY:
                notion(f"/pages/{row['id']}", "PATCH", {"properties": to_notion(v)})
            changed += 1
    print(f"Fertig: {len(created)} Issue(s) aus Notion angelegt, {changed} Zeile(n) in Notion nachgeführt.")


if __name__ == "__main__":
    main()
