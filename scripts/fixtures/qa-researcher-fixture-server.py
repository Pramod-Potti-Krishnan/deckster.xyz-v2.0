"""Offline localhost HTTP fixture server running the REAL Researcher Q&A code.

Used by Studio's `scripts/test-qa-file-consent-acceptance.mjs` to exercise the
real Studio route handlers over a real HTTP transport into the real Researcher
FastAPI router (`routers/qa.py`), corpus service (`services/qa_corpus.py`),
answer gate pipeline (`services/qa_answer.py`), upload ID mapping
(`routers/files.py::_document_id_for_job`), and owner verification
(`services/owner_identity.py`) — with zero real DBs, zero real external APIs,
and zero paid calls.
"""

from __future__ import annotations

import hashlib
import json
import math
import os
import re
import sys
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import Any, Dict, List, Optional

RESEARCHER_DIR = os.environ.get("RESEARCHER_REPO_DIR") or sys.argv[1]
if RESEARCHER_DIR not in sys.path:
    sys.path.insert(0, RESEARCHER_DIR)

os.environ["KNOWLEDGE_API_KEY"] = os.environ.get("KNOWLEDGE_API_KEY", "acceptance-fixture-key")

from fastapi import FastAPI
from fastapi.testclient import TestClient

from routers import qa as qa_router
from routers.files import _document_id_for_job
from services import auth as auth_service
from services import qa_answer, qa_corpus
from services import vector_store

auth_service.KNOWLEDGE_API_KEY = os.environ["KNOWLEDGE_API_KEY"]

_LOCK = threading.RLock()
_DIM = 768
_WORD_RE = re.compile(r"[a-z0-9]+")


def _deterministic_embed(texts: List[str]) -> List[List[float]]:
    """Deterministic hashed bag-of-words 768-d unit vectors for offline cosine retrieval."""
    with _LOCK:
        STATE["embeddings"].extend(list(texts))
    vectors: List[List[float]] = []
    for text in texts:
        vec = [0.0] * _DIM
        tokens = _WORD_RE.findall((text or "").lower())
        for tok in tokens:
            if len(tok) < 2:
                continue
            digest = hashlib.sha256(tok.encode("utf-8")).digest()
            idx = int.from_bytes(digest[:2], "big") % _DIM
            vec[idx] += 1.0
        norm = math.sqrt(sum(v * v for v in vec)) or 1.0
        vectors.append([v / norm for v in vec])
    return vectors


def _cosine(a: List[float], b: List[float]) -> float:
    return sum(x * y for x, y in zip(a, b))


class FixtureSupabase:
    def table(self, name: str):
        return _FixtureQuery(name)

    def rpc(self, name: str, params: Dict[str, Any]):
        qvec = params["query_embedding"]
        corpus_id = params["match_corpus_id"]
        version = params["match_version"]
        count = params["match_count"]
        threshold = params["match_threshold"]
        source_refs = params.get("match_source_refs")

        with _LOCK:
            candidates = []
            for row in STATE["published_qa_chunks"]:
                if row["qa_corpus_id"] != corpus_id or row["corpus_version"] != version:
                    continue
                if source_refs is not None and row["source_ref"] not in source_refs:
                    continue
                emb = row.get("embedding")
                sim = _cosine(qvec, emb) if emb else 0.0
                if sim >= threshold:
                    candidates.append({**row, "similarity": round(sim, 6)})
            candidates.sort(key=lambda r: r["similarity"], reverse=True)
            out = candidates[:count]
        return type("Q", (), {"execute": lambda _s: type("R", (), {"data": out})()})()


class _FixtureQuery:
    def __init__(self, table_name: str):
        self.table_name = table_name
        self._op = "select"
        self._select_cols: Optional[str] = None
        self._eq: List[tuple[str, Any]] = []
        self._in: List[tuple[str, List[Any]]] = []
        self._lt: List[tuple[str, Any]] = []
        self._orders: List[str] = []
        self._range: Optional[tuple[int, int]] = None
        self._insert_rows: List[Dict[str, Any]] = []

    def select(self, cols: str):
        self._op = "select"
        self._select_cols = cols
        return self

    def eq(self, field: str, value: Any):
        self._eq.append((field, value))
        return self

    def in_(self, field: str, values: List[Any]):
        self._in.append((field, list(values)))
        return self

    def lt(self, field: str, value: Any):
        self._lt.append((field, value))
        return self

    def order(self, field: str):
        self._orders.append(field)
        return self

    def range(self, start: int, end: int):
        self._range = (start, end)
        return self

    def insert(self, rows: List[Dict[str, Any]]):
        self._op = "insert"
        self._insert_rows = list(rows)
        return self

    def delete(self):
        self._op = "delete"
        return self

    def execute(self):
        with _LOCK:
            if self._op == "insert":
                if self.table_name == "published_qa_chunks":
                    STATE["published_qa_chunks"].extend(self._insert_rows)
                return type("R", (), {"data": self._insert_rows})()

            if self._op == "delete":
                if self.table_name == "published_qa_chunks":
                    kept = []
                    for row in STATE["published_qa_chunks"]:
                        match = all(row.get(k) == v for k, v in self._eq) and all(
                            row.get(k) < v for k, v in self._lt
                        )
                        if not match:
                            kept.append(row)
                    STATE["published_qa_chunks"] = kept
                return type("R", (), {"data": []})()

            if self.table_name == "text_chunks":
                if STATE["fail_inventory"] and "text" not in (self._select_cols or ""):
                    raise RuntimeError("simulated inventory failure")
                page_idx = (
                    self._range[0] // qa_corpus._TEXT_CHUNKS_PAGE_SIZE
                    if self._range is not None
                    else 0
                )
                if (
                    STATE["fail_on_page"] is not None
                    and "text" in (self._select_cols or "")
                    and page_idx >= STATE["fail_on_page"]
                ):
                    raise RuntimeError("simulated mid-pagination read failure")
                source = STATE["text_chunks"]
            elif self.table_name == "published_qa_chunks":
                source = STATE["published_qa_chunks"]
            else:
                source = []

            matched = []
            for row in source:
                if not all(row.get(k) == v for k, v in self._eq):
                    continue
                if not all(row.get(k) in vals for k, vals in self._in):
                    continue
                matched.append(dict(row))

            for field in reversed(self._orders):
                matched.sort(key=lambda r: (r.get(field) is None, r.get(field)))

            if self._range is not None:
                start, end = self._range
                matched = matched[start : end + 1]

            if self.table_name == "text_chunks" and STATE["inject_unexpected_row"] is not None and "text" in (self._select_cols or ""):
                matched.append(dict(STATE["inject_unexpected_row"]))

            if self._select_cols and self._select_cols != "*":
                cols = [c.strip() for c in self._select_cols.split(",") if c.strip()]
                projected = [{k: row.get(k) for k in cols} for row in matched]
            else:
                projected = matched

            if self.table_name == "text_chunks":
                log_entry = {
                    "select": self._select_cols,
                    "eq": list(self._eq),
                    "in": list(self._in),
                    "range": self._range,
                    "row_count": len(projected),
                    "texts": [r.get("text") for r in projected if "text" in r],
                }
                if "text" in (self._select_cols or ""):
                    STATE["chunk_reads"].append(log_entry)
                else:
                    STATE["inventory_queries"].append(log_entry)

            return type("R", (), {"data": projected})()


STATE: Dict[str, Any] = {}


def reset_state() -> None:
    STATE.clear()
    STATE.update({
        "bindings": {},
        "jobs": {},
        "text_chunks": [],
        "published_qa_chunks": [],
        "fail_inventory": False,
        "fail_on_page": None,
        "inject_unexpected_row": None,
        "freeze_delay_ms": 0,
        "answer_delay_ms": 0,
        "omit_policy_marker": False,
        "inventory_queries": [],
        "chunk_reads": [],
        "embeddings": [],
        "returned_rows": [],
        "model_inputs": [],
        "model_calls": 0,
    })


reset_state()
_DB = FixtureSupabase()

# Wire REAL Researcher modules onto our simulated stores and scripted model.
vector_store._get_supabase = lambda: _DB
vector_store._embed_chunks = _deterministic_embed


def _load_binding(session_id: str) -> Optional[Dict[str, Any]]:
    with _LOCK:
        if STATE["fail_inventory"]:
            raise RuntimeError("simulated binding store unavailable")
        b = STATE["bindings"].get(session_id)
        return dict(b) if isinstance(b, dict) else None


def _list_jobs(session_id: str) -> List[Dict[str, Any]]:
    with _LOCK:
        if STATE["fail_inventory"]:
            raise RuntimeError("simulated ingest_jobs unavailable")
        return [dict(j) for j in STATE["jobs"].get(session_id, [])]


qa_corpus.session_binding_store.load_binding = _load_binding
qa_corpus.ingest_jobs.list_session_jobs = _list_jobs

_ORIG_RETRIEVE = qa_corpus.retrieve


def _spying_retrieve(*args, **kwargs):
    rows = _ORIG_RETRIEVE(*args, **kwargs)
    with _LOCK:
        STATE["returned_rows"].append([dict(r) for r in rows])
    return rows


qa_corpus.retrieve = _spying_retrieve

_ORIG_FREEZE = qa_corpus.freeze_corpus


def _spying_freeze(*args, **kwargs):
    delay_ms = STATE["freeze_delay_ms"]
    if delay_ms > 0:
        time.sleep(delay_ms / 1000.0)
    res = _ORIG_FREEZE(*args, **kwargs)
    if STATE["omit_policy_marker"] and isinstance(res, dict):
        res = {k: v for k, v in res.items() if k != "policy"}
    return res


qa_corpus.freeze_corpus = _spying_freeze


def _scripted_generate(prompt: str, **kwargs):
    delay_ms = STATE["answer_delay_ms"]
    if delay_ms > 0:
        time.sleep(delay_ms / 1000.0)
    with _LOCK:
        STATE["model_inputs"].append(prompt)
        if kwargs.get("responsibility") == "published_qa_ground":
            STATE["model_calls"] += 1

    usage = type("Usage", (), {"prompt_token_count": 400, "candidates_token_count": 60})()
    if kwargs.get("responsibility") != "published_qa_ground":
        # Restyle: preserve the grounded text verbatim so numeric/entity guards hold.
        text_marker = "Text:\n"
        idx = prompt.find(text_marker)
        out = prompt[idx + len(text_marker):].strip() if idx >= 0 else prompt.strip()
        return type("Resp", (), {"text": out, "usage_metadata": usage, "model": "scripted-fixture"})()

    # Extract [c1] block text so the answer stays strictly grounded in the retrieved evidence.
    m = re.search(r"\[c1\][^\n]*\n(.+?)(?:\n\n\[c2\]|\Z)", prompt, re.S)
    if not m:
        body = json.dumps({"answer": "", "citations": [], "grounded": False, "self_confidence": 0.1})
        return type("Resp", (), {"text": body, "usage_metadata": usage, "model": "scripted-fixture"})()
    first_evidence = " ".join(m.group(1).strip().split())
    sentence = first_evidence[:240]
    body = json.dumps({
        "answer": sentence,
        "citations": ["c1"],
        "grounded": True,
        "self_confidence": 0.93,
    })
    return type("Resp", (), {"text": body, "usage_metadata": usage, "model": "scripted-fixture"})()


_ORIG_ANSWER_QUESTION = qa_answer.answer_question


def _wired_answer_question(question, chunks, **kwargs):
    kwargs.setdefault("generate", _scripted_generate)
    return _ORIG_ANSWER_QUESTION(question, chunks, **kwargs)


qa_router.answer_question = _wired_answer_question

# Keep retrieval thresholds friendly to deterministic bag-of-words cosine scores while
# still rejecting unrelated questions (score ~ 0.0).
qa_corpus.CANDIDATE_MIN = 0.15
qa_answer.RETRIEVAL_TOP_MIN = 0.20
qa_answer.RETRIEVAL_STRONG_MIN = 0.20

_APP = FastAPI()
_APP.include_router(qa_router.router)
_CLIENT = TestClient(_APP)


class Handler(BaseHTTPRequestHandler):
    def log_message(self, format, *args):
        return

    def _read_json(self) -> Dict[str, Any]:
        length = int(self.headers.get("Content-Length") or "0")
        raw = self.rfile.read(length) if length > 0 else b"{}"
        return json.loads(raw.decode("utf-8")) if raw else {}

    def _send(self, status: int, body: Any):
        encoded = json.dumps(body).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(encoded)))
        self.end_headers()
        self.wfile.write(encoded)

    def do_GET(self):
        if self.path == "/__fixture/inspect":
            with _LOCK:
                snapshot = {
                    "inventory_queries": list(STATE["inventory_queries"]),
                    "chunk_reads": list(STATE["chunk_reads"]),
                    "embeddings": list(STATE["embeddings"]),
                    "frozen_rows": [
                        {k: v for k, v in r.items() if k != "embedding"}
                        for r in STATE["published_qa_chunks"]
                    ],
                    "returned_rows": [
                        [{k: v for k, v in r.items() if k != "embedding"} for r in batch]
                        for batch in STATE["returned_rows"]
                    ],
                    "model_inputs": list(STATE["model_inputs"]),
                    "model_calls": STATE["model_calls"],
                }
            return self._send(200, snapshot)

        headers = {k: v for k, v in self.headers.items() if k.lower() in ("x-api-key", "content-type")}
        resp = _CLIENT.get(self.path, headers=headers)
        return self._send(resp.status_code, resp.json())

    def do_POST(self):
        if self.path == "/__fixture/configure":
            payload = self._read_json()
            with _LOCK:
                if payload.get("reset"):
                    reset_state()
                if "bindings" in payload:
                    STATE["bindings"].update(payload["bindings"])
                if "jobs" in payload:
                    STATE["jobs"].update(payload["jobs"])
                if "text_chunks" in payload:
                    STATE["text_chunks"] = list(payload["text_chunks"])
                if "append_text_chunks" in payload:
                    STATE["text_chunks"].extend(payload["append_text_chunks"])
                if "published_qa_chunks" in payload:
                    rows = []
                    for r in payload["published_qa_chunks"]:
                        row = dict(r)
                        if not row.get("embedding") and row.get("text"):
                            row["embedding"] = _deterministic_embed([row["text"]])[0]
                            # Do not count pre-seeded legacy rows as freeze embeddings.
                            STATE["embeddings"].pop()
                        rows.append(row)
                    STATE["published_qa_chunks"] = rows
                for key in (
                    "fail_inventory",
                    "fail_on_page",
                    "inject_unexpected_row",
                    "freeze_delay_ms",
                    "answer_delay_ms",
                    "omit_policy_marker",
                ):
                    if key in payload:
                        STATE[key] = payload[key]
                if payload.get("clear_logs"):
                    STATE["inventory_queries"] = []
                    STATE["chunk_reads"] = []
                    STATE["embeddings"] = []
                    STATE["returned_rows"] = []
                    STATE["model_inputs"] = []
                    STATE["model_calls"] = 0
            return self._send(200, {"ok": True})

        if self.path == "/__fixture/doc_id":
            payload = self._read_json()
            uid = str(_document_id_for_job(payload["session_id"], payload["job_id"])).lower()
            return self._send(200, {"document_id": uid, "source_ref": f"file-v1:{uid}"})

        payload = self._read_json()
        headers = {k: v for k, v in self.headers.items() if k.lower() in ("x-api-key", "content-type")}
        resp = _CLIENT.post(self.path, json=payload, headers=headers)
        try:
            body = resp.json()
        except Exception:
            body = {"detail": resp.text}
        return self._send(resp.status_code, body)

    def do_DELETE(self):
        headers = {k: v for k, v in self.headers.items() if k.lower() in ("x-api-key", "content-type")}
        resp = _CLIENT.delete(self.path, headers=headers)
        return self._send(resp.status_code, resp.json())


if __name__ == "__main__":
    server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    port = server.server_address[1]
    print(f"PORT={port}", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()
