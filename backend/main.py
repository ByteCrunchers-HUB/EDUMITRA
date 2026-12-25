import csv, io, re, sqlite3
from urllib.parse import quote_plus
import docx, pdfplumber
from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from pydantic import BaseModel
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity

app = FastAPI(title="Academic Friction Detector")

def q(sql, args=()):
    con = sqlite3.connect("friction.db")
    con.row_factory = sqlite3.Row
    with con:
        cur = con.execute(sql, args)
        rows, last = cur.fetchall(), cur.lastrowid
    con.close()
    return rows, last

for s in ["subjects(id INTEGER PRIMARY KEY, name TEXT)",
          "concepts(id INTEGER PRIMARY KEY, sid INT, unit TEXT, name TEXT)",
          "feedback(id INTEGER PRIMARY KEY, sid INT, text TEXT)",
          "results(sid INT, test TEXT, question TEXT, attempts INT, wrong INT)"]:
    q("CREATE TABLE IF NOT EXISTS " + s)

def read_text(f: UploadFile):
    data, n = f.file.read(), (f.filename or "").lower()
    if n.endswith(".pdf"):
        with pdfplumber.open(io.BytesIO(data)) as p:
            return "\n".join(pg.extract_text() or "" for pg in p.pages)
    if n.endswith(".docx"):
        d = docx.Document(io.BytesIO(data))
        cells = [c.text for t in d.tables for r in t.rows for c in r.cells]
        return "\n".join([p.text for p in d.paragraphs] + cells)
    return data.decode("utf-8-sig", errors="ignore")

def parse_syllabus(text):
    units = []
    for line in text.splitlines():
        line = line.strip()
        if re.match(r"(text\s?books?|references?|course outcomes)", line, re.I):
            break
        m = re.match(r"(unit|module|chapter)\s*[-:]?\s*([ivx]+|\d+)\b[\s:.\-–]*(.*)", line, re.I)
        if m:
            units.append([f"Unit {m[2].upper()} {m[3]}".strip(), ""])
        elif units:
            units[-1][1] += " " + line
    out = []
    for unit, body in units:
        for c in re.split(r"[,;•:]|\.\s|\s[–-]\s", body):
            c = c.strip(" .")
            if 2 < len(c) < 90:
                out.append((unit, c))
    return out

def match(texts, concepts, threshold=0.15):
    """Map each text to the closest concept id, or None."""
    if not texts:
        return []
    vec = TfidfVectorizer(analyzer="char_wb", ngram_range=(3, 5))
    m = vec.fit_transform([c["name"] for c in concepts])
    sims = cosine_similarity(vec.transform(texts), m)
    return [concepts[r.argmax()]["id"] if r.max() >= threshold else None for r in sims]

def need(sid):
    rows = q("SELECT * FROM concepts WHERE sid=?", (sid,))[0]
    if not rows:
        raise HTTPException(404, "Subject not found")
    return rows

@app.get("/subjects")
def subjects():
    return [dict(r) for r in q("SELECT * FROM subjects")[0]]

@app.post("/subjects")
def add_subject(name: str = Form(...), file: UploadFile = File(...)):
    found = parse_syllabus(read_text(file))
    if not found:
        raise HTTPException(400, "No topics found. Use headings like 'Unit 1: Title'.")
    sid = q("INSERT INTO subjects(name) VALUES(?)", (name,))[1]
    for unit, c in found:
        q("INSERT INTO concepts(sid,unit,name) VALUES(?,?,?)", (sid, unit, c))
    return {"id": sid, "concepts": len(found)}

class Feedback(BaseModel):
    text: str

@app.post("/subjects/{sid}/feedback")
def add_feedback(sid: int, fb: Feedback):
    need(sid)
    items = [t.strip() for t in fb.text.splitlines() if t.strip()]
    for t in items:  # no name, roll number or IP is stored
        q("INSERT INTO feedback(sid,text) VALUES(?,?)", (sid, t))
    return {"added": len(items)}

@app.post("/subjects/{sid}/assessments")
def add_results(sid: int, file: UploadFile = File(...)):
    need(sid)
    try:
        rows = [(sid, r["test"], r["question"], int(r["attempts"]), int(r["wrong"]))
                for r in csv.DictReader(io.StringIO(read_text(file)))]
        assert rows and all(0 <= r[4] <= r[3] and r[3] > 0 for r in rows)
    except Exception:
        raise HTTPException(400, "CSV needs columns test,question,attempts,wrong")
    for test in {r[1] for r in rows}:  # re-upload replaces that test
        q("DELETE FROM results WHERE sid=? AND test=?", (sid, test))
    for r in rows:
        q("INSERT INTO results VALUES(?,?,?,?,?)", r)
    return {"added": len(rows)}

@app.get("/subjects/{sid}/report")
def report(sid: int):
    concepts = need(sid)
    subject = q("SELECT name FROM subjects WHERE id=?", (sid,))[0][0]["name"]
    fb = [r["text"] for r in q("SELECT text FROM feedback WHERE sid=?", (sid,))[0]]
    res = q("SELECT * FROM results WHERE sid=? ORDER BY rowid", (sid,))[0]
    fmap = match(fb, concepts)
    rmap = match([r["question"] for r in res], concepts)
    items = []
    for c in concepts:
        notes = [t for t, i in zip(fb, fmap) if i == c["id"]]
        tests = {}
        for r, i in zip(res, rmap):
            if i == c["id"]:
                t = tests.setdefault(r["test"], [0, 0])
                t[0] += r["wrong"]
                t[1] += r["attempts"]
        if not notes and not tests:
            continue
        rates = [w / a for w, a in tests.values()]
        err = rates[-1] if rates else 0
        share = len(notes) / max(len(fb), 1)
        score = 0.6 * err + 0.4 * min(share * 4, 1)
        term = quote_plus(f"{subject} {c['name']}")
        items.append({
            "concept": c["name"], "unit": c["unit"], "score": round(score * 100),
            "error": round(err * 100) if rates else None,
            "repeated": sum(x >= 0.4 for x in rates),
            "change": round((rates[-1] - rates[0]) * 100) if len(rates) > 1 else None,
            "mentions": len(notes), "examples": notes[:2],
            "video": f"https://www.youtube.com/results?search_query={term}",
            "reading": f"https://www.google.com/search?q={term}+notes"})
    items.sort(key=lambda x: -x["score"])
    return {"items": items, "unmatched": [t for t, i in zip(fb, fmap) if i is None]}
