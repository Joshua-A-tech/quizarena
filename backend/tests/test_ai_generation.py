import json
import pytest
import httpx
from app.ai.base import AIProviderConfigError, AIProviderRateLimitError, AIProviderTimeoutError
from app.ai.extractor import DocumentExtractionError, extract_from_text, extract_from_upload
from app.ai.registry import get_provider
from app.ai.providers.anthropic import AnthropicProvider
from app.ai.providers.gemini import GeminiProvider
from app.ai.providers.openai_compatible import OpenAICompatibleProvider
from app.ai.providers.parser import parse_provider_questions
from app.ai.schemas import AIGenerationConfig
from app.core.config import settings
from app.core.rate_limit import limiter
from app.core.security import create_access_token, hash_password
from app.db.session import SessionLocal
from app.models import (
    AuditLog,
    Competition,
    CompetitionQuestion,
    Membership,
    Organization,
    Question,
    QuestionOption,
    User,
)


def test_mock_provider_is_rejected_in_production(monkeypatch):
    monkeypatch.setattr(settings, "environment", "production")
    with pytest.raises(AIProviderConfigError, match="disabled in production"):
        get_provider("mock")


def _build_minimal_pdf(text: str) -> bytes:
    """Construct a valid single-page uncompressed PDF containing `text` for pypdf tests."""
    escaped = text.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")
    stream = f"BT\n/F1 12 Tf\n72 720 Td\n({escaped}) Tj\nET\n".encode("latin-1")
    objects = [
        b"1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n",
        b"2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n",
        b"3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>\nendobj\n",
        f"4 0 obj\n<< /Length {len(stream)} >>\nstream\n".encode("latin-1") + stream + b"endstream\nendobj\n",
        b"5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n",
    ]
    out = bytearray(b"%PDF-1.4\n")
    offsets = [0]
    for obj in objects:
        offsets.append(len(out))
        out.extend(obj)
    xref_pos = len(out)
    out.extend(f"xref\n0 {len(offsets)}\n".encode("latin-1"))
    out.extend(b"0000000000 65535 f \n")
    for off in offsets[1:]:
        out.extend(f"{off:010d} 00000 n \n".encode("latin-1"))
    out.extend(
        f"trailer\n<< /Size {len(offsets)} /Root 1 0 R >>\nstartxref\n{xref_pos}\n%%EOF\n".encode("latin-1")
    )
    return bytes(out)


def _seed_orgs_and_users():
    db = SessionLocal()
    try:
        owner = User(email="ai_owner@example.com", full_name="AI Owner", password_hash=hash_password("Password123!"))
        viewer = User(email="ai_viewer@example.com", full_name="AI Viewer", password_hash=hash_password("Password123!"))
        other_user = User(email="other_org@example.com", full_name="Other User", password_hash=hash_password("Password123!"))
        org_a = Organization(name="AI Org A", slug="ai-org-a", contact_email="a@example.com", status="active")
        org_b = Organization(name="AI Org B", slug="ai-org-b", contact_email="b@example.com", status="active")
        db.add_all([owner, viewer, other_user, org_a, org_b])
        db.flush()

        db.add_all(
            [
                Membership(organization_id=org_a.id, user_id=owner.id, role="owner"),
                Membership(organization_id=org_a.id, user_id=viewer.id, role="viewer"),
                Membership(organization_id=org_b.id, user_id=other_user.id, role="owner"),
            ]
        )
        comp = Competition(
            organization_id=org_a.id,
            title="Biology Bowl",
            description="Cell biology draft comp",
            competition_code="BIO101",
            status="draft",
            question_time_limit=25,
            created_by=owner.id,
        )
        db.add(comp)
        db.commit()
        return {
            "owner_id": owner.id,
            "owner_token": create_access_token(owner.id),
            "viewer_token": create_access_token(viewer.id),
            "other_token": create_access_token(other_user.id),
            "org_a_id": org_a.id,
            "org_b_id": org_b.id,
            "comp_id": comp.id,
        }
    finally:
        db.close()


SAMPLE_TEXT = (
    "Mitochondria are double-membrane organelles that generate most of the cell's supply of adenosine triphosphate (ATP). "
    "Chloroplasts in plant cells capture light energy during photosynthesis to synthesize glucose from carbon dioxide and water. "
    "The Golgi apparatus modifies, sorts, and packages proteins for secretion or delivery to other organelles. "
    "Ribosomes translate messenger RNA sequences into polypeptide chains across both prokaryotic and eukaryotic organisms."
)


def test_document_extractor_text_md_and_pdf(monkeypatch):
    doc = extract_from_text(SAMPLE_TEXT, source_name="Cell Notes")
    assert doc.char_count == len(doc.text)
    assert len(doc.chunks) >= 1

    with pytest.raises(DocumentExtractionError):
        extract_from_text("Too short")

    monkeypatch.setattr(settings, "ai_max_extracted_text_chars", 120)
    truncated_doc = extract_from_text(SAMPLE_TEXT, source_name="Truncated")
    assert truncated_doc.truncated is True
    assert truncated_doc.char_count <= 120

    md_doc = extract_from_upload("notes.md", "text/markdown", SAMPLE_TEXT.encode("utf-8"))
    assert md_doc.mime_type == "text/markdown"
    assert md_doc.source_name == "notes.md"

    pdf_bytes = _build_minimal_pdf(
        "Mitochondria produce ATP energy inside eukaryotic cells and contain their own circular DNA."
    )
    pdf_doc = extract_from_upload("lecture.pdf", "application/pdf", pdf_bytes)
    assert pdf_doc.mime_type == "application/pdf"
    assert pdf_doc.page_count == 1
    assert "Mitochondria produce ATP" in pdf_doc.text

    for bad_args in [
        ("malware.exe", "application/octet-stream", b"hello world" * 10),
        ("notes.txt", "application/pdf", SAMPLE_TEXT.encode("utf-8")),
        ("binary.txt", "text/plain", b"abc\x00def" * 20),
        ("bad.pdf", "application/pdf", b"not-a-pdf-header" * 10),
    ]:
        with pytest.raises(DocumentExtractionError):
            extract_from_upload(*bad_args)


def test_parser_validation_and_fenced_json():
    payload = {
        "questions": [
            {
                "question": "Which organelle generates ATP?",
                "options": [
                    {"id": "A", "text": "Mitochondria"},
                    {"id": "B", "text": "Golgi body"},
                    {"id": "C", "text": "Lysosome"},
                    {"id": "D", "text": "Centriole"},
                ],
                "correct_option": "A",
                "explanation": "Mitochondria generate ATP.",
                "difficulty": "easy",
                "topic": "Biology",
                "cognitive_level": "remembering",
                "source_reference": "Page 1",
            }
        ]
    }
    parsed = parse_provider_questions(f"```json\n{json.dumps(payload)}\n```")
    assert len(parsed) == 1
    assert parsed[0].correct_option == "A"

    # Duplicate option text should be rejected
    dup_payload = json.loads(json.dumps(payload))
    dup_payload["questions"][0]["options"][1]["text"] = "Mitochondria"
    with pytest.raises(Exception):
        parse_provider_questions(json.dumps(dup_payload))


@pytest.mark.anyio
async def test_live_provider_adapters_with_mocked_http(monkeypatch):
    sample_json = json.dumps(
        {
            "questions": [
                {
                    "question": "What molecule do mitochondria primarily produce?",
                    "options": [
                        {"id": "A", "text": "ATP"},
                        {"id": "B", "text": "DNA"},
                        {"id": "C", "text": "Cellulose"},
                        {"id": "D", "text": "Chitin"},
                    ],
                    "correct_option": "A",
                    "explanation": "Mitochondria synthesize ATP.",
                    "difficulty": "medium",
                    "topic": "Biology",
                    "cognitive_level": "understanding",
                    "source_reference": "Excerpt",
                }
            ]
        }
    )

    def make_client(status_code: int, body: dict | None = None, raise_timeout: bool = False):
        class _FakeClient:
            def __init__(self, *args, **kwargs):
                pass

            async def __aenter__(self):
                return self

            async def __aexit__(self, *args):
                return False

            async def post(self, url, json=None, headers=None):
                if raise_timeout:
                    raise httpx.TimeoutException("timed out")
                req = httpx.Request("POST", url)
                return httpx.Response(status_code, json=body or {}, request=req)

        return _FakeClient

    cfg = AIGenerationConfig(question_count=1, topic="Biology")

    # Gemini success
    monkeypatch.setattr(settings, "gemini_api_key", "test-gemini-key")
    monkeypatch.setattr(
        httpx,
        "AsyncClient",
        make_client(
            200,
            {
                "candidates": [{"content": {"parts": [{"text": sample_json}]}}],
                "usageMetadata": {"promptTokenCount": 120, "candidatesTokenCount": 85},
            },
        ),
    )
    gem_res = await GeminiProvider().generate_batch(SAMPLE_TEXT, 1, cfg, "Notes", [])
    assert gem_res.is_mock is False
    assert gem_res.input_tokens == 120
    assert gem_res.output_tokens == 85
    assert gem_res.questions[0].correct_option == "A"

    # OpenAI-compatible success
    monkeypatch.setattr(settings, "openai_api_key", "test-openai-key")
    monkeypatch.setattr(
        httpx,
        "AsyncClient",
        make_client(
            200,
            {
                "choices": [{"message": {"content": sample_json}}],
                "usage": {"prompt_tokens": 90, "completion_tokens": 60},
            },
        ),
    )
    oai_res = await OpenAICompatibleProvider().generate_batch(SAMPLE_TEXT, 1, cfg, "Notes", [])
    assert oai_res.input_tokens == 90
    assert oai_res.questions[0].options[0].text == "ATP"

    # Anthropic success + rate limit + timeout
    monkeypatch.setattr(settings, "anthropic_api_key", "test-anthropic-key")
    monkeypatch.setattr(
        httpx,
        "AsyncClient",
        make_client(
            200,
            {
                "content": [{"type": "text", "text": sample_json}],
                "usage": {"input_tokens": 110, "output_tokens": 70},
            },
        ),
    )
    ant_res = await AnthropicProvider().generate_batch(SAMPLE_TEXT, 1, cfg, "Notes", [])
    assert ant_res.output_tokens == 70

    monkeypatch.setattr(httpx, "AsyncClient", make_client(429, {}))
    with pytest.raises(AIProviderRateLimitError):
        await GeminiProvider().generate_batch(SAMPLE_TEXT, 1, cfg, "Notes", [])

    monkeypatch.setattr(httpx, "AsyncClient", make_client(200, raise_timeout=True))
    with pytest.raises(AIProviderTimeoutError):
        await GeminiProvider().generate_batch(SAMPLE_TEXT, 1, cfg, "Notes", [])


def test_ai_end_to_end_generation_review_edit_approve_and_attach(client):
    ctx = _seed_orgs_and_users()
    headers = {"Authorization": f"Bearer {ctx['owner_token']}"}

    # Providers metadata
    prov_res = client.get("/api/v1/ai/providers", headers=headers)
    assert prov_res.status_code == 200
    assert prov_res.json()["default_provider"] == "mock"
    assert prov_res.json()["is_mock_active"] is True

    # Generate 3 drafts from JSON pasted text using mock provider
    gen_res = client.post(
        "/api/v1/ai/generations",
        headers=headers,
        json={
            "organization_id": ctx["org_a_id"],
            "source_text": SAMPLE_TEXT,
            "source_name": "Cell Biology Ch 1",
            "question_count": 3,
            "topic": "Cell Biology",
            "difficulty": "mixed",
            "cognitive_level": "mixed",
            "include_explanations": True,
        },
    )
    assert gen_res.status_code == 201
    job = gen_res.json()
    assert job["is_mock"] is True
    assert job["status"] == "completed"
    assert job["generated_count"] == 3
    assert len(job["drafts"]) == 3

    draft_1, draft_2, draft_3 = job["drafts"]

    # Edit draft 1 inline
    patch_res = client.patch(
        f"/api/v1/ai/drafts/{draft_1['id']}",
        headers=headers,
        json={
            "question_text": "Which cellular organelle produces the majority of ATP?",
            "difficulty": "easy",
            "topic": "Bioenergetics",
            "explanation": "Edited explanation: Mitochondria generate ATP via oxidative phosphorylation.",
        },
    )
    assert patch_res.status_code == 200
    assert patch_res.json()["admin_edits"]["question_text"] is True

    # Reject draft 2 -> cannot approve directly -> edit restores to pending
    rej_res = client.post(f"/api/v1/ai/drafts/{draft_2['id']}/reject", headers=headers)
    assert rej_res.status_code == 200
    assert rej_res.json()["review_status"] == "rejected"

    bad_approve = client.post(f"/api/v1/ai/drafts/{draft_2['id']}/approve", headers=headers)
    assert bad_approve.status_code == 409

    restore_res = client.patch(
        f"/api/v1/ai/drafts/{draft_2['id']}",
        headers=headers,
        json={"topic": "Cell Organelles"},
    )
    assert restore_res.status_code == 200
    assert restore_res.json()["review_status"] == "pending"

    # Approve draft 1 and attach to draft competition (must NOT auto-publish)
    app_res = client.post(
        f"/api/v1/ai/drafts/{draft_1['id']}/approve",
        headers=headers,
        json={"competition_id": ctx["comp_id"], "time_limit_seconds": 40},
    )
    assert app_res.status_code == 200
    app_data = app_res.json()
    assert app_data["draft"]["review_status"] == "approved"
    assert app_data["attached_competition_id"] == ctx["comp_id"]
    saved_q_id = app_data["question_id"]

    # Cannot edit or re-approve an approved draft
    assert (
        client.patch(f"/api/v1/ai/drafts/{draft_1['id']}", headers=headers, json={"topic": "Other"}).status_code
        == 409
    )
    assert client.post(f"/api/v1/ai/drafts/{draft_1['id']}/approve", headers=headers).status_code == 409

    # Approve remaining pending drafts in batch and attach to competition
    all_res = client.post(
        f"/api/v1/ai/generations/{job['id']}/approve-all",
        headers=headers,
        json={"competition_id": ctx["comp_id"]},
    )
    assert all_res.status_code == 200
    assert all_res.json()["approved_count"] == 2
    assert all_res.json()["skipped_count"] == 0

    # Verify DB persistence: 3 questions with 4 options (1 correct), 3 CompetitionQuestions, competition still draft
    db = SessionLocal()
    try:
        questions = db.query(Question).filter_by(organization_id=ctx["org_a_id"]).all()
        assert len(questions) == 3
        for q in questions:
            opts = db.query(QuestionOption).filter_by(question_id=q.id).all()
            assert len(opts) == 4
            assert sum(1 for o in opts if o.is_correct) == 1
        cqs = (
            db.query(CompetitionQuestion)
            .filter_by(competition_id=ctx["comp_id"])
            .order_by(CompetitionQuestion.sequence)
            .all()
        )
        assert [c.sequence for c in cqs] == [1, 2, 3]
        assert cqs[0].question_id == saved_q_id
        assert cqs[0].time_limit_seconds == 40
        comp = db.get(Competition, ctx["comp_id"])
        assert comp.status == "draft"
        audits = db.query(AuditLog).filter_by(organization_id=ctx["org_a_id"]).all()
        actions = {a.action for a in audits}
        assert "ai.generation_finished" in actions
        assert "ai.draft_approved" in actions
        assert "ai.draft_rejected" in actions
    finally:
        db.close()

    # Check usage endpoint
    usage_res = client.get(f"/api/v1/ai/usage?organization_id={ctx['org_a_id']}", headers=headers)
    assert usage_res.status_code == 200
    assert usage_res.json()["summary"]["total_jobs"] == 1
    assert usage_res.json()["summary"]["total_generated_questions"] == 3


def test_ai_multipart_upload_rbac_tenant_isolation_and_rate_limit(client, monkeypatch):
    ctx = _seed_orgs_and_users()
    owner_headers = {"Authorization": f"Bearer {ctx['owner_token']}"}
    viewer_headers = {"Authorization": f"Bearer {ctx['viewer_token']}"}
    other_headers = {"Authorization": f"Bearer {ctx['other_token']}"}

    # Unauthenticated rejected
    assert client.get("/api/v1/ai/providers").status_code == 401

    # Invalid multipart question_count returns 422 (not 500)
    bad_form = client.post(
        "/api/v1/ai/generations",
        headers=owner_headers,
        data={"organization_id": ctx["org_a_id"], "question_count": "abc"},
        files={"file": ("notes.txt", SAMPLE_TEXT.encode("utf-8"), "text/plain")},
    )
    assert bad_form.status_code == 422

    # Valid PDF multipart upload
    pdf_bytes = _build_minimal_pdf(
        "Photosynthesis converts solar energy into chemical energy inside plant chloroplasts using water and carbon dioxide."
    )
    up_res = client.post(
        "/api/v1/ai/generations",
        headers=owner_headers,
        data={
            "organization_id": ctx["org_a_id"],
            "question_count": "2",
            "topic": "Photosynthesis",
            "include_explanations": "true",
        },
        files={"file": ("slides.pdf", pdf_bytes, "application/pdf")},
    )
    assert up_res.status_code == 201
    job = up_res.json()
    assert job["source_metadata"]["source_name"] == "slides.pdf"
    assert job["source_metadata"]["page_count"] == 1
    draft_id = job["drafts"][0]["id"]

    # Conflicting org query param vs X-Organization-ID header returns 400
    conflict = client.get(
        f"/api/v1/ai/generations/{job['id']}?organization_id={ctx['org_a_id']}",
        headers={**owner_headers, "X-Organization-ID": ctx["org_b_id"]},
    )
    assert conflict.status_code == 400

    # Viewer can read jobs/drafts/usage but cannot generate, edit, approve, or reject
    assert client.get(f"/api/v1/ai/generations/{job['id']}", headers=viewer_headers).status_code == 200
    assert client.get(f"/api/v1/ai/generations/{job['id']}/drafts", headers=viewer_headers).status_code == 200
    assert client.get(f"/api/v1/ai/usage?organization_id={ctx['org_a_id']}", headers=viewer_headers).status_code == 200
    assert (
        client.post(
            "/api/v1/ai/generations",
            headers=viewer_headers,
            json={"organization_id": ctx["org_a_id"], "source_text": SAMPLE_TEXT, "question_count": 1},
        ).status_code
        == 403
    )
    assert client.patch(f"/api/v1/ai/drafts/{draft_id}", headers=viewer_headers, json={"topic": "X"}).status_code == 403
    assert client.post(f"/api/v1/ai/drafts/{draft_id}/approve", headers=viewer_headers).status_code == 403
    assert client.post(f"/api/v1/ai/drafts/{draft_id}/reject", headers=viewer_headers).status_code == 403

    # Cross-tenant org B user cannot access org A job, drafts, or usage
    assert client.get(f"/api/v1/ai/generations/{job['id']}", headers=other_headers).status_code == 403
    assert client.patch(f"/api/v1/ai/drafts/{draft_id}", headers=other_headers, json={"topic": "X"}).status_code == 403
    assert client.get(f"/api/v1/ai/usage?organization_id={ctx['org_a_id']}", headers=other_headers).status_code == 403

    # Provider override disabled -> 403 when non-default provider requested
    monkeypatch.setattr(settings, "ai_allow_provider_override", False)
    disallowed = client.post(
        "/api/v1/ai/generations",
        headers=owner_headers,
        json={
            "organization_id": ctx["org_a_id"],
            "source_text": SAMPLE_TEXT,
            "question_count": 1,
            "provider": "gemini",
        },
    )
    assert disallowed.status_code == 403
    monkeypatch.setattr(settings, "ai_allow_provider_override", True)

    # Rate limit enforcement on POST /api/v1/ai/generations
    limiter.reset()
    # Patch the dependency's configured limit directly via route dependency or settings if evaluated at import time;
    # here we exhaust the configured settings.rate_limit_ai_generate_per_minute (default 10).
    for i in range(settings.rate_limit_ai_generate_per_minute):
        r = client.post(
            "/api/v1/ai/generations",
            headers=owner_headers,
            json={"organization_id": ctx["org_a_id"], "source_text": SAMPLE_TEXT, "question_count": 1},
        )
        assert r.status_code == 201
    limited = client.post(
        "/api/v1/ai/generations",
        headers=owner_headers,
        json={"organization_id": ctx["org_a_id"], "source_text": SAMPLE_TEXT, "question_count": 1},
    )
    assert limited.status_code == 429
